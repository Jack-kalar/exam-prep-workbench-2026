import type { GitSandboxState } from '../types';

interface VirtualGitRepo {
  cwd: '~' | '~/School';
  defaultBranch: 'master' | 'main';
  initialized: boolean;
  branch: string | null;
  branches: Set<string>;
  files: Record<string, string>;
  committedSnapshot: Record<string, string>;
  stagedSnapshot: Record<string, string>;
  remotes: Record<string, string>;
  commits: { hash: string; msg: string; branch: string }[];
  pushedCommits: { hash: string; msg: string; branch: string }[];
  stepsDone: GitSandboxState['stepsDone'];
}

const sessions = new Map<string, VirtualGitRepo>();

function makeInitialFiles(): Record<string, string> {
  return {
    'README.md': '# School 校园报修助手\n\n待推送的本地项目文件。\n',
    'a.txt': '初始内容：实验楼 302 投影仪报修脚本\n',
    'app.py': 'print("School Repair Assistant Ready")\n',
  };
}

function tokenize(line: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let quote: string | null = null;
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

function toState(repo: VirtualGitRepo): GitSandboxState {
  const fileNames = Object.keys(repo.files).sort();
  if (!repo.initialized) {
    return {
      cwd: repo.cwd,
      inSchool: repo.cwd === '~/School',
      defaultBranch: repo.defaultBranch,
      initialized: false,
      branch: null,
      remotes: [],
      untracked: fileNames,
      modified: [],
      staged: [],
      commits: [],
      pushedCommits: [],
      stepsDone: { ...repo.stepsDone },
    };
  }

  const untracked: string[] = [];
  const modified: string[] = [];
  const staged: string[] = [];

  for (const f of fileNames) {
    const inCommit = Object.prototype.hasOwnProperty.call(repo.committedSnapshot, f);
    const inStage = Object.prototype.hasOwnProperty.call(repo.stagedSnapshot, f);
    if (!inCommit && !inStage) {
      untracked.push(f);
    } else {
      if (inStage && repo.stagedSnapshot[f] !== repo.committedSnapshot[f]) {
        staged.push(f);
      }
      const base = inStage ? repo.stagedSnapshot[f] : repo.committedSnapshot[f];
      if (repo.files[f] !== base) {
        modified.push(f);
      }
    }
  }

  return {
    cwd: repo.cwd,
    inSchool: repo.cwd === '~/School',
    defaultBranch: repo.defaultBranch,
    initialized: true,
    branch: repo.branch,
    remotes: Object.entries(repo.remotes).flatMap(([name, url]) => [
      `${name}\t${url} (fetch)`,
      `${name}\t${url} (push)`,
    ]),
    untracked,
    modified,
    staged,
    commits: repo.commits.map((c) => `${c.hash} ${c.msg}`),
    pushedCommits: repo.pushedCommits.map((c) => `${c.hash} ${c.msg}`),
    stepsDone: { ...repo.stepsDone },
  };
}

export function resetBrowserGit(sessionId: string, defaultBranch: 'master' | 'main' = 'master'): { ok: boolean; state: GitSandboxState } {
  const repo: VirtualGitRepo = {
    cwd: '~',
    defaultBranch,
    initialized: false,
    branch: null,
    branches: new Set(),
    files: makeInitialFiles(),
    committedSnapshot: {},
    stagedSnapshot: {},
    remotes: {},
    commits: [],
    pushedCommits: [],
    stepsDone: {
      cdSchool: false,
      gitInit: false,
      gitAdd: false,
      gitCommit: false,
      gitRemoteAdd: false,
      gitPushU: false,
    },
  };
  sessions.set(sessionId, repo);
  return { ok: true, state: toState(repo) };
}

export function runBrowserGit(
  sessionId: string,
  command: string,
  defaultBranch: 'master' | 'main' = 'master',
): { ok: boolean; stdout: string; stderr: string; state: GitSandboxState } {
  if (!sessions.has(sessionId)) resetBrowserGit(sessionId, defaultBranch);
  const repo = sessions.get(sessionId)!;
  const line = command.trim();
  if (!line) return { ok: true, stdout: '', stderr: '', state: toState(repo) };

  const tokens = tokenize(line);
  const bin = tokens[0];

  if (bin === 'help') {
    return {
      ok: true,
      stdout:
        '沙箱支持命令：\n  cd School / cd ..   切换目录\n  ls / pwd / cat <文件>  查看目录与文件内容\n  edit a.txt          模拟修改 a.txt 以演练 git status / checkout --\n  git init / status / add / commit / log / branch / checkout / switch / remote / push / pull / diff / show\n  clear               清空终端输出',
      stderr: '',
      state: toState(repo),
    };
  }
  if (bin === 'pwd') {
    return { ok: true, stdout: repo.cwd === '~/School' ? '/workspace/School' : '/workspace', stderr: '', state: toState(repo) };
  }
  if (bin === 'ls' || bin === 'dir') {
    const out = repo.cwd === '~/School' ? Object.keys(repo.files).sort().join('  ') : 'School/';
    return { ok: true, stdout: out, stderr: '', state: toState(repo) };
  }
  if (bin === 'cat') {
    const fname = tokens[1] || '';
    if (repo.cwd !== '~/School' || !repo.files[fname]) {
      return { ok: false, stdout: '', stderr: `cat: 找不到文件 '${fname}'`, state: toState(repo) };
    }
    return { ok: true, stdout: repo.files[fname], stderr: '', state: toState(repo) };
  }
  if (bin === 'cd') {
    const target = tokens[1] || '';
    if (target === 'School' || target === './School') {
      repo.cwd = '~/School';
      repo.stepsDone.cdSchool = true;
      return { ok: true, stdout: '已进入目录 ~/School', stderr: '', state: toState(repo) };
    }
    if (target === '..' || target === '~' || target === '') {
      repo.cwd = '~';
      return { ok: true, stdout: '已返回上级目录 ~', stderr: '', state: toState(repo) };
    }
    return { ok: false, stdout: '', stderr: `cd: 找不到目录 '${target}'（当前可进入 School）`, state: toState(repo) };
  }
  if (bin === 'edit' && tokens[1] === 'a.txt') {
    repo.files['a.txt'] += '\n# 新增临时修改一行\n';
    return {
      ok: true,
      stdout: '已向 School/a.txt 追加一行未暂存修改（可运行 git status / git checkout -- a.txt 验证）',
      stderr: '',
      state: toState(repo),
    };
  }
  if (bin !== 'git') {
    return { ok: false, stdout: '', stderr: `未知命令 '${bin}'，输入 help 查看沙箱支持命令。`, state: toState(repo) };
  }

  const sub = tokens[1] || '';
  if (repo.cwd !== '~/School' && sub !== 'init') {
    return { ok: false, stdout: '', stderr: 'fatal: not a git repository（提示：先执行 cd School 进入项目目录）', state: toState(repo) };
  }

  if (sub === 'init') {
    if (repo.cwd !== '~/School') {
      return { ok: false, stdout: '', stderr: '提示：请先执行 cd School 进入项目目录后再 git init。', state: toState(repo) };
    }
    const bIdx = tokens.indexOf('-b');
    const br = bIdx !== -1 && tokens[bIdx + 1] ? tokens[bIdx + 1] : repo.defaultBranch;
    repo.initialized = true;
    repo.branch = br;
    repo.branches.add(br);
    repo.stepsDone.gitInit = true;
    return { ok: true, stdout: `Initialized empty Git repository in /workspace/School/.git/ (branch: ${br})`, stderr: '', state: toState(repo) };
  }

  if (!repo.initialized) {
    return { ok: false, stdout: '', stderr: 'fatal: not a git repository (or any of the parent directories): .git', state: toState(repo) };
  }

  if (sub === 'status') {
    const st = toState(repo);
    const lines = [`On branch ${st.branch}`];
    if (st.staged.length) lines.push(`Changes to be committed:\n  ${st.staged.map((f) => `staged:   ${f}`).join('\n  ')}`);
    if (st.modified.length) lines.push(`Changes not staged for commit:\n  ${st.modified.map((f) => `modified: ${f}`).join('\n  ')}`);
    if (st.untracked.length) lines.push(`Untracked files:\n  ${st.untracked.join('\n  ')}`);
    if (!st.staged.length && !st.modified.length && !st.untracked.length) lines.push('nothing to commit, working tree clean');
    return { ok: true, stdout: lines.join('\n'), stderr: '', state: st };
  }

  if (sub === 'add' || sub === 'stage') {
    const target = tokens[2];
    if (!target) return { ok: false, stdout: '', stderr: 'Nothing specified, nothing added. 试试 git add . 或 git add a.txt', state: toState(repo) };
    if (target === '.' || target === '-A' || target === '--all') {
      repo.stagedSnapshot = { ...repo.files };
      repo.stepsDone.gitAdd = true;
      return { ok: true, stdout: '已将工作区全部文件加入暂存区。', stderr: '', state: toState(repo) };
    }
    if (!repo.files[target]) {
      return { ok: false, stdout: '', stderr: `fatal: pathspec '${target}' did not match any files`, state: toState(repo) };
    }
    repo.stagedSnapshot[target] = repo.files[target];
    repo.stepsDone.gitAdd = true;
    return { ok: true, stdout: `已将 ${target} 添加到暂存区。`, stderr: '', state: toState(repo) };
  }

  if (sub === 'commit') {
    const mIdx = tokens.indexOf('-m');
    const msg = mIdx !== -1 ? tokens[mIdx + 1] : '';
    if (!msg) return { ok: false, stdout: '', stderr: '请使用 git commit -m "提交说明" 填写提交信息。', state: toState(repo) };
    const st = toState(repo);
    if (!st.staged.length) {
      return { ok: false, stdout: '', stderr: '暂存区为空，nothing to commit（提示：先执行 git add .）', state: toState(repo) };
    }
    const hash = Math.random().toString(16).slice(2, 9);
    repo.committedSnapshot = { ...repo.committedSnapshot, ...repo.stagedSnapshot };
    repo.commits.unshift({ hash, msg, branch: repo.branch || repo.defaultBranch });
    repo.stepsDone.gitCommit = true;
    return {
      ok: true,
      stdout: `[${repo.branch} ${hash}] ${msg}\n ${st.staged.length} file(s) changed`,
      stderr: '',
      state: toState(repo),
    };
  }

  if (sub === 'log') {
    if (!repo.commits.length) return { ok: false, stdout: '', stderr: 'fatal: your current branch does not have any commits yet', state: toState(repo) };
    const out = repo.commits.map((c) => `commit ${c.hash} (${c.branch})\n    ${c.msg}`).join('\n\n');
    return { ok: true, stdout: out, stderr: '', state: toState(repo) };
  }

  if (sub === 'remote') {
    if (tokens[2] === '-v' || !tokens[2]) {
      const entries = Object.entries(repo.remotes);
      const out = entries.length ? entries.map(([n, u]) => `${n}\t${u} (fetch)\n${n}\t${u} (push)`).join('\n') : '(尚未配置远程仓库)';
      return { ok: true, stdout: out, stderr: '', state: toState(repo) };
    }
    if (tokens[2] === 'add' && tokens[3] && tokens[4]) {
      repo.remotes[tokens[3]] = tokens[4];
      repo.stepsDone.gitRemoteAdd = true;
      return { ok: true, stdout: `已关联远程仓库 ${tokens[3]} -> ${tokens[4]}`, stderr: '', state: toState(repo) };
    }
    return { ok: false, stdout: '', stderr: '用法：git remote add origin https://gitee.com/team/project.git 或 git remote -v', state: toState(repo) };
  }

  if (sub === 'push') {
    const hasU = tokens.includes('-u') || tokens.includes('--set-upstream');
    const posArgs = tokens.slice(2).filter((t) => !t.startsWith('-'));
    const remoteName = posArgs[0] || 'origin';
    const targetBranch = posArgs[1] || repo.branch || repo.defaultBranch;
    if (!repo.remotes[remoteName]) {
      return { ok: false, stdout: '', stderr: `fatal: '${remoteName}' does not appear to be a git repository（提示：先 git remote add origin ...）`, state: toState(repo) };
    }
    if (!repo.commits.length) {
      return { ok: false, stdout: '', stderr: 'error: src refspec does not match any（提示：先 git commit）', state: toState(repo) };
    }
    if (!repo.branches.has(targetBranch)) {
      return { ok: false, stdout: '', stderr: `error: src refspec ${targetBranch} does not match any（当前分支为 ${repo.branch}）`, state: toState(repo) };
    }
    repo.pushedCommits = [...repo.commits];
    if (hasU) repo.stepsDone.gitPushU = true;
    return {
      ok: true,
      stdout: `To ${repo.remotes[remoteName]}\n * [new branch]      ${targetBranch} -> ${targetBranch}${hasU ? `\nbranch '${targetBranch}' set up to track '${remoteName}/${targetBranch}'.` : ''}`,
      stderr: '',
      state: toState(repo),
    };
  }

  if (sub === 'branch') {
    const name = tokens[2];
    if (!name) {
      const out = [...repo.branches].map((b) => (b === repo.branch ? `* ${b}` : `  ${b}`)).join('\n');
      return { ok: true, stdout: out, stderr: '', state: toState(repo) };
    }
    repo.branches.add(name);
    return { ok: true, stdout: `已创建分支 ${name}（注意：git branch 只创建不切换，切换需 git checkout ${name}）`, stderr: '', state: toState(repo) };
  }

  if (sub === 'checkout' || sub === 'switch') {
    if (tokens[2] === '--' && tokens[3]) {
      const f = tokens[3];
      const base = repo.stagedSnapshot[f] ?? repo.committedSnapshot[f];
      if (base === undefined) {
        return { ok: false, stdout: '', stderr: `error: pathspec '${f}' did not match any tracked file`, state: toState(repo) };
      }
      repo.files[f] = base;
      return { ok: true, stdout: `Updated 1 path from the index (${f} 的未暂存修改已撤销)`, stderr: '', state: toState(repo) };
    }
    if ((tokens[2] === '-b' || tokens[2] === '-c') && tokens[3]) {
      repo.branches.add(tokens[3]);
      repo.branch = tokens[3];
      return { ok: true, stdout: `Switched to a new branch '${tokens[3]}'`, stderr: '', state: toState(repo) };
    }
    const target = tokens[2];
    if (target && repo.branches.has(target)) {
      repo.branch = target;
      return { ok: true, stdout: `Switched to branch '${target}'`, stderr: '', state: toState(repo) };
    }
    return { ok: false, stdout: '', stderr: `error: pathspec '${target || ''}' did not match any branch`, state: toState(repo) };
  }

  if (sub === 'diff') {
    const st = toState(repo);
    return {
      ok: true,
      stdout: st.modified.length ? `Modified files: ${st.modified.join(', ')}` : '(工作区与暂存区无差异)',
      stderr: '',
      state: st,
    };
  }

  if (sub === 'pull' || sub === 'fetch') {
    return { ok: true, stdout: 'Already up to date.', stderr: '', state: toState(repo) };
  }

  if (sub === 'show') {
    const top = repo.commits[0];
    return {
      ok: Boolean(top),
      stdout: top ? `commit ${top.hash} (${top.branch})\n    ${top.msg}` : '',
      stderr: top ? '' : '尚无提交记录',
      state: toState(repo),
    };
  }

  return { ok: false, stdout: '', stderr: `沙箱暂不支持 git ${sub}`, state: toState(repo) };
}
