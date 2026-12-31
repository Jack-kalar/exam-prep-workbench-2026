import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LABS, getLabById } from './labs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distCandidates = [
  path.join(projectRoot, '.cloudflare', 'output', 'v1', 'workers', 'default', 'assets'),
  path.join(projectRoot, 'dist', 'client'),
  path.join(projectRoot, 'dist'),
];
const distDir =
  distCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ||
  path.join(projectRoot, 'dist');
const shimsDir = path.join(__dirname, 'shims');
const runnerScript = path.join(__dirname, 'runner.py');
const progressPath = path.join(projectRoot, 'data', 'progress.json');
const gitSandboxBase = path.join(os.tmpdir(), 'exam-workbench-git-sandboxes');

const PORT = Number(process.env.PORT || 3456);
const HOST = '127.0.0.1';

function detectTool(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', timeout: 3000 }).trim();
  } catch {
    return null;
  }
}

const PYTHON_CMD = detectTool('python', ['--version']) ? 'python' : 'python3';
const PYTHON_VERSION = detectTool(PYTHON_CMD, ['--version']) || 'Unavailable';
const GIT_VERSION = detectTool('git', ['--version']) || 'Unavailable';

// --- Git Sandbox Helpers (safe isolated local repo + local bare remote mirroring gitee URL) ---
const gitSessions = new Map();

