import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Flame,
  Play,
  Sparkles,
  Target,
  Terminal,
  X,
} from 'lucide-react';
import type { DayPlan, ExamData, LabDefinition, ProgressState } from '../types';
import type { StorageEnvironmentInfo } from '../lib/localBackup';
import { daysUntil, isItemReady, isRunCompleted, runPoints, TYPE_NAMES } from '../lib/examHelpers';

interface Props {
  data: ExamData;
  labs: LabDefinition[];
  progress: ProgressState;
  storageEnv: StorageEnvironmentInfo;
  phase: 0 | 1;
  highlightDay: number | null;
  onChangePhase: (phase: 0 | 1) => void;
  onStartRun: (runKey: string, fresh?: boolean) => void;
  onOpenNoteDoc: (docIndex: number) => void;
  onOpenSectionDrawer: (sectionKey: string) => void;
  onOpenLab: (labId: string) => void;
  onGoRetry: () => void;
  onGoBank: () => void;
}

export function PlanView({
  data,
  labs,
  progress,
  storageEnv,
  phase,
  highlightDay,
  onChangePhase,
  onStartRun,
  onOpenNoteDoc,
  onOpenSectionDrawer,
  onOpenLab,
  onGoRetry,
  onGoBank,
}: Props) {
  const [hideStorageWarn, setHideStorageWarn] = useState(false);

  const origIds = Object.keys(data.quiz).filter((id) => !id.startsWith('V'));
  const varIds = Object.keys(data.quiz).filter((id) => id.startsWith('V'));
  const checkedOrig = origIds.filter((id) => progress.hist[id] !== undefined).length;
  const passedOrig = origIds.filter((id) => progress.hist[id] === 1).length;
  const checkedVars = varIds.filter((id) => progress.hist[id] !== undefined).length;
  const retryCount = Object.keys(progress.hist).filter((id) => progress.hist[id] === 0 && data.quiz[id]).length;
  const labsPassed = labs.filter((l) => progress.labsPassed[l.id]).length;
  const pct = Number(((checkedOrig / origIds.length) * 100).toFixed(1));

  const lastKey = progress.last;
  const lastRun = lastKey ? progress.runs[lastKey] : undefined;
  const lastAnswered = lastRun ? lastRun.list.filter((id) => isItemReady(data.quiz[id], lastRun)).length : 0;
  const lastGraded = lastRun ? Object.keys(lastRun.g).length : 0;
  const hasUnfinishedLast = Boolean(lastRun && lastKey !== 'start' && !isRunCompleted(lastRun));

  const stage1Days = data.days.filter((d) => d.phase === 0);
  const nextIncompleteUnit =
    stage1Days.find((d) => d.list.some((id) => progress.hist[id] === undefined)) || stage1Days[0];
  const unseenOrigCount = origIds.length - checkedOrig;

  const primaryAction = hasUnfinishedLast
    ? {
        key: lastKey,
        label: '继续上次练习',
        desc: `${lastRun!.name} · 已核对 ${lastGraded} / ${lastRun!.list.length} 题${
          lastAnswered > lastGraded ? `（另有 ${lastAnswered - lastGraded} 题已录入答案）` : ''
        }`,
      }
    : unseenOrigCount > 0 && nextIncompleteUnit
      ? {
          key: `d${nextIncompleteUnit.index}`,
          label: checkedOrig > 0 ? `继续第 ${nextIncompleteUnit.index + 1} 单元` : '开始第 1 单元学习',
          desc: `还有 ${unseenOrigCount} 道原题未核对 · 固定按你的真实进度推进，绝不随日期自动跳转。`,
        }
      : retryCount > 0
        ? {
            key: 'retry',
            label: `清零待复练错题 (${retryCount})`,
            desc: '全部 260 道原题已核对过一轮，集中攻克待复练错题即可冲刺高分。',
          }
        : {
            key: 'd11',
            label: '开始全真模拟卷',
            desc: '全部原题与错题已通关，直接做 100 分全真模拟卷检验闭卷水平。',
          };

  const visibleDays = data.days.filter((d) => d.phase === phase);
  const labsById = new Map(labs.map((l) => [l.id, l]));
  const toExam = daysUntil(data.meta.examDate);

  const typeSummaries = TYPE_NAMES.map((name, t) => {
    const ids = Object.keys(data.quiz).filter((id) => data.quiz[id].t === t);
    const done = ids.filter((id) => progress.hist[id] !== undefined).length;
    const passed = ids.filter((id) => progress.hist[id] === 1).length;
    return { t, name, total: ids.length, done, passed };
  });

  const renderDayCard = (day: DayPlan) => {
    const run = progress.runs[`d${day.index}`];
    const vRun = progress.runs[`v${day.index}`];
    const done = run ? Object.keys(run.g).length : 0;
    const answered = run ? run.list.filter((id) => isItemReady(data.quiz[id], run)).length : 0;
    const histDone = day.list.filter((id) => progress.hist[id] !== undefined).length;
    const completed = isRunCompleted(run) || (!day.exam && day.list.length > 0 && histDone === day.list.length);
    const isHighlighted = highlightDay === day.index;
    const effectiveDone = day.exam ? done : Math.max(done, histDone);
    const pctDay = Math.round((Math.max(effectiveDone, answered) / Math.max(1, day.list.length)) * 100);

    const statusText =
      isRunCompleted(run) && day.exam
        ? `严格自测 ${runPoints(run!, data.quiz)} / 100 分`
        : run?.exam && !run.sub
          ? `${answered} / ${run.list.length} 已录入`
          : !day.exam && histDone > done
            ? `累计已核对 ${histDone} / ${day.list.length}${done > 0 ? `（本组 ${done}）` : ''}`
            : answered > done
              ? `${done} / ${day.list.length} 已核对 · ${answered} 题已作答`
              : `${done} / ${day.list.length} 已核对`;

    return (
      <section
        key={day.index}
        id={`day-${day.index}`}
        className={`group rounded-2xl border p-4 sm:p-5 transition-all ${
          isHighlighted
            ? 'border-violet-500/45 bg-violet-500/[0.045] shadow-[0_0_0_1px_rgba(124,58,237,0.12)] dark:bg-violet-500/[0.07]'
            : 'border-[var(--ws-line)] bg-[var(--ws-surface)] hover:border-violet-400/35'
        }`}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Unit Index + Subtle Reference Date */}
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <div className="w-[78px] shrink-0 border-r border-[var(--ws-line)] pr-3 text-left">
              <div className="text-[15.5px] font-bold tracking-tight text-[var(--ws-ink)]">
                {day.phase === 0 ? `第 ${day.index + 1} 单元` : day.exam ? '全真模拟' : `复习 ${day.index - 9}`}
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-[var(--ws-ink-mute)]">
                参考 {day.dateLabel.replace(/\s+/g, '')}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15.5px] font-semibold text-[var(--ws-ink)]">{day.name}</h3>
                {completed && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-3" /> 已通关
                  </span>
                )}
                {day.exam && (
                  <span className="rounded-full bg-violet-600/12 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                    100 分全真模拟
                  </span>
                )}
              </div>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--ws-ink-mute)]">{day.goal}</p>

              {/* Lecture Module Pills + Lab Chips + Progress */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {day.modules
                  .filter((m) => m !== 'V')
                  .map((mod) => (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => onOpenSectionDrawer(mod)}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--ws-tint)] px-2 py-1 text-[11.5px] font-medium text-[var(--ws-ink-soft)] transition-colors hover:bg-violet-600/12 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
                    >
                      <BookOpen className="size-3" />
                      {mod.replace('Z', '综')} 讲义
                    </button>
                  ))}

                {day.labs.map((labId) => {
                  const lab = labsById.get(labId);
                  if (!lab) return null;
                  const passed = progress.labsPassed[labId];
                  return (
                    <button
                      key={labId}
                      type="button"
                      onClick={() => onOpenLab(labId)}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-all cursor-pointer ${
                        passed
                          ? 'bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                          : 'bg-violet-600/12 text-violet-700 hover:bg-violet-600/20 dark:bg-violet-400/15 dark:text-violet-200'
                      }`}
                    >
                      {lab.kind === 'git' ? <Terminal className="size-3" /> : <Code2 className="size-3" />}
                      {lab.shortTitle}
                      {passed ? ' ✓' : ' · 实操'}
                    </button>
                  );
                })}

                <span className="ml-1 text-[12px] text-[var(--ws-ink-mute)]">
                  {statusText}
                  {day.v.length > 0 && ` · 变式 ${vRun ? Object.keys(vRun.g).length : 0}/${day.v.length}`}
                </span>
              </div>

              {(effectiveDone > 0 || answered > 0) && (
                <div className="mt-2.5 h-1.5 w-full max-w-[260px] overflow-hidden rounded-full bg-[var(--ws-tint)]">
                  <div
                    className={`h-full rounded-full transition-all ${completed ? 'bg-emerald-500' : 'bg-violet-500'}`}
                    style={{ width: `${pctDay}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Right: Action Buttons */}
          <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">
            <button
              type="button"
              onClick={() => onStartRun(`d${day.index}`)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-violet-700 active:scale-[0.98] cursor-pointer"
            >
              <Play className="size-3.5 fill-current" />
              {run ? (completed ? '回看' : '继续') : '开始'}
              {day.exam ? '模拟卷' : '练习'}
            </button>
            {day.v.length > 0 && (
              <button
                type="button"
                onClick={() => onStartRun(`v${day.index}`)}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3 text-[12.5px] font-medium text-[var(--ws-ink-soft)] transition-colors hover:border-violet-400/60 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
              >
                {vRun ? (isRunCompleted(vRun) ? '回看' : '继续') : ''}变式 {day.v.length} 题
              </button>
            )}
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="mx-auto max-w-[1140px] space-y-6 p-4 sm:p-6">
      {/* Warning banner when opened in Private/Incognito mode or WeChat/QQ in-app WebView */}
      {!hideStorageWarn && (!storageEnv.localStorageOk || storageEnv.isInAppBrowser) && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/12 px-4 py-3 text-[12.5px] leading-relaxed text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              {!storageEnv.localStorageOk ? (
                <>
                  <strong>检测到当前为无痕/隐私浏览模式：</strong>浏览器禁止写入本地存储，关闭页面后做题记录将无法保存。请改用普通浏览器标签页打开。
                </>
              ) : (
                <>
                  <strong>检测到正在「{storageEnv.inAppName}」中打开：</strong>内置浏览器退出后容易自动清理缓存导致做题记录丢失。请点右上角 <strong>「⋯ → 在默认浏览器中打开」</strong>（如 Safari / Chrome / 手机自带浏览器）并收藏到桌面，记录即可长期保存。
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setHideStorageWarn(true)}
            aria-label="关闭提示"
            className="grid size-6 shrink-0 place-items-center rounded-md text-amber-700 hover:bg-amber-500/15 dark:text-amber-300 cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* OpenMAIC-style Hero Grid */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-[12.5px]">
        <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
          <Flame className="size-4 shrink-0" />
          <span>
            <strong>老师 12/28 新调 4 道重点填空已更新答案</strong>（软件填 15 流程 / 填 26 整合 / 填 30 奖惩 / Agent 填 43 越狱、数据污染）
          </span>
        </div>
        <button
          type="button"
          onClick={() => onStartRun('teacher_updates', true)}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-rose-600 px-3 text-[12px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
        >
          <Play className="size-3 fill-current" /> 立即速刷 4 题
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(310px,1fr)]">
        {/* Main Hero Card */}
        <section className="ws-hero-card relative overflow-hidden rounded-2xl border border-violet-500/25 p-6 sm:p-7 text-white shadow-xl">
          <div className="pointer-events-none absolute -top-20 -right-16 size-64 rounded-full bg-violet-500/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 size-56 rounded-full bg-cyan-400/15 blur-3xl" />

          <div className="relative z-10 flex h-full flex-col justify-between gap-5">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11.5px] font-medium text-violet-100 backdrop-blur-sm">
                <Sparkles className="size-3.5 text-violet-300" />
                <span>260 道原题 + 30 变式 + 9 编程实验 · 固定进度永不随日期跳转</span>
              </div>
              <h1 className="mt-3.5 text-[24px] sm:text-[28px] font-bold tracking-tight leading-snug">
                项目实训 · 备考与代码实战工作台
              </h1>
              <p className="mt-2 max-w-[60ch] text-[13.5px] leading-relaxed text-slate-200/85">
                {primaryAction.desc}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onStartRun(primaryAction.key)}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-5 text-[13.5px] font-bold text-violet-950 shadow-md transition-all hover:bg-violet-50 active:scale-[0.98] cursor-pointer"
              >
                <span>{primaryAction.label}</span>
                <ArrowRight className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenLab('lab-react-loop')}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-[13px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/20 cursor-pointer"
              >
                <Code2 className="size-4 text-violet-300" />
                <span>Python 编程实验室</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenNoteDoc(0)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/20 bg-transparent px-3.5 text-[13px] font-medium text-slate-200 transition-colors hover:bg-white/10 cursor-pointer"
              >
                <BookOpen className="size-4" />
                <span>冲刺路线</span>
              </button>
            </div>
          </div>
        </section>

        {/* Progress Overview Card */}
        <aside className="ws-card-elevated flex flex-col justify-between gap-4 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="size-4 text-violet-600 dark:text-violet-400" />
              <h2 className="text-[14.5px] font-semibold text-[var(--ws-ink)]">通关进度总览</h2>
            </div>
            <button
              type="button"
              onClick={onGoBank}
              className="text-[12px] font-medium text-violet-600 hover:underline dark:text-violet-400 cursor-pointer"
            >
              全部题库 →
            </button>
          </div>

          <div className="flex items-center gap-5">
            <div className="relative grid size-[86px] shrink-0 place-items-center">
              <svg viewBox="0 0 100 100" className="size-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="url(#maicRing)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  pathLength={origIds.length}
                  strokeDasharray={`${checkedOrig} ${origIds.length}`}
                />
                <defs>
                  <linearGradient id="maicRing" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#7c3aed" />
                    <stop offset="100%" stopColor="#10b981" />
                  </linearGradient>
                </defs>
              </svg>
              <span className="text-[17px] font-bold tracking-tight text-[var(--ws-ink)]">{pct}%</span>
            </div>

            <div>
              <div className="text-[28px] font-bold tracking-tight text-[var(--ws-ink)] leading-none">
                {checkedOrig}
                <span className="ml-1 text-[14px] font-normal text-[var(--ws-ink-mute)]">/ 260</span>
              </div>
              <div className="mt-1.5 text-[12px] text-[var(--ws-ink-mute)]">
                累计已核对原题（跨所有练习永久累计）
              </div>
              <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-violet-600/10 px-2 py-0.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                <Flame className="size-3" />
                距 1/7 正式考试还有 {Math.max(0, toExam)} 天
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 border-t border-[var(--ws-line-soft)] pt-3 text-center">
            <button type="button" onClick={onGoBank} className="rounded-lg p-1 hover:bg-[var(--ws-tint)] cursor-pointer">
              <div className="text-[17px] font-bold text-emerald-600 dark:text-emerald-400">{passedOrig}</div>
              <div className="text-[11px] text-[var(--ws-ink-mute)]">通过原题</div>
            </button>
            <button type="button" onClick={onGoBank} className="rounded-lg p-1 hover:bg-[var(--ws-tint)] cursor-pointer">
              <div className="text-[17px] font-bold text-[var(--ws-ink)]">
                {checkedVars}<span className="text-[11px] font-normal text-[var(--ws-ink-mute)]">/30</span>
              </div>
              <div className="text-[11px] text-[var(--ws-ink-mute)]">变式题</div>
            </button>
            <button type="button" onClick={() => onOpenLab(labs[0]?.id || 'lab-git-school')} className="rounded-lg p-1 hover:bg-[var(--ws-tint)] cursor-pointer">
              <div className="text-[17px] font-bold text-violet-600 dark:text-violet-400">
                {labsPassed}<span className="text-[11px] font-normal text-[var(--ws-ink-mute)]">/{labs.length}</span>
              </div>
              <div className="text-[11px] text-[var(--ws-ink-mute)]">实验通关</div>
            </button>
            <button type="button" onClick={onGoRetry} className="rounded-lg p-1 hover:bg-[var(--ws-tint)] cursor-pointer">
              <div className={`text-[17px] font-bold ${retryCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-[var(--ws-ink)]'}`}>
                {retryCount}
              </div>
              <div className="text-[11px] text-[var(--ws-ink-mute)]">待复练</div>
            </button>
          </div>
        </aside>
      </div>

      {/* Pinned Permanent Question-Type Progress Bar (Never jumps with calendar date) */}
      <section className="ws-card rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15.5px] font-bold text-[var(--ws-ink)]">按题型刷题进度（永久固定）</h2>
            <p className="text-[12px] text-[var(--ws-ink-mute)]">
              所有已做过的选择、填空、简答、综合题均全局累计，点击任意题型即可继续或回看：
            </p>
          </div>
          {unseenOrigCount > 0 && (
            <button
              type="button"
              onClick={() => onStartRun('new', true)}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[12px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
            >
              <Play className="size-3 fill-current" /> 只刷剩余未做原题 ({unseenOrigCount})
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {typeSummaries.map((item) => {
            const pctType = Math.round((item.done / Math.max(1, item.total)) * 100);
            const allDone = item.total > 0 && item.done === item.total;
            return (
              <button
                key={item.t}
                type="button"
                onClick={() => onStartRun(`t${item.t}`)}
                className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  allDone
                    ? 'border-emerald-500/40 bg-emerald-500/[0.08] hover:border-emerald-500/60'
                    : 'border-[var(--ws-line)] bg-[var(--ws-raised)] hover:border-violet-400/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[13px] font-bold text-[var(--ws-ink)]">{item.name}题</span>
                  {allDone ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="size-2.5" /> 刷完
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-violet-600 dark:text-violet-300">{pctType}%</span>
                  )}
                </div>
                <div className="mt-2 flex items-baseline justify-between text-[12px] text-[var(--ws-ink-mute)]">
                  <span className="font-semibold text-[var(--ws-ink)] tabular-nums">
                    {item.done} / {item.total}
                  </span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400">通过 {item.passed}</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-tint)]">
                  <div
                    className={`h-full rounded-full transition-all ${allDone ? 'bg-emerald-500' : 'bg-violet-500'}`}
                    style={{ width: `${pctType}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Phase Switcher & Unit Plan Header (User-Controlled, Never Auto-Switches by Date) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[18px] font-bold text-[var(--ws-ink)]">按单元顺序系统推进</h2>
          <p className="text-[12.5px] text-[var(--ws-ink-mute)]">
            {phase === 0
              ? '第一轮 · 10 单元完整覆盖全部 260 原题 + 30 变式 + 9 个编程与终端实验（固定停留，不会因日期自动切走）'
              : '第二轮 · 分科强化、错题清零、编程闭卷盲写与 3 套 100 分全真模拟卷'}
          </p>
        </div>

        <div className="inline-flex shrink-0 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-tint)] p-1">
          <button
            type="button"
            onClick={() => onChangePhase(0)}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-all cursor-pointer ${
              phase === 0
                ? 'bg-[var(--ws-raised)] text-violet-700 shadow-sm dark:text-violet-300'
                : 'text-[var(--ws-ink-mute)] hover:text-[var(--ws-ink)]'
            }`}
          >
            第一轮 · 10 单元全量学习
          </button>
          <button
            type="button"
            onClick={() => onChangePhase(1)}
            className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[12.5px] font-semibold transition-all cursor-pointer ${
              phase === 1
                ? 'bg-[var(--ws-raised)] text-violet-700 shadow-sm dark:text-violet-300'
                : 'text-[var(--ws-ink-mute)] hover:text-[var(--ws-ink)]'
            }`}
          >
            第二轮 · 专题复习与模拟卷
          </button>
        </div>
      </div>

      {/* Day Cards */}
      <div className="space-y-3">{visibleDays.map(renderDayCard)}</div>

      {phase === 1 && (
        <div className="ws-card rounded-2xl border-l-4 border-l-emerald-500 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[15.5px] font-bold text-[var(--ws-ink)]">2027 年 1 月 7 日 · 正式考试日</h3>
              <p className="mt-1 text-[13px] text-[var(--ws-ink-mute)]">
                上午 45 分钟轻松热身：15 分钟速览高频易混词，15 分钟默画生产六模块 / 小伴六层图与 RAG 流程图，15 分钟在空白模板下默写综 4 与综 9 核心控制流。下午从容出征，冲击 100 分！
              </p>
            </div>
            <button
              type="button"
              onClick={() => onStartRun('start')}
              className="rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--ws-ink-soft)] hover:border-violet-400/50 cursor-pointer"
            >
              回看摸底 10 题
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
