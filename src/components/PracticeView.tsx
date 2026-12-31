import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  Pause,
  Play,
  Printer,
  RotateCcw,
  Sparkles,
  Terminal,
  XCircle,
  Zap,
} from 'lucide-react';
import type { ExamData, LabDefinition, PracticeRun } from '../types';
import {
  isChoiceCorrect,
  isItemReady,
  isRunCompleted,
  questionTitle,
  REFS_BY_ID,
  runPoints,
  TYPE_NAMES,
  TYPE_SCORES,
} from '../lib/examHelpers';

interface Props {
  data: ExamData;
  labs: LabDefinition[];
  run: PracticeRun;
  hist: Record<string, 0 | 1>;
  splitOpen: boolean;
  onBack: () => void;
  onRestart: () => void;
  onSetPosition: (pos: number) => void;
  onSetAnswerValue: (qid: string, slot: number, val: string | number) => void;
  onSelectAndRevealChoice: (qid: string, origIdx: number) => void;
  onReveal: (qid: string, skip?: boolean, autoGradeBlank?: boolean) => void;
  onBatchCheckAnswered: () => { checked: number; passed: number; failed: number; subjectiveOpened: number };
  onSelfGrade: (qid: string, grade: 0 | 1) => void;
  onToggleGuessed: (qid: string) => void;
  onSubmitExam: () => void;
  onOpenSectionDrawer: (sectionKey: string) => void;
  onOpenAiTutor: () => void;
  onOpenSplitLab: (labId: string) => void;
  onStartAnotherRun: (key: string) => void;
  onGoRetry: () => void;
}

const INSTANT_CHECK_KEY = 'exam-workbench-instant-check-v1';