function sanitizeSessionId(raw) {
  const s = String(raw || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
  return s.slice(0, 32) || 'default';
}

function createGitSandbox(sessionId, defaultBranch = 'master') {
  const id = sanitizeSessionId(sessionId);
  const root = path.join(gitSandboxBase, id);
  const workParent = path.join(root, 'workspace');
  const schoolDir = path.join(workParent, 'School');
  const remoteBare = path.join(root, 'remote', 'project.git');

  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(schoolDir, { recursive: true });
  fs.mkdirSync(remoteBare, { recursive: true });

  // Seed realistic local School project files
  fs.writeFileSync(path.join(schoolDir, 'README.md'), '# School 校园报修助手\n\n待推送的本地项目文件。\n', 'utf8');
  fs.writeFileSync(path.join(schoolDir, 'a.txt'), '初始内容：实验楼 302 投影仪报修脚本\n', 'utf8');
  fs.writeFileSync(path.join(schoolDir, 'app.py'), 'print("School Repair Assistant Ready")\n', 'utf8');

  // Create local bare remote so `git push -u origin master/main` actually succeeds offline!
  execFileSync('git', ['init', '--bare', remoteBare], { stdio: 'pipe' });

  const session = {
    id,
    root,
    workParent,
    schoolDir,
    remoteBare,
    cwd: workParent, // Start at parent directory so student runs `cd School` first!
    defaultBranch: defaultBranch === 'main' ? 'main' : 'master',
    virtualRemoteUrl: 'https://gitee.com/team/project.git',
    history: [],
    stepsDone: {
      cdSchool: false,
      gitInit: false,
      gitAdd: false,
      gitCommit: false,
      gitRemoteAdd: false,
      gitPushU: false,
    },
  };
  gitSessions.set(id, session);
  return session;
}

function getOrInitGitSession(sessionId, defaultBranch) {
  const id = sanitizeSessionId(sessionId);
  const existing = gitSessions.get(id);
  if (existing && fs.existsSync(existing.schoolDir)) return existing;
  return createGitSandbox(id, defaultBranch);
}

function tokenizeCommand(line) {
  const tokens = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function inspectGitState(session) {
  const isGitDir = fs.existsSync(path.join(session.schoolDir, '.git'));
  const relCwd = session.cwd === session.schoolDir ? '~/School' : '~';
  const files = fs.readdirSync(session.schoolDir).filter((f) => f !== '.git');

  if (!isGitDir) {
    return {
      cwd: relCwd,
      inSchool: session.cwd === session.schoolDir,
      defaultBranch: session.defaultBranch,
      initialized: false,
      branch: null,
      remotes: [],
      untracked: files,
      modified: [],
      staged: [],
      commits: [],
      pushedCommits: [],
      stepsDone: session.stepsDone,
    };
  }

  const runQ = (args, cwd = session.schoolDir) => {
    try {
      return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
    } catch {
      return '';
    }
  };

  const branch = runQ(['symbolic-ref', '--short', 'HEAD']) || session.defaultBranch;
  const statusPorcelain = runQ(['status', '--porcelain']);
  const untracked = [];
  const modified = [];
  const staged = [];
  for (const line of statusPorcelain.split(/\r?\n/).filter(Boolean)) {
    const x = line[0];
    const y = line[1];
    const f = line.slice(3).trim();
    if (x === '?' && y === '?') untracked.push(f);
    else {
      if (x !== ' ' && x !== '?') staged.push(f);
      if (y !== ' ' && y !== '?') modified.push(f);
    }
  }

  const logRaw = runQ(['log', '--oneline', '-n', '8']);
  const commits = logRaw ? logRaw.split(/\r?\n/).filter(Boolean) : [];

  const remoteRaw = runQ(['remote', '-v']).replaceAll(session.remoteBare, session.virtualRemoteUrl);
  const remotes = remoteRaw ? remoteRaw.split(/\r?\n/).filter(Boolean) : [];

  const bareLog = runQ(['log', '--all', '--oneline', '-n', '8'], session.remoteBare);
  const pushedCommits = bareLog ? bareLog.split(/\r?\n/).filter(Boolean) : [];

  return {
    cwd: relCwd,
    inSchool: session.cwd === session.schoolDir,
    defaultBranch: session.defaultBranch,
    initialized: true,
    branch,
    remotes,
    untracked,
    modified,
    staged,
    commits,
    pushedCommits,
    stepsDone: session.stepsDone,
  };
}

function executeGitSandboxCommand(session, rawCommand) {
  const cmdLine = String(rawCommand || '').trim();
  if (!cmdLine) return { ok: true, stdout: '', stderr: '' };
  const tokens = tokenizeCommand(cmdLine);
  const bin = tokens[0];

  if (bin === 'help') {
    return {
      ok: true,
      stdout:
        '沙箱支持命令：\n  cd School / cd ..   切换目录\n  ls / pwd / cat <文件>  查看目录与文件内容\n  edit a.txt          模拟修改 a.txt 以演练 git status / checkout --\n  git init / status / add / commit / log / branch / checkout / switch / remote / push / pull / diff / show\n  clear               清空终端输出',
      stderr: '',
    };
  }
  if (bin === 'cat') {
    const fname = path.basename(tokens[1] || '');
    const target = path.join(session.cwd, fname);
    if (!fname || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      return { ok: false, stdout: '', stderr: `cat: 找不到文件 '${tokens[1] || ''}'` };
    }
    return { ok: true, stdout: fs.readFileSync(target, 'utf8'), stderr: '' };
  }
  if (bin === 'pwd') {
    return { ok: true, stdout: session.cwd === session.schoolDir ? '/workspace/School' : '/workspace', stderr: '' };
  }
  if (bin === 'ls' || bin === 'dir') {
    const list = fs.readdirSync(session.cwd);
    return { ok: true, stdout: list.join('  '), stderr: '' };
  }
  if (bin === 'cd') {
    const target = tokens[1] || '';
    if (target === 'School' || target === './School') {
      session.cwd = session.schoolDir;
      session.stepsDone.cdSchool = true;
      return { ok: true, stdout: '已进入目录 ~/School', stderr: '' };
    }
    if (target === '..' || target === '~' || target === '') {
      session.cwd = session.workParent;
      return { ok: true, stdout: '已返回上级目录 ~', stderr: '' };
    }
    return { ok: false, stdout: '', stderr: `cd: 找不到目录 '${target}'（当前可进入 School）` };
  }

  // Optional tiny helper to simulate editing a.txt so student can practice `git status` and `git checkout -- a.txt`
  if (bin === 'edit' && tokens[1] === 'a.txt') {
    fs.appendFileSync(path.join(session.schoolDir, 'a.txt'), '\n# 新增临时修改一行\n', 'utf8');
    return { ok: true, stdout: '已向 School/a.txt 追加一行未暂存修改（可运行 git status / git checkout -- a.txt 验证）', stderr: '' };
  }

  if (bin !== 'git') {
    return {
      ok: false,
      stdout: '',
      stderr: `沙箱允许的命令：cd、ls、pwd、edit a.txt、git（init/status/add/commit/log/branch/checkout/switch/remote/push/pull/diff/show）`,
    };
  }

  const sub = tokens[1] || '';
  const allowedGitSubs = new Set([
    'init', 'status', 'add', 'stage', 'commit', 'log', 'branch',
    'checkout', 'switch', 'remote', 'push', 'pull', 'fetch', 'diff', 'show',
  ]);
  if (!allowedGitSubs.has(sub)) {
    return { ok: false, stdout: '', stderr: `沙箱不支持 git ${sub}` };
  }

  let gitArgs = tokens.slice(1);
  // Ensure `git init` uses the requested mission branch (master for SJ1, main for V4)
  if (sub === 'init' && !gitArgs.includes('-b')) {
    gitArgs = ['init', '-b', session.defaultBranch, ...gitArgs.slice(1)];
  }
  // Transparently map the exam Gitee URL to the local bare remote repo
  gitArgs = gitArgs.map((arg) =>
    arg === session.virtualRemoteUrl || arg.includes('gitee.com/team/project.git') ? session.remoteBare : arg,
  );

  // Set local git author env so `git commit` never fails for missing global user.name/email
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'ExamStudent',
    GIT_AUTHOR_EMAIL: 'student@campus.edu',
    GIT_COMMITTER_NAME: 'ExamStudent',
    GIT_COMMITTER_EMAIL: 'student@campus.edu',
    LC_ALL: 'C',
  };

  try {
    const out = execFileSync('git', gitArgs, {
      cwd: session.cwd,
      env,
      encoding: 'utf8',
      timeout: 5000,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const cleanOut = out.replaceAll(session.remoteBare, session.virtualRemoteUrl);

    if (session.cwd === session.schoolDir) {
      if (sub === 'init') session.stepsDone.gitInit = true;
      if (sub === 'add' || sub === 'stage') session.stepsDone.gitAdd = true;
      if (sub === 'commit') session.stepsDone.gitCommit = true;
      if (sub === 'remote' && tokens[2] === 'add') session.stepsDone.gitRemoteAdd = true;
      if (sub === 'push' && tokens.includes('-u')) session.stepsDone.gitPushU = true;
    }

    return { ok: true, stdout: cleanOut || '(执行成功)', stderr: '' };
  } catch (err) {
    const stdout = String(err.stdout || '').replaceAll(session.remoteBare, session.virtualRemoteUrl);
    const stderr = String(err.stderr || err.message || '').replaceAll(session.remoteBare, session.virtualRemoteUrl);
    return { ok: false, stdout, stderr };
  }
}

// --- Python Runner ---
function runPythonPayload(payload) {
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      PYTHONUTF8: '1',
      PYTHONPATH: shimsDir + (process.env.PYTHONPATH ? path.delimiter + process.env.PYTHONPATH : ''),
    };

    const proc = spawn(PYTHON_CMD, [runnerScript], { env });
    let stdout = '';
    let stderr = '';
    let killed = false;

    const timer = setTimeout(() => {
      killed = true;
      proc.kill('SIGKILL');
    }, 6000);

    proc.stdout.on('data', (d) => (stdout += d.toString('utf8')));
    proc.stderr.on('data', (d) => (stderr += d.toString('utf8')));

    proc.on('close', () => {
      clearTimeout(timer);
      if (killed) {
        return resolve({
          ok: false,
          stdout: '',
          stderr: '执行超时（超过 6 秒），请检查是否存在死循环（例如忘记设置 max_iterations 上限）。',
          exitCode: 124,
          durationMs: 6000,
          astWarnings: [],
          tests: [],
          trace: [],
        });
      }
      try {
        const parsed = JSON.parse(stdout);
        resolve(parsed);
      } catch {
        resolve({
          ok: false,
          stdout,
          stderr: stderr || 'Python 运行器未返回有效结果',
          exitCode: 1,
          durationMs: 0,
          astWarnings: [],
          tests: [],
          trace: [],
        });
      }
    });

    proc.stdin.write(JSON.stringify(payload));
    proc.stdin.end();
  });
}

