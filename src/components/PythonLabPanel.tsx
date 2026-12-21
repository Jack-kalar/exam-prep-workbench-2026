import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Eye,
  FlaskConical,
  ListChecks,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Terminal,
  Workflow,
  X,
  XCircle,
} from 'lucide-react';
import type { LabDefinition, PythonRunResult } from '../types';
import { executePython } from '../lib/runtimeClient';

type TemplateMode = 'reference' | 'guided' | 'blank';

interface Props {
  lab: LabDefinition;
  dark: boolean;
  compact?: boolean;
  initialSnippet?: string | null;
  passed: boolean;
  savedDrafts: Record<string, string>;
  onSaveDraft: (draftKey: string, code: string) => void;
  onLabPassed: (labId: string) => void;
  onClearSnippet?: () => void;
  insertTargetLabel?: string | null;
  onInsertToAnswer?: (code: string) => void;
}

/** Authentic 4-space Python Tab indent & Shift-Tab unindent keymap (keeps focus inside editor!). */
function createPythonIndentKeymap(onModEnter: () => void) {
  return keymap.of([
    {
      key: 'Tab',
      run(view: EditorView) {
        const { state } = view;
        const sel = state.selection.main;
        if (sel.empty) {
          view.dispatch({
            changes: { from: sel.from, to: sel.to, insert: '    ' },
            selection: { anchor: sel.from + 4 },
          });
          return true;
        }
        const fromLine = state.doc.lineAt(sel.from);
        const toLine = state.doc.lineAt(sel.to);
        const changes = [];
        for (let ln = fromLine.number; ln <= toLine.number; ln++) {
          const line = state.doc.line(ln);
          changes.push({ from: line.from, insert: '    ' });
        }
        view.dispatch({ changes });
        return true;
      },
    },
    {
      key: 'Shift-Tab',
      run(view: EditorView) {
        const { state } = view;
        const sel = state.selection.main;
        const fromLine = state.doc.lineAt(sel.from);
        const toLine = state.doc.lineAt(sel.to);
        const changes = [];
        for (let ln = fromLine.number; ln <= toLine.number; ln++) {
          const line = state.doc.line(ln);
          const leading = line.text.match(/^ {1,4}/)?.[0] || (line.text.startsWith('\t') ? '\t' : '');
          if (leading) {
            changes.push({ from: line.from, to: line.from + leading.length, insert: '' });
          }
        }
        if (changes.length) view.dispatch({ changes });
        return true;
      },
    },
    {
      key: 'Mod-Enter',
      run() {
        onModEnter();
        return true;
      },
    },
  ]);
}

