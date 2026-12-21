import type { PythonRunResult } from '../types';
import runtimeBundle from '../data/runtime-bundle.json';

interface PyodideInstance {
  FS: {
    mkdirTree: (path: string) => void;
    writeFile: (path: string, data: string) => void;
  };
  globals: {
    set: (key: string, val: unknown) => void;
  };
  runPythonAsync: (code: string) => Promise<unknown>;
}

declare global {
  interface Window {
    loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideInstance>;
  }
}

const PYODIDE_CDNS = [
  'https://fastly.jsdelivr.net/pyodide/v0.27.5/full/',
  'https://gcore.jsdelivr.net/pyodide/v0.27.5/full/',
  'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/',
];

let pyodidePromise: Promise<PyodideInstance> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

async function getPyodide(onStatus?: (msg: string) => void): Promise<PyodideInstance> {
  if (pyodidePromise) return pyodidePromise;

  pyodidePromise = (async () => {
    let loadedBase = PYODIDE_CDNS[0];
    let ok = false;
    for (const base of PYODIDE_CDNS) {
      try {
        onStatus?.('正在首次加载浏览器 Python 3.12 运行时（约 3–6 秒，后续秒开）…');
        await loadScript(`${base}pyodide.js`);
        if (window.loadPyodide) {
          loadedBase = base;
          ok = true;
          break;
        }
      } catch {
        /* try next CDN */
      }
    }
    if (!ok || !window.loadPyodide) {
      pyodidePromise = null;
      throw new Error('无法加载 Pyodide Python 运行时，请检查网络连接后重试。');
    }

    onStatus?.('正在挂载 LangChain / LangGraph 考纲仿真运行库…');
    const py = await window.loadPyodide({ indexURL: loadedBase });

    // Mount all offline exam shims into /exam_shims
    py.FS.mkdirTree('/exam_shims');
    for (const [relPath, content] of Object.entries(runtimeBundle.shims as Record<string, string>)) {
      const fullPath = `/exam_shims/${relPath}`;
      const dir = fullPath.slice(0, fullPath.lastIndexOf('/'));
      py.FS.mkdirTree(dir);
      py.FS.writeFile(fullPath, content);
    }
    py.FS.writeFile('/exam_runner.py', runtimeBundle.runnerPy);

    await py.runPythonAsync(`
import sys
if '/exam_shims' not in sys.path:
    sys.path.insert(0, '/exam_shims')
`);
    return py;
  })();

  return pyodidePromise;
}

export async function runPythonInBrowser(
  code: string,
  labId: string,
  runTests: boolean,
  onStatus?: (msg: string) => void,
): Promise<PythonRunResult> {
  const lab = (runtimeBundle.labs as Array<{ id: string; testCode?: string }>).find((l) => l.id === labId);
  try {
    const py = await getPyodide(onStatus);
    const payload = JSON.stringify({
      code,
      labId,
      runTests: Boolean(runTests && lab?.testCode),
      testCode: lab?.testCode || '',
    });
    py.globals.set('__EXAM_PAYLOAD__', payload);
    const jsonOut = String(
      await py.runPythonAsync(`
import io, sys, runpy
_old_stdin, _old_stdout = sys.stdin, sys.stdout
sys.stdin = io.StringIO(__EXAM_PAYLOAD__)
_cap = io.StringIO()
sys.stdout = _cap
try:
    runpy.run_path('/exam_runner.py', run_name='__main__')
finally:
    sys.stdin, sys.stdout = _old_stdin, _old_stdout
_cap.getvalue()
`),
    );
    return JSON.parse(jsonOut) as PythonRunResult;
  } catch (err) {
    return {
      ok: false,
      stdout: '',
      stderr: err instanceof Error ? err.message : String(err),
      exitCode: 1,
      durationMs: 0,
      astWarnings: [],
      tests: [],
      trace: [],
    };
  }
}