// --- HTTP Helpers ---
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res, urlPath) {
  if (!fs.existsSync(distDir)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('API Server is running. Start frontend with `npm run dev` or build with `npm run build`.');
    return;
  }
  const cleanPath = urlPath === '/' ? '/index.html' : urlPath.split('?')[0];
  let filePath = path.join(distDir, path.normalize(cleanPath).replace(/^(\.\.(\/|\\|$))+/, ''));
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const progressBackupPath = path.join(projectRoot, 'data', 'progress.backup.json');

function readDiskProgress() {
  for (const p of [progressPath, progressBackupPath]) {
    if (!fs.existsSync(p)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      /* try next */
    }
  }
  return null;
}

function progressWeightDisk(p) {
  if (!p || typeof p !== 'object') return 0;
  let runScore = 0;
  for (const r of Object.values(p.runs || {})) {
    if (!r || typeof r !== 'object') continue;
    runScore += 1 + Object.keys(r.g || {}).length * 4 + Object.keys(r.vals || {}).length * 2;
  }
  return (
    Object.keys(p.hist || {}).length * 5 +
    Object.keys(p.labsPassed || {}).length * 8 +
    Object.keys(p.codeDrafts || {}).length * 2 +
    runScore
  );
}

function mergeDiskProgress(existing, incoming) {
  if (!existing) return incoming;
  const mergedRuns = { ...(existing.runs || {}) };
  for (const [k, incRun] of Object.entries(incoming.runs || {})) {
    const prevRun = mergedRuns[k];
    const prevScore = prevRun ? Object.keys(prevRun.g || {}).length * 4 + Object.keys(prevRun.vals || {}).length * 2 : -1;
    const incScore = incRun ? Object.keys(incRun.g || {}).length * 4 + Object.keys(incRun.vals || {}).length * 2 : -1;
    if (!prevRun || incScore >= prevScore) mergedRuns[k] = incRun;
  }
  return {
    hist: { ...(existing.hist || {}), ...(incoming.hist || {}) },
    runs: mergedRuns,
    last: incoming.last || existing.last || '',
    labsPassed: { ...(existing.labsPassed || {}), ...(incoming.labsPassed || {}) },
    codeDrafts: { ...(existing.codeDrafts || {}), ...(incoming.codeDrafts || {}) },
    updatedAt: Date.now(),
  };
}

function writeDiskProgress(payload) {
  fs.mkdirSync(path.dirname(progressPath), { recursive: true });
  const existing = readDiskProgress();
  const merged = mergeDiskProgress(existing, payload);
  const jsonText = JSON.stringify(merged, null, 2);
  const tmp = `${progressPath}.tmp`;
  fs.writeFileSync(tmp, jsonText, 'utf8');
  fs.renameSync(tmp, progressPath);
  if (progressWeightDisk(merged) >= progressWeightDisk(existing)) {
    fs.writeFileSync(progressBackupPath, jsonText, 'utf8');
  }
  return merged;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        python: PYTHON_VERSION,
        git: GIT_VERSION,
        labsCount: LABS.length,
        shims: ['langchain', 'langchain_core', 'langchain_openai', 'langgraph'],
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/labs') {
      // Omit raw testCode from public client payload? No, keeping metadata clean without cluttering
      const clientLabs = LABS.map(({ testCode, ...rest }) => rest);
      return sendJson(res, 200, { labs: clientLabs });
    }

    if (req.method === 'POST' && url.pathname === '/api/run-python') {
      const body = await readBody(req);
      const lab = body.labId ? getLabById(body.labId) : null;
      const result = await runPythonPayload({
        code: String(body.code || ''),
        labId: body.labId || 'freeform',
        runTests: Boolean(body.runTests && lab?.testCode),
        testCode: lab?.testCode || '',
      });
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && url.pathname === '/api/git-reset') {
      const body = await readBody(req);
      const session = createGitSandbox(body.sessionId, body.defaultBranch || 'master');
      return sendJson(res, 200, { ok: true, state: inspectGitState(session) });
    }

    if (req.method === 'POST' && url.pathname === '/api/run-git') {
      const body = await readBody(req);
      const session = getOrInitGitSession(body.sessionId, body.defaultBranch || 'master');
      const execResult = body.command ? executeGitSandboxCommand(session, body.command) : { ok: true, stdout: '', stderr: '' };
      return sendJson(res, 200, {
        ...execResult,
        state: inspectGitState(session),
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/progress') {
      const data = readDiskProgress();
      if (!data) {
        return sendJson(res, 200, { exists: false, data: null });
      }
      return sendJson(res, 200, { exists: true, data });
    }

    if (req.method === 'POST' && url.pathname === '/api/progress') {
      const body = await readBody(req);
      const saved = writeDiskProgress(body);
      return sendJson(res, 200, {
        ok: true,
        histCount: Object.keys(saved.hist || {}).length,
        savedAt: new Date().toISOString(),
      });
    }

    serveStatic(req, res, url.pathname);
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[Exam Workbench] Server running at http://${HOST}:${PORT}`);
  console.log(`  Python runtime: ${PYTHON_VERSION}`);
  console.log(`  Git runtime:    ${GIT_VERSION}`);
  console.log(`  Labs loaded:    ${LABS.length} (Git sandbox + 8 Python/LangChain/LangGraph labs)`);
});
