import { Code2, FileCheck2, Play, Sparkles } from 'lucide-react';
import type { ExamData, ProgressState } from '../types';
import { isRunCompleted, runPoints } from '../lib/examHelpers';

interface Props {
  data: ExamData;
  progress: ProgressState;
  onStartRun: (runKey: string) => void;
  onOpenLab: (labId: string) => void;
}

export function MockExamView({ data, progress, onStartRun, onOpenLab }: Props) {
  const mockDays = data.days.filter((d) => d.exam);

  return (
    <div className="mx-auto max-w-[1040px] space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-[22px] font-bold text-[var(--ws-ink)]">全真模拟考场（3 套 × 100 分）</h1>
        <p className="mt-1 text-[13px] text-[var(--ws-ink-mute)]">
          严格按真实考试题型与分值配卷：20 选择 × 1 分 · 15 填空 × 2 分 · 6 简答 × 5 分 · 2 编程/综合大题 × 10 分，建议限时 120 分钟。
        </p>
      </div>

      <div className="grid gap-4">
        {mockDays.map((day, idx) => {
          const run = progress.runs[`d${day.index}`];
          const done = isRunCompleted(run);
          const score = run && done ? runPoints(run, data.quiz) : null;
          return (
            <section key={day.index} className="ws-card-elevated rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-violet-600/12 px-2.5 py-0.5 text-[12px] font-bold text-violet-700 dark:text-violet-300">
                      <FileCheck2 className="size-3.5" /> 模拟卷 {idx + 1} · {day.dateLabel}
                    </span>
                    <span className="rounded-md bg-[var(--ws-tint)] px-2 py-0.5 text-[11.5px] text-[var(--ws-ink-mute)]">
                      43 题 · 100 分 · 120 分钟
                    </span>
                    {score !== null && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
                          score >= 95
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        上次自测：{score} / 100 分
                      </span>
                    )}
                  </div>
                  <h2 className="text-[17px] font-bold text-[var(--ws-ink)]">{day.name}</h2>
                  <p className="text-[13px] text-[var(--ws-ink-mute)]">{day.goal}</p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {day.labs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenLab(day.labs[0])}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3.5 text-[12.5px] font-medium text-[var(--ws-ink-soft)] hover:border-violet-400 cursor-pointer"
                    >
                      <Code2 className="size-4 text-violet-500" /> 考前热身代码
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onStartRun(`d${day.index}`)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-5 text-[13.5px] font-semibold text-white shadow-sm hover:bg-violet-700 cursor-pointer"
                  >
                    <Play className="size-3.5 fill-current" />
                    {run ? (done ? '回看试卷' : '继续作答') : '开始限时模考'}
                  </button>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <div className="ws-card rounded-2xl p-5 text-[13px] leading-relaxed text-[var(--ws-ink-soft)]">
        <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-violet-700 dark:text-violet-300">
          <Sparkles className="size-4" /> 模拟冲刺规则（12 月 31 日 – 1 月 6 日）
        </div>
        <p>
          三套模拟卷的选择、填空、简答题之间互不重复；大题安排依次覆盖「双架构设计（综3+综5）→ 代码+上线方案（综4+综7）→ 双编程压轴（综4+综9）」。模考中遇到编程大题时，可直接点击题干上方的「右侧分栏打开编译器」写出并运行通过单测，再一键回填答卷。连续两套严格自测达到 95–100 分即可稳拿高分。
        </p>
      </div>
    </div>
  );
}