export function PracticeView({
  data,
  labs,
  run,
  hist,
  splitOpen,
  onBack,
  onRestart,
  onSetPosition,
  onSetAnswerValue,
  onSelectAndRevealChoice,
  onReveal,
  onBatchCheckAnswered,
  onSelfGrade,
  onToggleGuessed,
  onSubmitExam,
  onOpenSectionDrawer,
  onOpenAiTutor,
  onOpenSplitLab,
  onStartAnotherRun,
  onGoRetry,
}: Props) {
  const [jumpInput, setJumpInput] = useState('');
  const [pageStart, setPageStart] = useState(() => Math.floor(run.pos / 30) * 30);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerPaused, setTimerPaused] = useState(false);
  const [instantCheck, setInstantCheck] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(INSTANT_CHECK_KEY);
      return saved === '1';
    } catch {
      return false;
    }
  });
  const [batchBanner, setBatchBanner] = useState<string | null>(null);
  const blankRefs = useRef<(HTMLInputElement | null)[]>([]);

  const toggleInstantCheck = () => {
    setInstantCheck((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(INSTANT_CHECK_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const isDiagnostic = run.key === 'start';
  const locked = run.exam && !run.sub;
  const qid = run.list[run.pos];
  const q = data.quiz[qid];
  const seen = run.exam ? run.sub : Boolean(run.open[qid]);
  const vals = run.vals[qid] || [];
  const grade = run.g[qid];
  const rightIdx = q?.t === 0 ? 'ABCD'.indexOf(q.ans) : -1;
  const completed = isRunCompleted(run);

  const relatedLabId = data.questionLabs[qid];
  const relatedLab = relatedLabId ? labs.find((l) => l.id === relatedLabId) : null;

  useEffect(() => {
    setPageStart(Math.floor(run.pos / 30) * 30);
    blankRefs.current = [];
  }, [run.pos, run.key]);

  useEffect(() => {
    setBatchBanner(null);
  }, [run.key]);

  // Reset active exam timer when switching to a different exam run
  useEffect(() => {
    setElapsedSec(0);
    setTimerPaused(false);
  }, [run.key, run.startedAt]);

  // Active incremental timer with Pause/Resume so breaks never wipe out remaining time!
  useEffect(() => {
    if (!locked || timerPaused) return;
    const iv = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(iv);
  }, [locked, timerPaused]);

  // Smooth keyboard shortcuts for rapid drilling (ignored when typing inside inputs/textareas/CodeMirror)
  useEffect(() => {
    if (!q) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('.cm-editor'))
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'ArrowLeft' && run.pos > 0) {
        e.preventDefault();
        onSetPosition(run.pos - 1);
        return;
      }
      if (e.key === 'ArrowRight' && run.pos < run.list.length - 1) {
        e.preventDefault();
        onSetPosition(run.pos + 1);
        return;
      }
      if (q.t === 0 && !seen) {
        const idxMap: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
        const disp = idxMap[e.key.toLowerCase()];
        if (disp !== undefined) {
          e.preventDefault();
          const order = run.order[qid] || [0, 1, 2, 3];
          if (!run.exam && instantCheck) {
            onSelectAndRevealChoice(qid, order[disp]);
          } else {
            onSetAnswerValue(qid, 0, order[disp]);
          }
          return;
        }
      }
      if (e.key === 'Enter' && !run.exam) {
        e.preventDefault();
        if (!seen) {
          if (q.t === 0 && !isItemReady(q, run)) return;
          onReveal(qid, false, instantCheck);
        } else if (run.pos < run.list.length - 1) {
          onSetPosition(run.pos + 1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, qid, run, seen, instantCheck, onReveal, onSelectAndRevealChoice, onSetAnswerValue, onSetPosition]);

  if (!q) return null;

  const totalSec = isDiagnostic ? 15 * 60 : 120 * 60;
  const remainSec = Math.max(0, totalSec - elapsedSec);
  const fmtTime = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const statusFor = (id: string) => {
    if (run.guessed[id]) return 'review';
    if (run.g[id] === 1) return 'yes';
    if (run.g[id] === 0) return 'no';
    if (locked) return isItemReady(data.quiz[id], run) ? 'yes' : '';
    if (isItemReady(data.quiz[id], run) || Boolean(run.open[id])) return 'review';
    if (hist[id] === 1) return 'hist-yes';
    if (hist[id] === 0) return 'hist-no';
    return '';
  };

  const missingPred = (id: string) => (locked ? !isItemReady(data.quiz[id], run) : run.g[id] === undefined);

  const jumpFirstGap = () => {
    const idx = run.list.findIndex(missingPred);
    if (idx !== -1) onSetPosition(idx);
    else if (locked) onSetPosition(0);
  };

  const doneCount = locked
    ? run.list.filter((id) => isItemReady(data.quiz[id], run)).length
    : Object.keys(run.g).length;
  const pendingAnsweredCount = !run.exam
    ? run.list.filter((id) => {
        if (run.g[id] !== undefined) return false;
        const item = data.quiz[id];
        if (!item) return false;
        const v = run.vals[id] || [];
        const hasAny =
          item.t === 0
            ? v[0] !== undefined && v[0] !== null && v[0] !== ''
            : v.some((x) => String(x ?? '').trim().length > 0);
        if (!hasAny) return false;
        if (item.t >= 2 && run.open[id]) return false;
        return true;
      }).length
    : 0;
  const passCount = Object.values(run.g).filter((v) => v === 1).length;

  const handleBatchCheck = () => {
    const res = onBatchCheckAnswered();
    if (res.checked === 0) {
      setBatchBanner('本页暂时没有尚未核对的已作答题目（先选/填几道题后再点一键核对即可）。');
      return;
    }
    const parts: string[] = [];
    if (res.passed > 0) parts.push(`通过 ${res.passed} 题`);
    if (res.failed > 0) parts.push(`待复练 ${res.failed} 题`);
    if (res.subjectiveOpened > 0) parts.push(`已展开 ${res.subjectiveOpened} 道主观题参考答案`);
    setBatchBanner(`⚡ 已一键核对本组 ${res.checked} 道已做题：${parts.join('，')}。`);
  };
  const showScore = run.exam && !isDiagnostic;
  const pts = runPoints(run, data.quiz);
  const hint = data.hints[qid];
  const refDoc = REFS_BY_ID[qid];
  const refs = q.src || [q.m === 'Z' ? qid : q.m];
  const choiceGood = q.t === 0 && isChoiceCorrect(q, run);

  const handleSubmitConfirm = () => {
    const emptyChoice = run.list.filter((id) => data.quiz[id].t === 0 && !isItemReady(data.quiz[id], run)).length;
    const emptyOther = run.list.filter((id) => data.quiz[id].t !== 0 && !isItemReady(data.quiz[id], run)).length;
    if (
      window.confirm(
        `还有 ${emptyChoice} 道选择题未作答（未选计错），另有 ${emptyOther} 道主观/填空题未完全录入（交卷后可按纸上答案自评）。确认交卷并显示参考答案？`,
      )
    ) {
      onSubmitExam();
    }
  };

  const handleRestartConfirm = () => {
    if (window.confirm('本组的草稿和核对记录将重置，其他练习记录和待复练标记保留。继续吗？')) {
      onRestart();
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] p-4 sm:p-6">
      {/* Header Row */}
      <div className="no-print mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-1.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--ws-ink-mute)] hover:text-violet-600 dark:hover:text-violet-300 cursor-pointer"
          >
            <ArrowLeft className="size-3.5" /> 返回上级
          </button>
          <h1 className="text-[20px] sm:text-[22px] font-bold tracking-tight text-[var(--ws-ink)]">{run.name}</h1>
          <p className="mt-0.5 text-[12.5px] text-[var(--ws-ink-mute)]">
            {locked
              ? '交卷前隐藏全部答案。选择题可按 1–4 快捷选择，编程题可在右侧编译器实测后一键回填。'
              : run.exam
                ? '选择题已自动严格判分，其余题请对照参考要点逐题自评。'
                : '先连续做题，做完随时点上方「⚡ 一键核对全部已做」批量判分；也可开启「点选即判」或点「AI 讲题」。'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!run.exam && (
            <>
              <button
                type="button"
                onClick={handleBatchCheck}
                title="一次性核对本组中所有已填写/已选选项的题目，无需逐题点核对"
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[12px] font-semibold transition-colors cursor-pointer ${
                  pendingAnsweredCount > 0
                    ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                    : 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                }`}
              >
                <Zap className="size-3.5" />
                一键核对已做{pendingAnsweredCount > 0 ? ` (${pendingAnsweredCount})` : ''}
              </button>
              <button
                type="button"
                onClick={toggleInstantCheck}
                title="开启后：选择题点一下选项直接出结果与答案；关闭则可先做多题再点一键核对"
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                  instantCheck
                    ? 'border-violet-500/45 bg-violet-600/12 text-violet-700 dark:text-violet-300'
                    : 'border-[var(--ws-line)] bg-[var(--ws-surface)] text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)]'
                }`}
              >
                点选即判：{instantCheck ? '开' : '关'}
              </button>
            </>
          )}
          {locked && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-600/10 px-3 py-1.5 text-[13px] font-semibold text-violet-700 dark:text-violet-300">
              <Clock className="size-4" />
              <span>{timerPaused ? '已暂停' : '剩余'} {fmtTime(remainSec)}</span>
              <button
                type="button"
                onClick={() => setTimerPaused((p) => !p)}
                title={timerPaused ? '继续计时' : '暂停计时'}
                className="ml-1 grid size-6 place-items-center rounded-md bg-violet-600/15 hover:bg-violet-600/25 cursor-pointer"
              >
                {timerPaused ? <Play className="size-3 fill-current" /> : <Pause className="size-3" />}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ws-line)] bg-[var(--ws-surface)] px-3 text-[12px] font-medium text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] cursor-pointer"
          >
            <Printer className="size-3.5" /> 打印整组
          </button>
          <button
            type="button"
            onClick={handleRestartConfirm}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ws-line)] bg-[var(--ws-surface)] px-3 text-[12px] font-medium text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] cursor-pointer"
          >
            <RotateCcw className="size-3.5" /> 重来
          </button>
        </div>
      </div>

      {batchBanner && (
        <div className="no-print mb-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-4 py-2.5 text-[13px] font-medium text-emerald-800 dark:text-emerald-200">
          <span>{batchBanner}</span>
          <button
            type="button"
            onClick={() => setBatchBanner(null)}
            className="shrink-0 text-[12px] underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            知道了
          </button>
        </div>
      )}

      {/* Main Split: Question Area + Right Sticky Palette */}
      <div
        className={`no-print grid items-start gap-5 ${
          splitOpen || run.list.length === 1 ? 'grid-cols-1' : 'xl:grid-cols-[minmax(0,1fr)_286px]'
        }`}
      >
        <div className="min-w-0 space-y-4">
          {completed && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[16px] font-bold text-emerald-800 dark:text-emerald-200">
                    {showScore ? `严格自测总分：${pts} / 100 分` : `已完成全部 ${run.list.length} 题核对！`}
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-emerald-700/90 dark:text-emerald-300/90">
                    {isDiagnostic
                      ? '摸底用于定位薄弱题型。现在即可进入 Day 1（12/21）开始十日系统通关！'
                      : `答对 ${passCount} / ${run.list.length} 题，错漏与猜对题已自动归入「待复练」。`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {isDiagnostic && (
                    <button
                      type="button"
                      onClick={() => onStartAnotherRun('d0')}
                      className="rounded-xl bg-violet-600 px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
                    >
                      进入 Day 1 原题 →
                    </button>
                  )}
                  {/^d\d+$/.test(run.key) && data.days[Number(run.key.slice(1))]?.v.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onStartAnotherRun(`v${run.key.slice(1)}`)}
                      className="rounded-xl bg-violet-600 px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
                    >
                      做本日变式题 →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onBack}
                    className="rounded-xl border border-emerald-600/30 bg-[var(--ws-raised)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ws-ink)] cursor-pointer"
                  >
                    返回首页
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Question Card */}
          <section className="ws-card-elevated rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className="rounded-lg bg-violet-600/12 px-2.5 py-0.5 font-bold text-violet-700 dark:bg-violet-400/15 dark:text-violet-300">
                  {run.pos + 1} / {run.list.length}
                </span>
                <span className="font-semibold text-[var(--ws-ink-soft)]">
                  {locked ? `${TYPE_NAMES[q.t]}题` : questionTitle(q)}
                </span>
                {q.t === 1 && (
                  <span className="rounded-md bg-[var(--ws-tint)] px-2 py-0.5 text-[11.5px] text-[var(--ws-ink-mute)]">
                    共 {q.nb} 空
                  </span>
                )}
                {showScore && (
                  <span className="rounded-md bg-violet-500/10 px-2 py-0.5 text-[11.5px] font-semibold text-violet-600 dark:text-violet-300">
                    {TYPE_SCORES[q.t]} 分
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {grade !== undefined ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                      run.guessed[qid]
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : grade === 1
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {run.guessed[qid] ? '猜对 · 待复练' : grade === 1 ? '通过' : '待复练'}
                  </span>
                ) : !locked && hist[qid] !== undefined ? (
                  <span
                    title="你在其他练习中已经核对过这道题"
                    className={`inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-[11px] font-semibold ${
                      hist[qid] === 1
                        ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {hist[qid] === 1 ? '历史已通过' : '历史待复练'}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={onOpenAiTutor}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-violet-500/35 bg-violet-600/10 px-2.5 text-[12px] font-semibold text-violet-700 transition-colors hover:bg-violet-600/20 dark:text-violet-300 cursor-pointer"
                >
                  <Bot className="size-3.5" /> AI 讲题
                </button>
              </div>
            </div>

            {relatedLab && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/30 bg-violet-600/[0.07] px-3.5 py-2.5 dark:bg-violet-400/[0.09]">
                <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-violet-900 dark:text-violet-200">
                  {relatedLab.kind === 'git' ? (
                    <Terminal className="size-4 shrink-0 text-violet-600 dark:text-violet-300" />
                  ) : (
                    <Code2 className="size-4 shrink-0 text-violet-600 dark:text-violet-300" />
                  )}
                  <span className="truncate">
                    本题配有专属<strong>{relatedLab.kind === 'git' ? 'Git 交互终端沙箱' : 'Python 编译器与自动单测'}</strong>：{relatedLab.shortTitle}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSplitLab(relatedLab.id)}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-violet-600 px-3 py-1.5 text-[12px] font-semibold text-white shadow-xs hover:bg-violet-700 cursor-pointer"
                >
                  <Sparkles className="size-3.5 shrink-0" />
                  {splitOpen ? '切换右侧编译器' : '右侧分栏打开编译器'}
                </button>
              </div>
            )}

            {q.t === 4 && q.question ? (
              <div
                className="rich-ans mt-4 text-[16px] leading-relaxed font-medium text-[var(--ws-ink)]"
                dangerouslySetInnerHTML={{ __html: q.question }}
              />
            ) : (
              <div className="mt-4 whitespace-pre-wrap text-[16.5px] leading-[1.85] font-medium text-[var(--ws-ink)]">
                {q.q}
              </div>
            )}

            <div className="mt-5">
              {q.t === 0 && q.opts && (
                <div className="space-y-2.5">
                  {(run.order[qid] || [0, 1, 2, 3]).map((origIdx, dispIdx) => {
                    const selected = vals[0] === origIdx;
                    const isRight = seen && origIdx === rightIdx;
                    const isWrong = seen && selected && origIdx !== rightIdx;
                    return (
                      <button
                        key={origIdx}
                        type="button"
                        disabled={seen}
                        onClick={() => {
                          if (!run.exam && instantCheck) {
                            onSelectAndRevealChoice(qid, origIdx);
                          } else {
                            onSetAnswerValue(qid, 0, origIdx);
                          }
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-[14.5px] transition-all ${
                          !seen && !selected
                            ? 'border-[var(--ws-line)] bg-[var(--ws-raised)] hover:border-violet-400/60 hover:bg-violet-500/[0.04] cursor-pointer'
                            : !seen && selected
                              ? 'border-violet-500 bg-violet-500/10 ring-1 ring-violet-500/30 cursor-pointer'
                              : isRight
                                ? 'border-emerald-500/60 bg-emerald-500/12'
                                : isWrong
                                  ? 'border-rose-500/60 bg-rose-500/10'
                                  : 'border-[var(--ws-line-soft)] opacity-60'
                        }`}
                      >
                        <span
                          className={`grid size-7 shrink-0 place-items-center rounded-lg text-[12.5px] font-bold ${
                            !seen && selected
                              ? 'bg-violet-600 text-white'
                              : isRight
                                ? 'bg-emerald-500 text-white'
                                : isWrong
                                  ? 'bg-rose-500 text-white'
                                  : 'bg-[var(--ws-tint)] text-[var(--ws-ink-mute)]'
                          }`}
                        >
                          {'ABCD'[dispIdx]}
                        </span>
                        <span className="flex-1 text-[var(--ws-ink)]">{q.opts![origIdx]}</span>
                        {isRight && <span className="shrink-0 text-[12px] font-semibold text-emerald-600 dark:text-emerald-400">参考项</span>}
                        {isWrong && <span className="shrink-0 text-[12px] font-semibold text-rose-600 dark:text-rose-400">所选</span>}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.t === 1 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {Array.from({ length: q.nb || 1 }, (_, slot) => (
                    <div key={slot}>
                      <label className="mb-1 block text-[11.5px] font-medium text-[var(--ws-ink-mute)]">
                        第 {slot + 1} 空
                      </label>
                      <input
                        ref={(el) => {
                          blankRefs.current[slot] = el;
                        }}
                        type="text"
                        disabled={seen}
                        value={String(vals[slot] ?? '')}
                        onChange={(e) => onSetAnswerValue(qid, slot, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !seen) {
                            e.preventDefault();
                            if (slot < (q.nb || 1) - 1) {
                              blankRefs.current[slot + 1]?.focus();
                            } else if (!run.exam) {
                              onReveal(qid, false, instantCheck);
                            }
                          }
                        }}
                        placeholder={`输入第 ${slot + 1} 空（回车跳下一空）…`}
                        className="w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3.5 py-2.5 text-[14.5px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none disabled:opacity-80"
                      />
                    </div>
                  ))}
                </div>
              )}

              {q.t >= 2 && (
                <textarea
                  disabled={seen}
                  rows={['Z4', 'Z9', 'V6', 'V17'].includes(qid) ? 11 : q.t === 3 ? 8 : 5}
                  value={String(vals[0] ?? '')}
                  onChange={(e) => onSetAnswerValue(qid, 0, e.target.value)}
                  placeholder={
                    ['Z4', 'Z9', 'V6', 'V17'].includes(qid)
                      ? '可在此手写 Python 代码，或点击上方「右侧分栏打开编译器」边写边测后一键填入…'
                      : '在此输入你的答题要点，也可先写在草稿纸上再核对参考答案…'
                  }
                  className={`w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] p-3.5 text-[14.5px] leading-relaxed text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none disabled:opacity-85 ${
                    ['Z4', 'Z9', 'V6', 'V17'].includes(qid) ? 'font-mono text-[13.5px]' : ''
                  }`}
                />
              )}
            </div>

            {!seen && !run.exam && (
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {!(q.t === 0 && instantCheck) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (q.t === 0 && !isItemReady(q, run)) {
                        alert('请先选择一个选项，或点击「不会，先看答案」。');
                        return;
                      }
                      onReveal(qid, false, q.t === 1 ? true : instantCheck);
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-5 text-[13.5px] font-semibold text-white shadow-sm hover:bg-violet-700 cursor-pointer"
                  >
                    {q.t === 0 ? (
                      '核对本题'
                    ) : q.t === 1 ? (
                      <>
                        <Zap className="size-4" /> 核对本题
                      </>
                    ) : (
                      '查看参考答案'
                    )}
                  </button>
                )}
                {q.t === 0 && (
                  <button
                    type="button"
                    onClick={() => onReveal(qid, true, false)}
                    className="inline-flex h-10 items-center rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] px-3.5 text-[13px] font-medium text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
                  >
                    不会，直接看答案
                  </button>
                )}
                {q.t === 0 && instantCheck && (
                  <span className="text-[12px] text-[var(--ws-ink-mute)]">点任意选项即自动核对并显示解析</span>
                )}
              </div>
            )}

            {seen && (
              <div className="mt-6 border-t border-[var(--ws-line)] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-[15px] font-bold text-violet-700 dark:text-violet-300">
                    {q.t === 0 ? (
                      choiceGood ? (
                        <>
                          <CheckCircle2 className="size-4 text-emerald-500" /> 符合题库答案
                        </>
                      ) : qid === 'SC3' && vals[0] === 3 ? (
                        '此命令技术上也有效，题库参考答案为 git add a.txt'
                      ) : (
                        <>
                          <XCircle className="size-4 text-rose-500" /> 未选中题库答案
                        </>
                      )
                    ) : q.t === 4 ? (
                      '自编变式 · 核对要点'
                    ) : (
                      '样题参考答案'
                    )}
                  </h3>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onOpenAiTutor}
                      className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
                    >
                      <Bot className="size-3.5" /> 让 DeepSeek 讲这题
                    </button>
                    {refs.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onOpenSectionDrawer(sec)}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600/10 px-2.5 py-1 text-[12px] font-medium text-violet-700 hover:bg-violet-600/15 dark:text-violet-300 cursor-pointer"
                      >
                        <BookOpen className="size-3.5" /> 回看 {sec.replace('Z', '综')} 讲义
                      </button>
                    ))}
                  </div>
                </div>

                {hint && (
                  <div className="mt-3 rounded-xl border-l-3 border-l-amber-500 bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-900 dark:text-amber-200">
                    <strong>复习提示：</strong>
                    {hint}
                    {refDoc && (
                      <a
                        href={refDoc[1]}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-2 inline-flex items-center gap-0.5 font-semibold underline"
                      >
                        {refDoc[0]} <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                )}

                <div className="mt-3 text-[14.5px] leading-relaxed text-[var(--ws-ink)]">
                  {q.t === 0 && q.opts ? (
                    <div className="space-y-1.5">
                      <p>
                        <strong>
                          本次 {'ABCD'[(run.order[qid] || [0, 1, 2, 3]).indexOf(rightIdx)]}　{q.opts[rightIdx]}
                        </strong>
                        <span className="ml-2 text-[12px] text-[var(--ws-ink-mute)]">（原题标号 {q.ans}）</span>
                      </p>
                      {q.more && <p className="whitespace-pre-wrap text-[13.5px] text-[var(--ws-ink-soft)]">{q.more}</p>}
                    </div>
                  ) : (
                    <div className="rich-ans" dangerouslySetInnerHTML={{ __html: q.ans }} />
                  )}
                  {q.ref && <div className="mt-2 text-[12px] text-[var(--ws-ink-mute)]">关联原题：{q.ref}</div>}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {q.t !== 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelfGrade(qid, 1)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold transition-all cursor-pointer ${
                          grade === 1
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'border border-[var(--ws-line)] bg-[var(--ws-raised)] text-[var(--ws-ink-soft)] hover:border-emerald-500/60 hover:text-emerald-600'
                        }`}
                      >
                        <CheckCircle2 className="size-4" /> 全部写对
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelfGrade(qid, 0)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold transition-all cursor-pointer ${
                          grade === 0
                            ? 'bg-amber-600 text-white shadow-sm'
                            : 'border border-[var(--ws-line)] bg-[var(--ws-raised)] text-[var(--ws-ink-soft)] hover:border-amber-500/60 hover:text-amber-600'
                        }`}
                      >
                        <RotateCcw className="size-4" /> 有遗漏，加入待复练
                      </button>
                      {q.t === 1 && grade !== undefined && instantCheck && (
                        <span className="text-[11.5px] text-[var(--ws-ink-mute)]">
                          {grade === 1 ? '⚡ 已一键自动判对（可手动改判）' : '⚡ 与参考答案有差异，语义等价可点左侧改判'}
                        </span>
                      )}
                    </>
                  ) : (
                    choiceGood && (
                      <button
                        type="button"
                        onClick={() => onToggleGuessed(qid)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3.5 text-[12.5px] font-medium cursor-pointer ${
                          run.guessed[qid]
                            ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'border-[var(--ws-line)] bg-[var(--ws-raised)] text-[var(--ws-ink-soft)] hover:border-amber-400'
                        }`}
                      >
                        {run.guessed[qid] ? '已标猜对（点此移出复练）' : '猜对了，加入待复练'}
                      </button>
                    )
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Bottom Prev / Next Bar */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={run.pos === 0}
              onClick={() => onSetPosition(run.pos - 1)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] px-4 text-[13px] font-medium text-[var(--ws-ink)] hover:bg-[var(--ws-tint)] disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="size-4" /> 上一题
            </button>
            <span className="text-[12.5px] text-[var(--ws-ink-mute)]">
              第 {run.pos + 1} / {run.list.length} 题
            </span>
            {run.pos < run.list.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  if (!run.exam && instantCheck && q.t === 0 && !seen && isItemReady(q, run)) {
                    onReveal(qid, false, true);
                  }
                  onSetPosition(run.pos + 1);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-5 text-[13px] font-semibold text-white shadow-sm hover:bg-violet-700 cursor-pointer"
              >
                下一题 <ArrowRight className="size-4" />
              </button>
            ) : locked ? (
              <button
                type="button"
                onClick={handleSubmitConfirm}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-5 text-[13px] font-semibold text-white shadow-sm hover:bg-emerald-700 cursor-pointer"
              >
                交卷并核对
              </button>
            ) : (
              <button
                type="button"
                onClick={completed ? onBack : jumpFirstGap}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-5 text-[13px] font-semibold text-white shadow-sm hover:bg-violet-700 cursor-pointer"
              >
                {completed ? '返回日程' : '跳到未核对'}
              </button>
            )}
          </div>
        </div>

        {/* Sticky Right Answer Palette */}
        {(run.list.length > 1 || run.exam) && (
          <aside className={`ws-card rounded-2xl p-4 space-y-3.5 ${splitOpen ? '' : 'xl:sticky xl:top-4'}`}>
            <div className="flex items-center justify-between text-[13px]">
              <strong className="text-[var(--ws-ink)]">
                {locked ? '已录入' : '已核对'} {doneCount} / {run.list.length}
              </strong>
              {!locked && (
                <span className="font-semibold text-violet-600 dark:text-violet-300">
                  {showScore ? `${pts} / 100 分` : `通过 ${passCount} 题`}
                </span>
              )}
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ws-tint)]">
              <div
                className="h-full rounded-full bg-violet-600 transition-all"
                style={{ width: `${Math.round((doneCount / Math.max(1, run.list.length)) * 100)}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-3 text-[11px] text-[var(--ws-ink-mute)]">
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-xs bg-emerald-500" /> {locked ? '已录入' : '通过'}
              </span>
              {!locked && (
                <>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-xs bg-rose-500" /> 有误
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-xs bg-amber-500" /> 待核/猜对
                  </span>
                </>
              )}
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {run.list.slice(pageStart, Math.min(pageStart + 30, run.list.length)).map((id, offset) => {
                const idx = pageStart + offset;
                const st = statusFor(id);
                const active = idx === run.pos;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSetPosition(idx)}
                    title={`第 ${idx + 1} 题 · ${TYPE_NAMES[data.quiz[id].t]}${st === 'hist-yes' ? '（历史已通过）' : st === 'hist-no' ? '（历史待复练）' : ''}`}
                    className={`grid h-8 place-items-center rounded-lg text-[12px] font-semibold transition-all cursor-pointer ${
                      st === 'yes'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : st === 'no'
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : st === 'review'
                            ? 'bg-amber-500/18 text-amber-800 dark:text-amber-300'
                            : st === 'hist-yes'
                              ? 'border border-dashed border-emerald-500/50 bg-emerald-500/[0.07] text-emerald-700 dark:text-emerald-300'
                              : st === 'hist-no'
                                ? 'border border-dashed border-amber-500/50 bg-amber-500/[0.08] text-amber-700 dark:text-amber-300'
                                : 'bg-[var(--ws-tint)] text-[var(--ws-ink-soft)]'
                    } ${active ? 'ring-2 ring-violet-600 dark:ring-violet-400' : 'hover:ring-1 hover:ring-violet-400/60'}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {run.list.length > 30 && (
              <div className="flex items-center justify-between text-[11.5px] text-[var(--ws-ink-mute)]">
                <button
                  type="button"
                  disabled={pageStart === 0}
                  onClick={() => setPageStart((p) => Math.max(0, p - 30))}
                  className="rounded-md px-2 py-1 hover:bg-[var(--ws-tint)] disabled:opacity-35 cursor-pointer"
                >
                  ← 上组
                </button>
                <span>
                  {pageStart + 1} – {Math.min(pageStart + 30, run.list.length)} / {run.list.length}
                </span>
                <button
                  type="button"
                  disabled={pageStart + 30 >= run.list.length}
                  onClick={() => setPageStart((p) => p + 30)}
                  className="rounded-md px-2 py-1 hover:bg-[var(--ws-tint)] disabled:opacity-35 cursor-pointer"
                >
                  下组 →
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={jumpFirstGap}
                className="flex-1 rounded-lg bg-violet-600/10 py-1.5 text-[12px] font-semibold text-violet-700 hover:bg-violet-600/15 dark:text-violet-300 cursor-pointer"
              >
                {locked ? '首个未录入' : '首个未核对'}
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const n = Number(jumpInput);
                  if (n >= 1 && n <= run.list.length) {
                    onSetPosition(n - 1);
                    setJumpInput('');
                  }
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="number"
                  min={1}
                  max={run.list.length}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder="题号"
                  className="w-14 rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2 py-1 text-[12px] text-[var(--ws-ink)]"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-[var(--ws-line)] px-2 py-1 text-[12px] text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] cursor-pointer"
                >
                  跳
                </button>
              </form>
            </div>

            {!locked && pendingAnsweredCount > 0 && (
              <button
                type="button"
                onClick={handleBatchCheck}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-[13px] font-bold text-white shadow-sm hover:bg-emerald-700 cursor-pointer"
              >
                <Zap className="size-4" /> 一键核对本组全部已做（{pendingAnsweredCount} 题）
              </button>
            )}

            {locked && (
              <button
                type="button"
                onClick={handleSubmitConfirm}
                className="w-full rounded-xl bg-violet-600 py-2.5 text-[13.5px] font-bold text-white shadow-sm hover:bg-violet-700 cursor-pointer"
              >
                交卷并判分
              </button>
            )}

            {!locked && (completed || run.sub) && (
              <div className="space-y-1 border-t border-[var(--ws-line-soft)] pt-3 text-[12px]">
                {TYPE_NAMES.map((name, t) => {
                  const ids = run.list.filter((id) => data.quiz[id].t === t);
                  if (!ids.length) return null;
                  const ok = ids.filter((id) => run.g[id] === 1).length;
                  const pending = ids.filter((id) => run.g[id] === undefined).length;
                  return (
                    <div key={name} className="flex items-center justify-between text-[var(--ws-ink-soft)]">
                      <span>{name}题</span>
                      <span>
                        {ok}/{ids.length}
                        {pending > 0 ? ` · ${pending} 待评` : ' 通过'}
                      </span>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={onGoRetry}
                  className="mt-2 inline-block text-[12px] font-semibold text-violet-600 hover:underline dark:text-violet-300 cursor-pointer"
                >
                  前往待复练 →
                </button>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Full Paper Printable Container (renders ALL questions cleanly when clicking 打印整组) */}
      <div className="print-only space-y-5 text-black">
        <h1 className="text-xl font-bold border-b pb-2">{run.name}（共 {run.list.length} 题）</h1>
        {run.list.map((id, idx) => {
          const item = data.quiz[id];
          const ord = run.order[id] || [0, 1, 2, 3];
          return (
            <div key={id} className="break-inside-avoid border-b border-slate-200 pb-3">
              <div className="font-semibold text-[13.5px]">
                {idx + 1}. [{TYPE_NAMES[item.t]}题{showScore ? ` · ${TYPE_SCORES[item.t]}分` : ''}] {item.q}
              </div>
              {item.t === 0 && item.opts && (
                <div className="mt-1.5 grid grid-cols-1 gap-1 pl-4 text-[12.5px]">
                  {ord.map((oi, di) => (
                    <div key={oi}>
                      {'ABCD'[di]}. {item.opts![oi]}
                    </div>
                  ))}
                </div>
              )}
              {item.t >= 2 && <div className="mt-2 h-16 rounded border border-dashed border-slate-300" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
