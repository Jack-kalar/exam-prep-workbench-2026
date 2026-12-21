import { CheckCircle2, Play, RotateCcw } from 'lucide-react';
import type { ExamData, ProgressState } from '../types';
import { questionTitle } from '../lib/examHelpers';

interface Props {
  data: ExamData;
  progress: ProgressState;
  onStartRetryAll: (fresh: boolean) => void;
  onReviewSingle: (qid: string) => void;
  onBackToPlan: () => void;
}

export function RetryView({ data, progress, onStartRetryAll, onReviewSingle, onBackToPlan }: Props) {
  const retryIds = Object.keys(progress.hist).filter((id) => progress.hist[id] === 0 && data.quiz[id]);
  const hasPrevRetry = Boolean(progress.runs.retry);

  return (
    <div className="mx-auto max-w-[980px] space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-[var(--ws-ink)]">待复练错题本 · {retryIds.length} 题</h1>
          <p className="mt-1 text-[13px] text-[var(--ws-ink-mute)]">
            最近一次核对答错、主观题有遗漏或标为「猜对」的题目会自动归集到这里；隔天独立做对后自动移出。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {retryIds.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => onStartRetryAll(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-5 text-[13px] font-semibold text-white shadow-sm hover:bg-violet-700 cursor-pointer"
              >
                <Play className="size-3.5 fill-current" /> 新开一轮清零复练 ({retryIds.length})
              </button>
              {hasPrevRetry && (
                <button
                  type="button"
                  onClick={() => onStartRetryAll(false)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-4 text-[13px] font-medium text-[var(--ws-ink-soft)] hover:border-violet-400 cursor-pointer"
                >
                  继续上次复练
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onBackToPlan}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-5 text-[13px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
            >
              回到十日日程
            </button>
          )}
        </div>
      </div>

      {retryIds.length === 0 ? (
        <div className="ws-card flex flex-col items-center justify-center rounded-2xl p-12 text-center">
          <CheckCircle2 className="size-10 text-emerald-500" />
          <h3 className="mt-3 text-[16px] font-bold text-[var(--ws-ink)]">当前待复练已清空！</h3>
          <p className="mt-1 text-[13px] text-[var(--ws-ink-mute)]">继续按十日计划推进新题，或进入模拟考场检验闭卷得分。</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {retryIds.map((id) => {
            const q = data.quiz[id];
            return (
              <section
                key={id}
                className="ws-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <span className="inline-block rounded-md bg-amber-500/15 px-2 py-0.5 text-[11.5px] font-semibold text-amber-700 dark:text-amber-300">
                    {questionTitle(q)}
                  </span>
                  <p className="mt-1.5 line-clamp-2 text-[14px] text-[var(--ws-ink)]">{q.q}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onReviewSingle(id)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3.5 text-[12.5px] font-medium text-[var(--ws-ink)] hover:border-violet-400 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
                >
                  <RotateCcw className="size-3.5" /> 单独重做
                </button>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