export function PythonLabPanel({
  lab,
  dark,
  compact = false,
  initialSnippet,
  passed,
  savedDrafts,
  onSaveDraft,
  onLabPassed,
  onClearSnippet,
  insertTargetLabel,
  onInsertToAnswer,
}: Props) {
  const [mode, setMode] = useState<TemplateMode>('reference');
  const draftKey = `${lab.id}:${mode}`;
  const defaultCode = lab.templates?.[mode] ?? '';
  const [code, setCode] = useState<string>(() => initialSnippet || savedDrafts[draftKey] || defaultCode);
  const [usingSnippet, setUsingSnippet] = useState<boolean>(Boolean(initialSnippet));
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [result, setResult] = useState<PythonRunResult | null>(null);
  const [consoleTab, setConsoleTab] = useState<'tests' | 'stdout' | 'trace'>('tests');
  const [consoleHeight, setConsoleHeight] = useState<number>(() => (compact ? 200 : 225));
  const [consoleCollapsed, setConsoleCollapsed] = useState<boolean>(false);
  const [showChecklist, setShowChecklist] = useState<boolean>(() => !compact && window.innerHeight >= 860);
  const [peekRefOpen, setPeekRefOpen] = useState<boolean>(false);
  const [fontSize, setFontSize] = useState<number>(13.5);
  const [copied, setCopied] = useState(false);
  const [insertedToast, setInsertedToast] = useState(false);

  const runCodeRef = useRef<(runTests: boolean) => void>(() => {});
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

  // Sync when injected lecture snippet changes
  useEffect(() => {
    if (initialSnippet) {
      setCode(initialSnippet);
      setUsingSnippet(true);
      setResult(null);
    } else {
      setUsingSnippet(false);
    }
  }, [initialSnippet]);

  // Sync when lab or mode changes (only if not actively holding an injected snippet)
  useEffect(() => {
    if (usingSnippet) return;
    const key = `${lab.id}:${mode}`;
    setCode(savedDrafts[key] ?? lab.templates?.[mode] ?? '');
    setResult(null);
  }, [lab.id, mode, usingSnippet]);

  const handleSelectMode = (nextMode: TemplateMode) => {
    setUsingSnippet(false);
    onClearSnippet?.();
    setMode(nextMode);
    const key = `${lab.id}:${nextMode}`;
    setCode(savedDrafts[key] ?? lab.templates?.[nextMode] ?? '');
    setResult(null);
  };

  const handleChange = (val: string) => {
    setCode(val);
    if (!usingSnippet) {
      onSaveDraft(draftKey, val);
    }
  };

  const runCode = useCallback(
    async (runTests: boolean) => {
      if (running) return;
      setRunning(true);
      setStatusMsg('正在执行 Python 代码…');
      setConsoleCollapsed(false);
      try {
        const data = await executePython(code, lab.id, runTests, (msg) => setStatusMsg(msg));
        setResult(data);
        if (runTests && data.tests?.length) {
          setConsoleTab('tests');
          if (data.ok) onLabPassed(lab.id);
        } else if (data.trace?.length) {
          setConsoleTab('trace');
        } else {
          setConsoleTab('stdout');
        }
      } catch (err) {
        setResult({
          ok: false,
          stdout: '',
          stderr: `Python 执行异常：${err instanceof Error ? err.message : String(err)}`,
          exitCode: 1,
          durationMs: 0,
          astWarnings: [],
          tests: [],
          trace: [],
        });
        setConsoleTab('stdout');
      } finally {
        setRunning(false);
        setStatusMsg('');
      }
    },
    [code, lab.id, onLabPassed, running],
  );

  runCodeRef.current = runCode;

  // Vertical drag-resize between Editor and Output Console
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const dy = dragRef.current.startY - e.clientY;
      const next = Math.max(110, Math.min(460, dragRef.current.startH + dy));
      setConsoleHeight(next);
    };
    const onUp = () => {
      dragRef.current = null;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const extensions = useMemo(
    () => [
      python(),
      createPythonIndentKeymap(() => runCodeRef.current(!usingSnippet)),
      EditorView.theme({
        '&': { fontSize: `${fontSize}px`, height: '100%' },
        '.cm-scroller': { overflow: 'auto', fontFamily: "'JetBrains Mono', Consolas, monospace" },
      }),
    ],
    [fontSize, usingSnippet],
  );

  const handleReset = () => {
    setUsingSnippet(false);
    onClearSnippet?.();
    const fresh = lab.templates?.[mode] ?? '';
    setCode(fresh);
    onSaveDraft(draftKey, fresh);
    setResult(null);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleInsert = () => {
    if (!onInsertToAnswer) return;
    onInsertToAnswer(code);
    setInsertedToast(true);
    setTimeout(() => setInsertedToast(false), 1800);
  };

  const passCount = result?.tests?.filter((t) => t.passed).length ?? 0;
  const totalTests = result?.tests?.length ?? 0;

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-[var(--ws-surface)]">
      {/* Compact Single-Row-First Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-line)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-md bg-violet-600/12 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-400/15 dark:text-violet-300">
            Python 3.11
          </span>
          <span className="truncate text-[13px] font-semibold text-[var(--ws-ink)]">{lab.shortTitle}</span>
          {passed && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-3" /> 已通关
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 3-Step Mode Segmented Switcher */}
          <div className="inline-flex rounded-lg border border-[var(--ws-line)] bg-[var(--ws-tint)] p-0.5 text-[11.5px]">
            {(
              [
                ['reference', '① 参考'],
                ['guided', '② 挖空'],
                ['blank', '③ 盲写'],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => handleSelectMode(m)}
                className={`whitespace-nowrap rounded-md px-2 py-1 font-medium transition-all cursor-pointer ${
                  !usingSnippet && mode === m
                    ? 'bg-[var(--ws-raised)] text-violet-700 shadow-xs dark:text-violet-300'
                    : 'text-[var(--ws-ink-mute)] hover:text-[var(--ws-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode !== 'reference' && !usingSnippet && (
            <button
              type="button"
              onClick={() => setPeekRefOpen(true)}
              title="对照参考答案（不覆盖当前草稿）"
              className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--ws-line)] px-2 text-[11.5px] text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] cursor-pointer"
            >
              <Eye className="size-3.5 text-violet-500" /> 参考
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowChecklist((v) => !v)}
            title="展开/收起考场得分检查点"
            className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11.5px] cursor-pointer ${
              showChecklist
                ? 'border-violet-400/60 bg-violet-600/10 text-violet-700 dark:text-violet-300'
                : 'border-[var(--ws-line)] text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)]'
            }`}
          >
            <ListChecks className="size-3.5" /> 要点
          </button>

          {/* Font size quick adjust */}
          <div className="hidden sm:inline-flex items-center rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)]">
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(11.5, s - 1))}
              title="缩小代码字号"
              className="grid size-7 place-items-center text-[var(--ws-ink-mute)] hover:text-[var(--ws-ink)] cursor-pointer"
            >
              <Minus className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(18, s + 1))}
              title="放大代码字号"
              className="grid size-7 place-items-center border-l border-[var(--ws-line-soft)] text-[var(--ws-ink-mute)] hover:text-[var(--ws-ink)] cursor-pointer"
            >
              <Plus className="size-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleReset}
            title="重置当前模板代码"
            className="grid size-7 place-items-center rounded-lg border border-[var(--ws-line)] text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            title="复制代码"
            className="grid size-7 place-items-center rounded-lg border border-[var(--ws-line)] text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            {copied ? <Check className="size-3.5 text-emerald-500" /> : <ClipboardCopy className="size-3.5" />}
          </button>

          {onInsertToAnswer && insertTargetLabel && (
            <button
              type="button"
              onClick={handleInsert}
              title={`将编辑器代码填入 ${insertTargetLabel} 的答题框`}
              className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-2.5 text-[11.5px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300 cursor-pointer"
            >
              {insertedToast ? (
                <>
                  <Check className="size-3.5" /> 已填入
                </>
              ) : (
                <>填入 {insertTargetLabel}</>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={running}
            onClick={() => void runCode(false)}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 text-[12px] font-medium text-[var(--ws-ink)] hover:border-violet-400/60 disabled:opacity-50 cursor-pointer"
          >
            <Play className="size-3" /> 运行
          </button>

          <button
            type="button"
            disabled={running}
            onClick={() => void runCode(true)}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-lg bg-violet-600 px-3 text-[12px] font-semibold text-white shadow-xs transition-all hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
          >
            <FlaskConical className="size-3.5" />
            {running ? '评测中…' : '运行并评测'}
          </button>
        </div>
      </div>

      {/* Injected Lecture Snippet Banner */}
      {usingSnippet && (
        <div className="flex items-center justify-between gap-2 border-b border-violet-500/25 bg-violet-600/10 px-3.5 py-1.5 text-[12px] text-violet-800 dark:text-violet-200">
          <span>当前运行的是从讲义载入的代码片段（可点击「运行」直接执行，或切回完整实验模板进行自动评测）。</span>
          <button
            type="button"
            onClick={() => handleSelectMode('reference')}
            className="shrink-0 rounded-md bg-violet-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
          >
            切回实验模板
          </button>
        </div>
      )}

      {/* Collapsible Exam Checklist (capped height + scrollable so it NEVER crushes editor) */}
      {showChecklist && (
        <div className="max-h-[135px] shrink-0 overflow-y-auto border-b border-[var(--ws-line-soft)] bg-violet-500/[0.04] px-3.5 py-2 text-[12px]">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-semibold text-violet-700 dark:text-violet-300">{lab.badge} · 考场得分检查点</span>
            <button
              type="button"
              onClick={() => setShowChecklist(false)}
              className="text-[11px] text-[var(--ws-ink-mute)] hover:text-[var(--ws-ink)] cursor-pointer"
            >
              收起
            </button>
          </div>
          <ul className="space-y-0.5 text-[var(--ws-ink-soft)]">
            {lab.checklist.map((item, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-violet-500" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* AST Warnings Banner */}
      {result && result.astWarnings?.length > 0 && (
        <div className="shrink-0 border-b border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-[12px] text-amber-800 dark:text-amber-200">
          {result.astWarnings.map((w, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
              <span>
                <strong>第 {w.line} 行提醒：</strong>
                {w.message}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* CodeMirror 6 Editor — strictly constrained flex-1 min-h-0 so .cm-scroller scrolls smoothly! */}
      <div className="relative min-h-[160px] flex-1 overflow-hidden">
        <CodeMirror
          value={code}
          className="h-full"
          height="100%"
          extensions={extensions}
          theme={dark ? oneDark : undefined}
          onChange={handleChange}
          indentWithTab={false}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLineGutter: true,
            foldGutter: true,
            autocompletion: true,
            indentOnInput: true,
            tabSize: 4,
          }}
        />
      </div>

      {/* Drag Resize Handle between Editor & Console */}
      {!consoleCollapsed && (
        <div
          onMouseDown={(e) => {
            dragRef.current = { startY: e.clientY, startH: consoleHeight };
            document.body.style.cursor = 'row-resize';
          }}
          title="上下拖拽调整控制台高度"
          className="group flex h-2 shrink-0 cursor-row-resize items-center justify-center border-t border-slate-800 bg-slate-900 hover:bg-violet-600/40"
        >
          <span className="h-0.5 w-10 rounded-full bg-slate-600 group-hover:bg-violet-300" />
        </div>
      )}

      {/* Bottom Output & Automated Test Console */}
      <div
        style={{ height: consoleCollapsed ? 38 : consoleHeight }}
        className="flex shrink-0 flex-col bg-slate-950 text-slate-100 transition-[height] duration-75"
      >
        <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900/95 px-3 text-[12px]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setConsoleTab('tests');
                setConsoleCollapsed(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium cursor-pointer ${
                consoleTab === 'tests' && !consoleCollapsed ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FlaskConical className="size-3.5 text-violet-400" />
              自动评测
              {totalTests > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[10.5px] font-bold ${
                    passCount === totalTests ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {passCount}/{totalTests}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setConsoleTab('stdout');
                setConsoleCollapsed(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium cursor-pointer ${
                consoleTab === 'stdout' && !consoleCollapsed ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Terminal className="size-3.5 text-cyan-400" />
              输出
            </button>
            <button
              type="button"
              onClick={() => {
                setConsoleTab('trace');
                setConsoleCollapsed(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium cursor-pointer ${
                consoleTab === 'trace' && !consoleCollapsed ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Workflow className="size-3.5 text-amber-400" />
              轨迹
              {result?.trace?.length ? (
                <span className="rounded-full bg-amber-500/20 px-1.5 text-[10.5px] text-amber-300">
                  {result.trace.length}
                </span>
              ) : null}
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            {result ? (
              <span className="inline-flex items-center gap-1.5">
                <span className={result.ok ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
                  {result.ok ? 'PASS' : `EXIT ${result.exitCode}`}
                </span>
                <span>{result.durationMs}ms</span>
              </span>
            ) : (
              <span className="hidden sm:inline">Tab 缩进 · Ctrl+Enter 评测</span>
            )}
            <button
              type="button"
              onClick={() => setConsoleCollapsed((v) => !v)}
              title={consoleCollapsed ? '展开控制台' : '折叠控制台（给编辑器更多空间）'}
              className="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              {consoleCollapsed ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </button>
          </div>
        </div>

        {!consoleCollapsed && (
          <div className="flex-1 overflow-y-auto p-3 font-mono text-[12.5px]">
            {!result && (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-center font-sans text-slate-400">
                <Sparkles className="size-4 text-violet-400/70" />
                <p className="text-[12.5px]">
                  {running && statusMsg
                    ? statusMsg
                    : '点击「运行并评测」或按 Ctrl+Enter 运行 Python 并检查全部考场断言。'}
                </p>
              </div>
            )}

            {result && consoleTab === 'tests' && (
              <div className="space-y-2 font-sans">
                {result.stderr && (
                  <pre className="whitespace-pre-wrap break-words rounded-lg border border-rose-500/30 bg-rose-950/50 p-2.5 font-mono text-[12px] text-rose-200">
                    {result.stderr}
                  </pre>
                )}
                {result.tests.length === 0 && !result.stderr && (
                  <div className="text-[12.5px] text-slate-400">
                    当前为普通运行模式。点击「运行并评测」执行全部自动化考场测试。
                  </div>
                )}
                {result.tests.map((t, i) => (
                  <div
                    key={i}
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[12.5px] ${
                      t.passed
                        ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-100'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-100'
                    }`}
                  >
                    {t.passed ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 size-4 shrink-0 text-rose-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{t.name}</div>
                      {t.detail && <div className="mt-0.5 font-mono text-[11.5px] opacity-85 break-all">{t.detail}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {result && consoleTab === 'stdout' && (
              <div className="space-y-2">
                {result.stdout ? (
                  <pre className="whitespace-pre-wrap break-words text-slate-100">{result.stdout}</pre>
                ) : (
                  <div className="text-slate-500">(无标准输出 stdout)</div>
                )}
                {result.stderr && (
                  <pre className="whitespace-pre-wrap break-words rounded-lg border border-rose-500/30 bg-rose-950/50 p-2.5 text-rose-200">
                    {result.stderr}
                  </pre>
                )}
              </div>
            )}

            {result && consoleTab === 'trace' && (
              <div className="space-y-2 font-sans">
                {result.trace.length === 0 ? (
                  <div className="text-[12.5px] text-slate-400">
                    本次运行未产生 Agent 调用轨迹（Lab 1 / Lab 4 / Lab 5 运行后将展示完整 Thought → Action → Observation）。
                  </div>
                ) : (
                  result.trace.map((step, i) => (
                    <div key={i} className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 text-[12px]">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-semibold text-violet-300">Step {i + 1}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">
                          Action: {step.action}
                        </span>
                      </div>
                      {step.thought && (
                        <div className="mt-1 text-slate-200">
                          <strong className="text-amber-300">Thought: </strong>
                          {step.thought}
                        </div>
                      )}
                      {step.action_input && Object.keys(step.action_input).length > 0 && (
                        <div className="mt-1 font-mono text-[11.5px] text-slate-300 break-all">
                          <strong className="font-sans text-cyan-300">Input: </strong>
                          {JSON.stringify(step.action_input)}
                        </div>
                      )}
                      {step.observation !== undefined && (
                        <div className="mt-1 text-emerald-200 break-words">
                          <strong className="text-emerald-400">Observation: </strong>
                          {String(step.observation)}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Peek Reference Code Modal (for guided / blank modes without wiping student draft) */}
      {peekRefOpen && lab.templates?.reference && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setPeekRefOpen(false)}
        >
          <div
            className="flex max-h-[85%] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
              <span className="text-[13px] font-semibold text-violet-300">参考实现对照（不会覆盖你的草稿）</span>
              <button
                type="button"
                onClick={() => setPeekRefOpen(false)}
                className="grid size-7 place-items-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-4 font-mono text-[12.5px] leading-relaxed text-slate-100">
              {lab.templates.reference}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
