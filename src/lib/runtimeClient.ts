import type { GitSandboxState, LabDefinition, PythonRunResult } from '../types';
import runtimeBundle from '../data/runtime-bundle.json';
import { runPythonInBrowser } from './browserPython';
import { resetBrowserGit, runBrowserGit } from './browserGit';

export interface RuntimeHealth {
  ok: boolean;
  mode: 'local-server' | 'cloudflare-edge' | 'browser-only';
  python: string;
  git: string;
  cloudSync: boolean;
}

let cachedMode: RuntimeHealth['mode'] | null = null;

export function getBundledLabs(): LabDefinition[] {
  return (runtimeBundle.labs as unknown as LabDefinition[]).map((lab) => {
    const clone = { ...lab } as LabDefinition & { testCode?: string };
    delete clone.testCode;
    return clone;
  });
}

export async function detectRuntimeHealth(): Promise<RuntimeHealth> {
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const data = await res.json();
      if (data.mode === 'cloudflare-edge') {
        cachedMode = 'cloudflare-edge';
        return {
          ok: true,
          mode: 'cloudflare-edge',
          python: data.python || 'Pyodide Python 3.12 (云端浏览器)',
          git: data.git || 'Git 沙箱 (浏览器端)',
          cloudSync: Boolean(data.cloudSync),
        };
      }
      cachedMode = 'local-server';
      return {
        ok: true,
        mode: 'local-server',
        python: data.python || 'Python 3.11',
        git: data.git || 'Git',
        cloudSync: true,
      };
    }
  } catch {
    /* fallback to browser-only */
  }
  cachedMode = 'browser-only';
  return {
    ok: true,
    mode: 'browser-only',
    python: 'Pyodide Python 3.12 (浏览器端)',
    git: 'Git 沙箱 (浏览器端)',
    cloudSync: false,
  };
}

export async function executePython(
  code: string,
  labId: string,
  runTests: boolean,
  onStatus?: (msg: string) => void,
): Promise<PythonRunResult> {
  if (cachedMode === 'local-server') {
    try {
      const res = await fetch('/api/run-python', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, labId, runTests }),
      });
      if (res.ok) return (await res.json()) as PythonRunResult;
    } catch {
      /* fallback to browser Pyodide */
    }
  }
  return runPythonInBrowser(code, labId, runTests, onStatus);
}

export async function resetGitSandbox(
  sessionId: string,
  defaultBranch: 'master' | 'main',
): Promise<{ ok: boolean; state: GitSandboxState }> {
  if (cachedMode === 'local-server') {
    try {
      const res = await fetch('/api/git-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, defaultBranch }),
      });
      if (res.ok) return (await res.json()) as { ok: boolean; state: GitSandboxState };
    } catch {
      /* fallback to browser git */
    }
  }
  return resetBrowserGit(sessionId, defaultBranch);
}

export async function executeGitCommand(
  sessionId: string,
  command: string,
  defaultBranch: 'master' | 'main',
): Promise<{ ok: boolean; stdout: string; stderr: string; state: GitSandboxState }> {
  if (cachedMode === 'local-server') {
    try {
      const res = await fetch('/api/run-git', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, command, defaultBranch }),
      });
      if (res.ok) return (await res.json()) as { ok: boolean; stdout: string; stderr: string; state: GitSandboxState };
    } catch {
      /* fallback to browser git */
    }
  }
  return runBrowserGit(sessionId, command, defaultBranch);
}
