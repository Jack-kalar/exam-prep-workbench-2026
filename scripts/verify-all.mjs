import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LABS } from '../server/labs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const serverEntry = path.join(projectRoot, 'server', 'index.mjs');

const PORT = 3499;
const BASE = `http://127.0.0.1:${PORT}`;

const srv = spawn(process.execPath, [serverEntry], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Server start timeout')), 5000);
  srv.stdout.on('data', (d) => {
    if (d.toString().includes('Server running')) {
      clearTimeout(timer);
      resolve();
    }
  });
  srv.stderr.on('data', (d) => console.error('[srv stderr]', d.toString()));
});

let failed = 0;

try {
  // 1. Health check
  const health = await (await fetch(`${BASE}/api/health`)).json();
  console.log('Health:', health);
  if (!health.ok) throw new Error('Health check failed');

  // 2. Test all 8 Python Labs with their reference solutions
  for (const lab of LABS.filter((l) => l.kind === 'python')) {
    const res = await (
      await fetch(`${BASE}/api/run-python`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: lab.templates.reference, labId: lab.id, runTests: true }),
      })
    ).json();
    const passCount = (res.tests || []).filter((t) => t.passed).length;
    const totalCount = (res.tests || []).length;
    const ok = res.ok && passCount === totalCount && totalCount > 0;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${lab.id} (${passCount}/${totalCount} tests, ${res.durationMs}ms)`);
    if (!ok) {
      failed++;
      console.error('  stderr:', res.stderr);
      console.error('  tests:', res.tests);
    }
  }

  // 3. Test AST trap detection (eval + type(e).name)
  const trapRes = await (
    await fetch(`${BASE}/api/run-python`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'try:\n  x = eval("1+1")\nexcept Exception as e:\n  print(type(e).name)\n',
        labId: 'lab-react-loop',
        runTests: false,
      }),
    })
  ).json();
  const trapOk = trapRes.astWarnings?.length === 2;
  console.log(`[${trapOk ? 'PASS' : 'FAIL'}] AST trap detection (eval + type(e).name): found ${trapRes.astWarnings?.length} warnings`);
  if (!trapOk) failed++;

  // 4. Test Git 6-step workflow (SJ1 master)
  const sid = 'verify-git-1';
  await fetch(`${BASE}/api/git-reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: sid, defaultBranch: 'master' }),
  });
  const cmds = [
    'cd School',
    'git init',
    'git add .',
    'git commit -m "init: 初始化项目"',
    'git remote add origin https://gitee.com/team/project.git',
    'git push -u origin master',
  ];
  let lastGit;
  for (const cmd of cmds) {
    lastGit = await (
      await fetch(`${BASE}/api/run-git`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid, command: cmd }),
      })
    ).json();
    if (!lastGit.ok) {
      console.error(`  Git cmd failed: ${cmd}`, lastGit.stderr);
      failed++;
    }
  }
  const gitOk =
    lastGit.state.initialized &&
    lastGit.state.commits.length === 1 &&
    lastGit.state.pushedCommits.length === 1 &&
    Object.values(lastGit.state.stepsDone).every(Boolean);
  console.log(`[${gitOk ? 'PASS' : 'FAIL'}] Git 6-step School push sandbox (commits=${lastGit.state.commits.length}, pushed=${lastGit.state.pushedCommits.length})`);
  if (!gitOk) failed++;
} finally {
  srv.kill();
}

if (failed > 0) {
  console.error(`\nVerification FAILED with ${failed} issue(s).`);
  process.exit(1);
}
console.log('\nALL BACKEND LABS & GIT SANDBOX VERIFIED 100% PASS!');
