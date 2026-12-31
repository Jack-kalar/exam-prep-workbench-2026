import { useMemo, useState } from 'react';
import { AlertCircle, BookOpen, Play, Search } from 'lucide-react';
import type { ExamData, ProgressState } from '../types';
import { normalizeSearch, questionTitle, TYPE_NAMES } from '../lib/examHelpers';

interface Props {
  data: ExamData;
  progress: ProgressState;
  onStartRun: (runKey: string, fresh?: boolean) => void;
  onOpenSectionDrawer: (sectionKey: string) => void;
  onOpenNoteDoc: (idx: number) => void;
}

const TEACHER_UPDATED_IDS = ['SF15', 'SF26', 'SF30', 'AF43'];
const PITFALL_IDS = ['SF15', 'SF26', 'SF30', 'AF43', 'SC3', 'SC7', 'SC22', 'AC17', 'AC27', 'AC58', 'AF27', 'AF41', 'Z3', 'Z4', 'Z5', 'Z8', 'Z9'];

export function BankView({ data, progress, onStartRun, onOpenSectionDrawer, onOpenNoteDoc }: Props) {
  const [query, setQuery] = useState('');
  const allIds = useMemo(() => Object.keys(data.quiz), [data.quiz]);
  const origIds = useMemo(() => allIds.filter((id) => !id.startsWith('V')), [allIds]);
  const unseenCount = origIds.filter((id) => progress.hist[id] === undefined).length;

  const searchIndex = useMemo(
    () =>
      allIds.map((id) => {
        const q = data.quiz[id];
        return {
          id,
          title: questionTitle(q),
          normTitle: normalizeSearch(questionTitle(q)),
          normBody: normalizeSearch(`${q.q} ${(q.opts || []).join(' ')}`),
        };
      }),
    [allIds, data.quiz],
  );

  const hits = useMemo(() => {
    const w = normalizeSearch(query);
    if (!w) return [];
    const strictNum = /\d$/.test(w) && /[选填简综式]/.test(w);
    return searchIndex.filter((item) =>
      strictNum ? item.normTitle.endsWith(w) : item.normTitle.includes(w) || item.normBody.includes(w) || item.id.toLowerCase() === w,
    );
  }, [query, searchIndex]);

  return (
    <div className="mx-auto max-w-[1140px] space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-[22px] font-bold text-[var(--ws-ink)]">全量题库与模块训练</h1>
        <p className="mt-1 text-[13px] text-[var(--ws-ink-mute)]">
          完整收录 260 道原题（含 151 个填空位）与 30 道换业务自编变式。支持按题号/关键词秒搜、按题型专项、按 17 个知识模块精准刷题。
        </p>
      </div>

      {/* Search + Type Filter Bar */}
      <div className="ws-card rounded-2xl p-5 space-y-4">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 size-4 text-[var(--ws-ink-mute)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入题号或关键词搜索，如：软件简6、MCP、RAGAS、interrupt、Z9…"
            className="w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] py-2.5 pr-20 pl-10 text-[14px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
          />
          {query && (
            <span className="absolute right-3.5 text-[12px] text-[var(--ws-ink-mute)]">{hits.length} 题匹配</span>
          )}
        </div>

        {hits.length > 0 && (
          <div className="max-h-[260px] divide-y divide-[var(--ws-line-soft)] overflow-y-auto rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)]">
            {hits.slice(0, 35).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onStartRun(`one:${item.id}`, true)}
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[13px] hover:bg-violet-500/[0.06] cursor-pointer"
              >
                <span className="shrink-0 font-semibold text-violet-600 dark:text-violet-300">{item.title}</span>
                <span className="truncate text-[var(--ws-ink-soft)]">{data.quiz[item.id].q}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {TYPE_NAMES.map((name, t) => {
            const ids = allIds.filter((id) => data.quiz[id].t === t);
            const done = ids.filter((id) => progress.hist[id] !== undefined).length;
            const allDone = ids.length > 0 && done === ids.length;
            return (
              <button
                key={name}
                type="button"
                onClick={() => onStartRun(`t${t}`)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-[13px] font-medium transition-colors cursor-pointer ${
                  allDone
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300'
                    : 'border-[var(--ws-line)] bg-[var(--ws-raised)] text-[var(--ws-ink-soft)] hover:border-violet-400/60 hover:text-violet-700 dark:hover:text-violet-300'
                }`}
              >
                {name}专项
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                    allDone
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-[var(--ws-tint)] text-[var(--ws-ink-mute)]'
                  }`}
                >
                  {done}/{ids.length}
                  {allDone ? ' ✓' : ''}
                </span>
              </button>
            );
          })}
          {unseenCount > 0 && (
            <button
              type="button"
              onClick={() => onStartRun('new', true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-[13px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
            >
              <Play className="size-3.5 fill-current" /> 刷未核对原题 ({unseenCount})
            </button>
          )}
        </div>
      </div>

      {/* Teacher 12/28 Official Revision Spotlight */}
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-bold text-rose-700 dark:text-rose-300">
            <AlertCircle className="size-4 shrink-0" />
            老师 12/28 新调整填空重点（已同步修正答案 · 高概率考点）
          </div>
          <button
            type="button"
            onClick={() => onStartRun('teacher_updates', true)}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-rose-600 px-3 text-[12px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
          >
            <Play className="size-3 fill-current" /> 4 题一键速刷
          </button>
        </div>
        <p className="mt-1 text-[12.5px] text-[var(--ws-ink-soft)]">
          软件填 15（流程）、软件填 26（整合）、软件填 30（奖惩）、Agent 填 43（补全“和敏感信息泄露”，两空：越狱、数据污染）：
        </p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {TEACHER_UPDATED_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onStartRun(`one:${id}`, true)}
              className="rounded-lg border border-rose-500/30 bg-[var(--ws-raised)] px-2.5 py-1 text-[12px] font-semibold text-[var(--ws-ink)] hover:border-rose-500 cursor-pointer"
            >
              {questionTitle(data.quiz[id])}
            </button>
          ))}
        </div>
      </div>

      {/* High-Frequency Pitfall & Ambiguity Spotlight */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] p-4 sm:p-5">
        <div className="flex items-center gap-2 text-[14px] font-bold text-amber-800 dark:text-amber-200">
          <AlertCircle className="size-4 shrink-0" />
          原题勘误与高频易混题直达（考前必核对）
        </div>
        <p className="mt-1 text-[12.5px] text-amber-900/80 dark:text-amber-200/80">
          涵盖 git stage/add、老师新调 4 题、四大演进 vs 四大范式、三大支柱 vs 四类能力、综 4/6/8/9 代码与数值勘误等，点击直接查看原题与复习提示：
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {PITFALL_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onStartRun(`one:${id}`, true)}
              className="rounded-lg border border-amber-500/30 bg-[var(--ws-raised)] px-2.5 py-1 text-[12px] font-medium text-[var(--ws-ink)] hover:border-amber-500 cursor-pointer"
            >
              {questionTitle(data.quiz[id])}
            </button>
          ))}
        </div>
      </div>

      {/* 17 Modules Grid */}
      <div>
        <h2 className="mb-3 text-[17px] font-bold text-[var(--ws-ink)]">按 17 个知识模块练习</h2>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(data.modules).map(([modKey, mod]) => {
            const done = mod.list.filter((id) => progress.hist[id] !== undefined).length;
            const retry = mod.list.filter((id) => progress.hist[id] === 0).length;
            const pct = Math.round((done / Math.max(1, mod.list.length)) * 100);
            return (
              <div key={modKey} className="ws-card flex flex-col justify-between gap-3 rounded-2xl p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-violet-600/12 px-2 py-0.5 text-[12px] font-bold text-violet-700 dark:bg-violet-400/15 dark:text-violet-300">
                      {modKey}
                    </span>
                    <span className="text-[11.5px] text-[var(--ws-ink-mute)]">
                      {done} / {mod.list.length} 已核 · {retry} 待复练
                    </span>
                  </div>
                  <h3 className="mt-2 text-[14.5px] font-semibold text-[var(--ws-ink)]">{mod.name}</h3>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-tint)]">
                    <div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onStartRun(`m${modKey}`)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[12px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
                  >
                    <Play className="size-3 fill-current" /> 刷本组题
                  </button>
                  <button
                    type="button"
                    onClick={() => (modKey === 'Z' ? onOpenNoteDoc(3) : onOpenSectionDrawer(modKey))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-medium text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
                  >
                    <BookOpen className="size-3.5" /> 读讲义
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
