import { useState } from 'react';
import { CheckCircle2, Code2, ExternalLink, PanelLeftClose, PanelLeftOpen, Terminal } from 'lucide-react';
import type { LabDefinition, ProgressState } from '../types';
import { GitLabPanel } from './GitLabPanel';
import { PythonLabPanel } from './PythonLabPanel';

interface Props {
  labs: LabDefinition[];
  activeLabId: string;
  dark: boolean;
  progress: ProgressState;
  injectedSnippet: string | null;
  onSelectLab: (labId: string) => void;
  onSaveDraft: (draftKey: string, code: string) => void;
  onLabPassed: (labId: string) => void;
  onClearSnippet: () => void;
  onOpenQuestion: (qid: string) => void;
}

export function LabsHubView({
  labs,
  activeLabId,
  dark,
  progress,
  injectedSnippet,
  onSelectLab,
  onSaveDraft,
  onLabPassed,
  onClearSnippet,
  onOpenQuestion,
}: Props) {
  const [listCollapsed, setListCollapsed] = useState<boolean>(() => window.innerWidth < 1160);
  const activeLab = labs.find((l) => l.id === activeLabId) || labs[0];
  const passedCount = labs.filter((l) => progress.labsPassed[l.id]).length;

  if (!activeLab) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-[14px] text-[var(--ws-ink-mute)]">
        正在加载本地实验与编译器环境…
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {/* Collapsible Left Lab Selector */}
      {!listCollapsed ? (
        <aside className="flex w-full shrink-0 flex-col border-b border-[var(--ws-line)] bg-[var(--ws-rail)] lg:w-[272px] lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--ws-line-soft)] px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[13.5px] font-bold text-[var(--ws-ink)]">实战实验列表</h2>
                <span className="shrink-0 rounded-full bg-violet-600/12 px-2 py-0.5 text-[10.5px] font-semibold text-violet-700 dark:text-violet-300">
                  {passedCount}/{labs.length}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setListCollapsed(true)}
              title="收起实验列表（最大化编程区）"
              className="hidden lg:grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
            >
              <PanelLeftClose className="size-4" />
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto p-2 lg:flex-1 lg:flex-col lg:overflow-y-auto">
            {labs.map((lab) => {
              const active = lab.id === activeLab.id;
              const passed = Boolean(progress.labsPassed[lab.id]);
              return (
                <button
                  key={lab.id}
                  type="button"
                  onClick={() => onSelectLab(lab.id)}
                  className={`flex min-w-[205px] flex-col rounded-xl border p-2.5 text-left transition-all lg:min-w-0 cursor-pointer ${
                    active
                      ? 'border-violet-500/60 bg-violet-600/10 shadow-xs dark:bg-violet-400/12'
                      : 'border-[var(--ws-line-soft)] bg-[var(--ws-surface)] hover:border-violet-400/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-semibold text-violet-600 dark:text-violet-300">{lab.dateLabel}</span>
                    {passed ? (
                      <span className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-3" /> 通关
                      </span>
                    ) : (
                      <span className="rounded bg-[var(--ws-tint)] px-1.5 py-0.5 text-[10px] text-[var(--ws-ink-mute)]">
                        {lab.difficulty}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ws-ink)]">
                    {lab.kind === 'git' ? (
                      <Terminal className="size-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <Code2 className="size-3.5 shrink-0 text-violet-500" />
                    )}
                    <span className="truncate">{lab.shortTitle}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[var(--ws-ink-mute)]">{lab.badge}</div>
                </button>
              );
            })}
          </div>

          <div className="hidden border-t border-[var(--ws-line-soft)] p-2.5 lg:block">
            <div className="mb-1.5 text-[11px] font-semibold text-[var(--ws-ink-mute)]">关联考题直达</div>
            <div className="flex flex-wrap gap-1">
              {activeLab.questionIds.slice(0, 8).map((qid) => (
                <button
                  key={qid}
                  type="button"
                  onClick={() => onOpenQuestion(qid)}
                  className="inline-flex items-center gap-0.5 rounded-md border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--ws-ink-soft)] hover:border-violet-400 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
                >
                  {qid}
                  <ExternalLink className="size-2.5 opacity-60" />
                </button>
              ))}
            </div>
          </div>
        </aside>
      ) : (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--ws-line)] bg-[var(--ws-rail)] px-3 py-1.5 lg:w-[44px] lg:flex-col lg:justify-start lg:border-r lg:border-b-0 lg:px-0 lg:py-2.5">
          <button
            type="button"
            onClick={() => setListCollapsed(false)}
            title="展开全部 9 个实验列表"
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2 text-[11.5px] font-medium text-[var(--ws-ink-soft)] hover:text-violet-600 lg:size-8 lg:justify-center lg:px-0 cursor-pointer"
          >
            <PanelLeftOpen className="size-4" />
            <span className="lg:hidden">切换实验 ({passedCount}/{labs.length})</span>
          </button>
          <select
            value={activeLab.id}
            onChange={(e) => onSelectLab(e.target.value)}
            className="max-w-[240px] rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2 py-1 text-[12px] text-[var(--ws-ink)] lg:hidden"
          >
            {labs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.shortTitle}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Right Full Interactive IDE / Git Sandbox */}
      <div className="min-h-0 min-w-0 flex-1">
        {activeLab.kind === 'git' ? (
          <GitLabPanel lab={activeLab} passed={Boolean(progress.labsPassed[activeLab.id])} onLabPassed={onLabPassed} />
        ) : (
          <PythonLabPanel
            lab={activeLab}
            dark={dark}
            initialSnippet={injectedSnippet}
            passed={Boolean(progress.labsPassed[activeLab.id])}
            savedDrafts={progress.codeDrafts}
            onSaveDraft={onSaveDraft}
            onLabPassed={onLabPassed}
            onClearSnippet={onClearSnippet}
          />
        )}
      </div>
    </div>
  );
}
