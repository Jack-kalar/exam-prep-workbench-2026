import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderGit2,
  GitBranch,
  HardDrive,
  RotateCcw,
  Send,
  Server,
  Terminal,
} from 'lucide-react';
import type { GitSandboxState, LabDefinition } from '../types';
import { executeGitCommand, resetGitSandbox } from '../lib/runtimeClient';

interface LogEntry {
  cmd: string;
  cwd: string;
  ok: boolean;
  stdout: string;
  stderr: string;
}

interface Props {
  lab: LabDefinition;
  passed: boolean;
  onLabPassed: (labId: string) => void;
}

export function GitLabPanel({ lab, passed, onLabPassed }: Props) {
  const [sessionId] = useState(() => `git-${Math.random().toString(36).slice(2, 10)}`);
  const [branchMode, setBranchMode] = useState<'master' | 'main'>('master');
  const [state, setState] = useState<GitSandboxState | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [cmd, setCmd] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [showVisualizer, setShowVisualizer] = useState<boolean>(() => window.innerHeight >= 760);
  const endRef = useRef<HTMLDivElement>(null);

  const resetSandbox = useCallback(
    async (branch: 'master' | 'main') => {
      setBusy(true);
      try {
        const data = await resetGitSandbox(sessionId, branch);
        setState(data.state);
        setLogs([
          {
            cmd: `# 沙箱已就绪（默认分支：${branch}，当前位于 ~，内含本地项目 School/）`,
            cwd: '~',
            ok: true,
            stdout: `目标：完成 ${branch === 'master' ? '软件简 1（推送 master）' : '变式 V4（推送 main）'} 6 步推送至 https://gitee.com/team/project.git（输入 help 查看命令）`,
            stderr: '',
          },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [sessionId],
  );

  useEffect(() => {
    void resetSandbox(branchMode);
  }, [branchMode, resetSandbox]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const runCommand = async (raw: string) => {
    const line = raw.trim();
    if (!line || busy) return;
    if (line === 'clear') {
      setLogs([]);
      setCmd('');
      return;
    }
    setBusy(true);
    const prevCwd = state?.cwd || '~';
    try {
      const data = await executeGitCommand(sessionId, line, branchMode);
      setState(data.state);
      setLogs((prev) => [...prev, { cmd: line, cwd: prevCwd, ok: data.ok, stdout: data.stdout, stderr: data.stderr }]);
      setHistory((prev) => [line, ...prev.slice(0, 40)]);
      setHistIdx(-1);
      setCmd('');

      const allDone =
        data.state.stepsDone.cdSchool &&
        data.state.stepsDone.gitInit &&
        data.state.stepsDone.gitAdd &&
        data.state.stepsDone.gitCommit &&
        data.state.stepsDone.gitRemoteAdd &&
        data.state.stepsDone.gitPushU &&
        data.state.pushedCommits.length > 0;
      if (allDone) onLabPassed(lab.id);
    } finally {
      setBusy(false);
    }
  };

  const steps = [
    { key: 'cdSchool', label: '1. cd School', done: state?.stepsDone.cdSchool },
    { key: 'gitInit', label: '2. git init', done: state?.stepsDone.gitInit },
    { key: 'gitAdd', label: '3. git add .', done: state?.stepsDone.gitAdd },
    { key: 'gitCommit', label: '4. git commit', done: state?.stepsDone.gitCommit },
    { key: 'gitRemoteAdd', label: '5. remote add', done: state?.stepsDone.gitRemoteAdd },
    { key: 'gitPushU', label: `6. push -u ${branchMode}`, done: state?.stepsDone.gitPushU },
  ] as const;

  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--ws-surface)]">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-line)] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <Terminal className="size-3" /> Git 沙箱
          </span>
          <span className="text-[13px] font-semibold text-[var(--ws-ink)]">{lab.shortTitle}</span>
          {(passed || doneCount === 6) && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-3" /> 6/6 已通关
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-[var(--ws-line)] bg-[var(--ws-tint)] p-0.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setBranchMode('master')}
              className={`whitespace-nowrap rounded-md px-2 py-1 font-medium cursor-pointer ${
                branchMode === 'master'
                  ? 'bg-[var(--ws-raised)] text-violet-700 shadow-xs dark:text-violet-300'
                  : 'text-[var(--ws-ink-mute)]'
              }`}
            >
              简1 (master)
            </button>
            <button
              type="button"
              onClick={() => setBranchMode('main')}
              className={`whitespace-nowrap rounded-md px-2 py-1 font-medium cursor-pointer ${
                branchMode === 'main'
                  ? 'bg-[var(--ws-raised)] text-violet-700 shadow-xs dark:text-violet-300'
                  : 'text-[var(--ws-ink-mute)]'
              }`}
            >
              V4 (main)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowVisualizer((v) => !v)}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--ws-line)] px-2 text-[11.5px] text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            四区图 {showVisualizer ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          </button>

          <button
            type="button"
            onClick={() => void resetSandbox(branchMode)}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--ws-line)] px-2 text-[11.5px] text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            <RotateCcw className="size-3" /> 重置
          </button>
        </div>
      </div>

      {/* Collapsible 4-Zone Git Visualizer (2x2 on narrow screens, 4-col on wide -> zero cramped 100px cards!) */}
      {showVisualizer && (
        <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-[var(--ws-line-soft)] bg-violet-500/[0.03] p-2.5 xl:grid-cols-4">
          <div className="min-w-0 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] p-2">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[var(--ws-ink-mute)]">
              <span className="flex items-center gap-1 whitespace-nowrap">
                <HardDrive className="size-3 shrink-0 text-amber-500" /> 工作区
              </span>
              <span className="truncate font-mono">{state?.cwd || '~'}</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {[...(state?.untracked || []), ...(state?.modified || [])].length === 0 ? (
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400">干净 (clean)</span>
              ) : (
                [...(state?.untracked || []), ...(state?.modified || [])].map((f) => (
                  <span key={f} className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10.5px] text-amber-700 dark:text-amber-300">
                    {f}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] p-2">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[var(--ws-ink-mute)]">
              <span className="flex items-center gap-1 whitespace-nowrap">
                <ArrowRight className="size-3 shrink-0 text-cyan-500" /> 暂存区
              </span>
              <span className="whitespace-nowrap font-mono">git add</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {!state?.staged.length ? (
                <span className="text-[11px] text-[var(--ws-ink-faint)]">空</span>
              ) : (
                state.staged.map((f) => (
                  <span key={f} className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10.5px] text-cyan-700 dark:text-cyan-300">
                    {f}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] p-2">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[var(--ws-ink-mute)]">
              <span className="flex items-center gap-1 whitespace-nowrap">
                <FolderGit2 className="size-3 shrink-0 text-violet-500" /> 本地库
              </span>
              <span className="inline-flex items-center gap-0.5 whitespace-nowrap font-mono text-[10.5px] text-violet-600 dark:text-violet-300">
                <GitBranch className="size-2.5 shrink-0" /> {state?.branch || '未init'}
              </span>
            </div>
            <div className="mt-1">
              {!state?.commits.length ? (
                <span className="text-[11px] text-[var(--ws-ink-faint)]">尚无提交</span>
              ) : (
                <div className="truncate font-mono text-[10.5px] text-violet-700 dark:text-violet-300">
                  {state.commits[0]}
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] p-2">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[var(--ws-ink-mute)]">
              <span className="flex items-center gap-1 whitespace-nowrap">
                <Server className="size-3 shrink-0 text-emerald-500" /> 远程 origin
              </span>
              <span className="whitespace-nowrap">{state?.remotes.length ? '已关联' : '未关联'}</span>
            </div>
            <div className="mt-1">
              {!state?.pushedCommits.length ? (
                <span className="text-[11px] text-[var(--ws-ink-faint)]">尚未推送</span>
              ) : (
                <div className="truncate font-mono text-[10.5px] text-emerald-600 dark:text-emerald-400">
                  ✓ {state.pushedCommits[0]}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Single-Row Scrollable 6-Step Progress Strip */}
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--ws-line-soft)] px-3 py-1.5 text-[11px]">
        <span className="shrink-0 font-semibold text-[var(--ws-ink-mute)]">{doneCount}/6：</span>
        {steps.map((s) => (
          <span
            key={s.key}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-mono ${
              s.done
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-[var(--ws-tint)] text-[var(--ws-ink-mute)]'
            }`}
          >
            {s.done ? '✓' : '○'} {s.label}
          </span>
        ))}
      </div>

      {/* Interactive Terminal Screen — generous min-h + proper word wrapping so nothing clips */}
      <div className="min-h-[200px] flex-1 overflow-y-auto overflow-x-hidden bg-slate-950 p-3.5 font-mono text-[12.5px] leading-relaxed text-slate-100">
        {logs.map((entry, idx) => (
          <div key={idx} className="mb-3">
            <div className="flex flex-wrap items-center gap-1.5 text-violet-300 break-all">
              <span className="text-emerald-400">student@exam</span>
              <span className="text-cyan-400">{entry.cwd}</span>
              <span className="text-slate-500">$</span>
              <span className="text-white">{entry.cmd}</span>
            </div>
            {entry.stdout && <pre className="mt-1 whitespace-pre-wrap break-words text-slate-200">{entry.stdout}</pre>}
            {entry.stderr && (
              <pre className={`mt-1 whitespace-pre-wrap break-words ${entry.ok ? 'text-slate-400' : 'text-rose-300'}`}>
                {entry.stderr}
              </pre>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Single-Row Horizontally Scrollable Quick Commands + Command Input */}
      <div className="shrink-0 border-t border-slate-800 bg-slate-900 p-2.5">
        <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[11px] text-slate-400">快捷演练：</span>
          {[
            'cd School',
            'git init',
            'git status',
            'git add .',
            'git commit -m "init: 初始化项目"',
            'git remote add origin https://gitee.com/team/project.git',
            `git push -u origin ${branchMode}`,
            'git log',
            'edit a.txt',
            'git checkout -- a.txt',
            'git checkout -b dev',
          ].map((quick) => (
            <button
              key={quick}
              type="button"
              onClick={() => void runCommand(quick)}
              className="shrink-0 whitespace-nowrap rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] text-slate-300 transition-colors hover:border-violet-500/60 hover:text-white cursor-pointer"
            >
              {quick}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runCommand(cmd);
          }}
          className="flex items-center gap-2"
        >
          <span className="shrink-0 font-mono text-[12px] text-emerald-400">{state?.cwd || '~'} $</span>
          <input
            type="text"
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' && history.length) {
                e.preventDefault();
                const next = Math.min(histIdx + 1, history.length - 1);
                setHistIdx(next);
                setCmd(history[next]);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = histIdx - 1;
                setHistIdx(next);
                setCmd(next >= 0 ? history[next] : '');
              }
            }}
            placeholder={`输入命令（如 cd School、help、clear）回车执行…`}
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-[13px] text-white placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !cmd.trim()}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[12px] font-semibold text-white hover:bg-violet-700 disabled:opacity-40 cursor-pointer"
          >
            <Send className="size-3.5" /> 执行
          </button>
        </form>
      </div>
    </div>
  );
}
