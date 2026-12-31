import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import rawExamData from './data/exam-data.json';
import type { ExamData, LabDefinition, ViewId } from './types';
import { useExamStore } from './store/useExamStore';
import { questionTitle, TYPE_NAMES } from './lib/examHelpers';
import { stripHtmlToText, type AssistantPageContext } from './lib/deepseekClient';
import { detectRuntimeHealth, getBundledLabs, type RuntimeHealth } from './lib/runtimeClient';
import { WorkspaceRail } from './components/WorkspaceRail';
import { MobileBottomNav } from './components/MobileBottomNav';
import { TopBar } from './components/TopBar';
import { PlanView } from './components/PlanView';
import { NotesView } from './components/NotesView';
import { LabsHubView } from './components/LabsHubView';
import { BankView } from './components/BankView';
import { MockExamView } from './components/MockExamView';
import { RetryView } from './components/RetryView';
import { PracticeView } from './components/PracticeView';
import { PythonLabPanel } from './components/PythonLabPanel';
import { GitLabPanel } from './components/GitLabPanel';
import { NoteDrawer } from './components/NoteDrawer';
import { FloatingAiAssistant } from './components/FloatingAiAssistant';
import { QuickSearchModal } from './components/QuickSearchModal';
import { SyncModal } from './components/SyncModal';

const EXAM_DATA = rawExamData as unknown as ExamData;
const BUNDLED_LABS = getBundledLabs();
const PLAN_PHASE_KEY = 'exam-workbench-plan-phase-v1';

function loadSavedPlanPhase(): 0 | 1 {
  try {
    return localStorage.getItem(PLAN_PHASE_KEY) === '1' ? 1 : 0;
  } catch {
    return 0;
  }
}

export default function App() {
  const store = useExamStore(EXAM_DATA);
  const [activeView, setActiveView] = useState<ViewId>('plan');
  const [previousView, setPreviousView] = useState<ViewId>('plan');
  const [activeRunKey, setActiveRunKey] = useState<string>('');
  const [activeDocIndex, setActiveDocIndex] = useState<number>(0);
  const [planPhase, setPlanPhase] = useState<0 | 1>(loadSavedPlanPhase);
  const handleChangePlanPhase = useCallback((nextPhase: 0 | 1) => {
    setPlanPhase(nextPhase);
    try {
      localStorage.setItem(PLAN_PHASE_KEY, String(nextPhase));
    } catch {
      /* ignore */
    }
  }, []);
  const [highlightDay, setHighlightDay] = useState<number | null>(null);
  const [railCollapsed, setRailCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [dark, setDark] = useState<boolean>(() => localStorage.getItem('exam-workbench-theme') === 'dark');

  // Labs + Resizable/Fullscreen Right Split-Pane Compiler Drawer
  const [labs] = useState<LabDefinition[]>(BUNDLED_LABS);
  const [health, setHealth] = useState<RuntimeHealth | null>(null);
  const [activeLabId, setActiveLabId] = useState<string>('lab-react-loop');
  const [splitOpen, setSplitOpen] = useState<boolean>(false);
  const [splitFullscreen, setSplitFullscreen] = useState<boolean>(false);
  const [splitWidth, setSplitWidth] = useState<number>(() => Math.min(620, Math.max(460, Math.round(window.innerWidth * 0.46))));
  const [injectedSnippet, setInjectedSnippet] = useState<string | null>(null);

  const railBeforeSplitRef = useRef<boolean | null>(null);
  const splitDragRef = useRef<{ startX: number; startW: number } | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const skipNextMainScrollTopRef = useRef<boolean>(false);

  // Slide-over lecture drawer, DeepSeek AI tutor drawer, Ctrl+K search, and Cloud Sync modal
  const [drawerSection, setDrawerSection] = useState<string | null>(null);
  const [aiTutorOpen, setAiTutorOpen] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [syncModalOpen, setSyncModalOpen] = useState<boolean>(false);

  const activeRun = activeRunKey ? store.progress.runs[activeRunKey] : undefined;
  const activeRunPos = activeRun?.pos ?? 0;

  // Sync dark mode class & color-scheme on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    localStorage.setItem('exam-workbench-theme', dark ? 'dark' : 'light');
  }, [dark]);

  // Reset main scroll to top on view/doc/question change
  useEffect(() => {
    if (skipNextMainScrollTopRef.current) {
      skipNextMainScrollTopRef.current = false;
      return;
    }
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeView, activeDocIndex, activeRunKey, activeRunPos]);

  // Detect local server vs Cloudflare Edge + browser Pyodide runtime
  useEffect(() => {
    void detectRuntimeHealth().then(setHealth);
  }, []);

  // Horizontal drag resize for Desktop Split-Pane Compiler Drawer
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!splitDragRef.current) return;
      const dx = splitDragRef.current.startX - e.clientX;
      const maxW = Math.max(480, window.innerWidth - 360);
      setSplitWidth(Math.max(380, Math.min(maxW, splitDragRef.current.startW + dx)));
    };
    const onUp = () => {
      splitDragRef.current = null;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  // Global Ctrl+K shortcut for quick search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openSplitDrawer = useCallback(
    (labId?: string) => {
      if (labId) setActiveLabId(labId);
      setSplitOpen(true);
      setSplitFullscreen(window.innerWidth < 768);
      if (window.innerWidth >= 768 && window.innerWidth < 1480) {
        if (railBeforeSplitRef.current === null) {
          railBeforeSplitRef.current = railCollapsed;
        }
        setRailCollapsed(true);
      }
    },
    [railCollapsed],
  );

  const closeSplitDrawer = useCallback(() => {
    setSplitOpen(false);
    setSplitFullscreen(false);
    if (railBeforeSplitRef.current !== null) {
      setRailCollapsed(railBeforeSplitRef.current);
      railBeforeSplitRef.current = null;
    }
  }, []);

  const handleToggleTopBarSplit = useCallback(() => {
    if (splitOpen) {
      closeSplitDrawer();
      return;
    }
    const currentQid = activeView === 'practice' && activeRun ? activeRun.list[activeRun.pos] : null;
    const matchedLab = currentQid ? EXAM_DATA.questionLabs[currentQid] : undefined;
    setInjectedSnippet(null);
    openSplitDrawer(matchedLab || activeLabId);
  }, [activeLabId, activeRun, activeView, closeSplitDrawer, openSplitDrawer, splitOpen]);

  const handleStartRun = useCallback(
    (runKey: string, fresh = false) => {
      const created = store.openRun(runKey, fresh);
      if (!created) {
        alert('这组当前没有待练习的题目。');
        return;
      }
      if (activeView !== 'practice') setPreviousView(activeView);
      setActiveRunKey(runKey);
      setActiveView('practice');
      setMobileMenuOpen(false);
    },
    [activeView, store],
  );

  const handleOpenLabFull = useCallback(
    (labId: string) => {
      setActiveLabId(labId);
      setInjectedSnippet(null);
      closeSplitDrawer();
      setActiveView('labs');
      setMobileMenuOpen(false);
    },
    [closeSplitDrawer],
  );

  const handleOpenSplitLab = useCallback(
    (labId: string) => {
      setInjectedSnippet(null);
      openSplitDrawer(labId);
    },
    [openSplitDrawer],
  );

  const handleSendNoteCodeToLab = useCallback(
    (code: string, labId?: string) => {
      setInjectedSnippet(code || null);
      openSplitDrawer(labId || activeLabId);
    },
    [activeLabId, openSplitDrawer],
  );

  const handleJumpToDay = useCallback(
    (dayIndex: number) => {
      skipNextMainScrollTopRef.current = true;
      handleChangePlanPhase(dayIndex < 10 ? 0 : 1);
      setActiveView('plan');
      setHighlightDay(dayIndex);
      setMobileMenuOpen(false);
      window.setTimeout(() => {
        document.getElementById(`day-${dayIndex}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    },
    [handleChangePlanPhase],
  );

  const activeLab = labs.find((l) => l.id === activeLabId) || labs[0];

  const currentPracticeQid = activeView === 'practice' && activeRun ? activeRun.list[activeRun.pos] : null;
  const currentPracticeQ = currentPracticeQid ? EXAM_DATA.quiz[currentPracticeQid] : null;
  const currentPracticeLocked = Boolean(
    activeRun && currentPracticeQid && (activeRun.exam ? activeRun.sub : activeRun.open[currentPracticeQid]),
  );
  const canInsertToCurrentAnswer = Boolean(
    activeView === 'practice' &&
      activeRun &&
      currentPracticeQid &&
      currentPracticeQ &&
      currentPracticeQ.t >= 2 &&
      !currentPracticeLocked,
  );
  const insertTargetLabel = canInsertToCurrentAnswer && currentPracticeQ ? questionTitle(currentPracticeQ) : null;

  const activeTitle =
    activeView === 'practice' && activeRun
      ? activeRun.name
      : activeView === 'notes'
        ? EXAM_DATA.docs[activeDocIndex]?.name || ''
        : activeView === 'labs'
          ? activeLab?.shortTitle || ''
          : '';

  const retryCount = Object.keys(store.progress.hist).filter((id) => store.progress.hist[id] === 0 && EXAM_DATA.quiz[id]).length;
  const checkedOrigCount = Object.keys(EXAM_DATA.quiz).filter((id) => !id.startsWith('V') && store.progress.hist[id] !== undefined).length;
  const labsPassedCount = labs.filter((l) => store.progress.labsPassed[l.id]).length;

  const assistantContext = useMemo<AssistantPageContext>(() => {
    const stats = {
      checkedOrig: checkedOrigCount,
      totalOrig: 260,
      retryCount,
      labsPassed: labsPassedCount,
      totalLabs: labs.length,
    };

    if (activeView === 'practice' && currentPracticeQ && activeRun) {
      const hideTitle = Boolean(activeRun.exam && !activeRun.sub);
      const rawStem =
        currentPracticeQ.t === 4 && currentPracticeQ.question
          ? stripHtmlToText(currentPracticeQ.question)
          : currentPracticeQ.q;
      return {
        view: 'practice',
        contextKey: currentPracticeQ.id,
        badgeTitle: hideTitle ? `${TYPE_NAMES[currentPracticeQ.t]}题` : questionTitle(currentPracticeQ),
        summaryText: rawStem.replace(/\s+/g, ' ').slice(0, 80),
        question: currentPracticeQ,
        run: activeRun,
        stats,
      };
    }

    if (activeView === 'labs' && activeLab) {
      const draft =
        store.progress.codeDrafts[`${activeLab.id}:blank`] ||
        store.progress.codeDrafts[`${activeLab.id}:guided`] ||
        store.progress.codeDrafts[`${activeLab.id}:reference`] ||
        '';
      return {
        view: 'labs',
        contextKey: `lab:${activeLab.id}`,
        badgeTitle: activeLab.shortTitle,
        summaryText: activeLab.summary,
        lab: activeLab,
        labCodeDraft: draft,
        stats,
      };
    }

    if (activeView === 'notes') {
      const doc = EXAM_DATA.docs[activeDocIndex] || EXAM_DATA.docs[0];
      return {
        view: 'notes',
        contextKey: `doc:${doc.id}`,
        badgeTitle: doc.name,
        summaryText: doc.subtitle,
        doc,
        stats,
      };
    }

    const viewNames: Record<ViewId, string> = {
      plan: '备考路线',
      notes: '讲义精读',
      labs: '编程实验室',
      bank: '题库总览',
      exam: '限时模拟考',
      retry: '错题本复练',
      practice: '刷题练习',
    };
    return {
      view: activeView,
      contextKey: `view:${activeView}`,
      badgeTitle: viewNames[activeView] || '备考工作台',
      summaryText: `已核对原题 ${checkedOrigCount}/260 · 待复练 ${retryCount} 题 · 实验通关 ${labsPassedCount}/${labs.length}`,
      stats,
    };
  }, [
    activeDocIndex,
    activeLab,
    activeRun,
    activeView,
    checkedOrigCount,
    currentPracticeQ,
    labs.length,
    labsPassedCount,
    retryCount,
    store.progress.codeDrafts,
  ]);

  return (
    <div className="ws-canvas flex h-[100dvh] w-screen overflow-hidden">
      {/* Desktop Left Glassmorphic Rail (hidden on mobile < 768px) */}
      <div className="hidden md:flex h-full shrink-0">
        <WorkspaceRail
          data={EXAM_DATA}
          labs={labs}
          progress={store.progress}
          activeView={activeView}
          collapsed={railCollapsed}
          dark={dark}
          health={health}
          onToggleCollapse={() => {
            railBeforeSplitRef.current = null;
            setRailCollapsed((v) => !v);
          }}
          onToggleDark={() => setDark((v) => !v)}
          onSelectView={(view) => {
            setActiveView(view);
            if (view === 'labs') closeSplitDrawer();
          }}
          onJumpToDay={handleJumpToDay}
          onOpenLab={handleOpenLabFull}
          onExport={store.exportProgressJson}
          onImport={store.importProgressJson}
        />
      </div>

      {/* Mobile Slide-Over Rail Drawer (< 768px) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/55 backdrop-blur-xs md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="h-full max-w-[82vw]" onClick={(e) => e.stopPropagation()}>
            <WorkspaceRail
              data={EXAM_DATA}
              labs={labs}
              progress={store.progress}
              activeView={activeView}
              collapsed={false}
              dark={dark}
              health={health}
              onToggleCollapse={() => setMobileMenuOpen(false)}
              onToggleDark={() => setDark((v) => !v)}
              onSelectView={(view) => {
                setActiveView(view);
                setMobileMenuOpen(false);
                if (view === 'labs') closeSplitDrawer();
              }}
              onJumpToDay={handleJumpToDay}
              onOpenLab={handleOpenLabFull}
              onExport={store.exportProgressJson}
              onImport={store.importProgressJson}
            />
          </div>
        </div>
      )}

      {/* Center + Right Split Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          data={EXAM_DATA}
          activeView={activeView}
          activeTitle={activeTitle}
          splitOpen={splitOpen}
          syncId={store.syncId}
          syncStatus={store.syncStatus}
          onToggleMobileMenu={() => setMobileMenuOpen(true)}
          onToggleSplit={handleToggleTopBarSplit}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSync={() => setSyncModalOpen(true)}
        />

        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* Primary Content Column */}
          <main
            ref={mainRef}
            className={`min-w-0 flex-1 overflow-y-auto ${splitOpen && splitFullscreen ? 'hidden' : ''}`}
          >
            {activeView === 'plan' && (
              <PlanView
                data={EXAM_DATA}
                labs={labs}
                progress={store.progress}
                storageEnv={store.storageEnv}
                phase={planPhase}
                highlightDay={highlightDay}
                onChangePhase={handleChangePlanPhase}
                onStartRun={handleStartRun}
                onOpenNoteDoc={(idx) => {
                  setActiveDocIndex(idx);
                  setActiveView('notes');
                }}
                onOpenSectionDrawer={(sec) => setDrawerSection(sec)}
                onOpenLab={handleOpenLabFull}
                onGoRetry={() => setActiveView('retry')}
                onGoBank={() => setActiveView('bank')}
              />
            )}

            {activeView === 'notes' && (
              <NotesView
                data={EXAM_DATA}
                activeDocIndex={activeDocIndex}
                onSelectDoc={setActiveDocIndex}
                onSendCodeToLab={handleSendNoteCodeToLab}
                onStartModulePractice={(key) => handleStartRun(key)}
                onGoPlan={() => setActiveView('plan')}
                onScrollTop={() => mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
              />
            )}

            {activeView === 'labs' && (
              <LabsHubView
                labs={labs}
                activeLabId={activeLabId}
                dark={dark}
                progress={store.progress}
                injectedSnippet={injectedSnippet}
                onSelectLab={(id) => {
                  setActiveLabId(id);
                  setInjectedSnippet(null);
                }}
                onSaveDraft={store.saveCodeDraft}
                onLabPassed={store.markLabPassed}
                onClearSnippet={() => setInjectedSnippet(null)}
                onOpenQuestion={(qid) => handleStartRun(`one:${qid}`, true)}
              />
            )}

            {activeView === 'bank' && (
              <BankView
                data={EXAM_DATA}
                progress={store.progress}
                onStartRun={handleStartRun}
                onOpenSectionDrawer={(sec) => setDrawerSection(sec)}
                onOpenNoteDoc={(idx) => {
                  setActiveDocIndex(idx);
                  setActiveView('notes');
                }}
              />
            )}

            {activeView === 'exam' && (
              <MockExamView
                data={EXAM_DATA}
                progress={store.progress}
                onStartRun={(key) => handleStartRun(key)}
                onOpenLab={handleOpenLabFull}
              />
            )}

            {activeView === 'retry' && (
              <RetryView
                data={EXAM_DATA}
                progress={store.progress}
                onStartRetryAll={(fresh) => handleStartRun('retry', fresh)}
                onReviewSingle={(qid) => handleStartRun(`review:${qid}`, true)}
                onBackToPlan={() => setActiveView('plan')}
              />
            )}

            {activeView === 'practice' && activeRun && (
              <PracticeView
                data={EXAM_DATA}
                labs={labs}
                run={activeRun}
                hist={store.progress.hist}
                splitOpen={splitOpen}
                onBack={() => setActiveView(previousView === 'practice' ? 'plan' : previousView)}
                onRestart={() => handleStartRun(activeRun.key, true)}
                onSetPosition={(pos) => store.setPosition(activeRun.key, pos)}
                onSetAnswerValue={(qid, slot, val) => store.setAnswerValue(activeRun.key, qid, slot, val)}
                onSelectAndRevealChoice={(qid, origIdx) => store.selectAndRevealChoice(activeRun.key, qid, origIdx)}
                onReveal={(qid, skip, autoGradeBlank) => store.revealAnswer(activeRun.key, qid, skip, autoGradeBlank)}
                onBatchCheckAnswered={() => store.batchCheckAnswered(activeRun.key)}
                onSelfGrade={(qid, g) => store.selfGrade(activeRun.key, qid, g)}
                onToggleGuessed={(qid) => store.toggleGuessed(activeRun.key, qid)}
                onSubmitExam={() => store.submitExam(activeRun.key)}
                onOpenSectionDrawer={(sec) => setDrawerSection(sec)}
                onOpenAiTutor={() => setAiTutorOpen(true)}
                onOpenSplitLab={handleOpenSplitLab}
                onStartAnotherRun={(key) => handleStartRun(key)}
                onGoRetry={() => setActiveView('retry')}
              />
            )}
          </main>

          {/* Horizontal Drag Resize Handle for Desktop Split-Pane Compiler Drawer */}
          {splitOpen && !splitFullscreen && activeView !== 'labs' && activeLab && (
            <div
              onMouseDown={(e) => {
                splitDragRef.current = { startX: e.clientX, startW: splitWidth };
                document.body.style.cursor = 'col-resize';
              }}
              title="左右拖拽调整编译器宽度"
              className="no-print group hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-[var(--ws-line-soft)] hover:bg-violet-500/40 md:flex"
            >
              <span className="h-10 w-0.5 rounded-full bg-[var(--ws-ink-faint)]/60 group-hover:bg-violet-400" />
            </div>
          )}

          {/* Right Split-Pane Embedded Compiler Drawer (Full-Screen Sheet on Mobile, Resizable Split on Desktop) */}
          {splitOpen && activeView !== 'labs' && activeLab && (
            <aside
              style={splitFullscreen ? undefined : { width: `${splitWidth}px` }}
              className={`no-print flex h-full shrink-0 flex-col border-l border-[var(--ws-line)] bg-[var(--ws-surface)] shadow-xl ${
                splitFullscreen ? 'fixed inset-0 z-40 w-full border-l-0 md:static md:flex-1' : 'max-w-[75vw]'
              }`}
            >
              <div className="flex h-[44px] shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-line)] bg-[var(--ws-rail)] px-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 whitespace-nowrap text-[11.5px] font-semibold text-violet-600 dark:text-violet-300">
                    嵌入式编译器
                  </span>
                  <select
                    value={activeLab.id}
                    onChange={(e) => {
                      setActiveLabId(e.target.value);
                      setInjectedSnippet(null);
                    }}
                    className="max-w-[200px] sm:max-w-[240px] truncate rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2 py-1 text-[12px] font-medium text-[var(--ws-ink)] focus:outline-none"
                  >
                    {labs.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.shortTitle} ({l.badge.split('·')[0].trim()})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSplitFullscreen((v) => !v)}
                    title={splitFullscreen ? '还原分栏' : '全屏放大编译器'}
                    className="hidden md:grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-violet-600 dark:hover:text-violet-300 cursor-pointer"
                  >
                    {splitFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={closeSplitDrawer}
                    title="关闭编译器"
                    className="grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1">
                {activeLab.kind === 'git' ? (
                  <GitLabPanel
                    lab={activeLab}
                    passed={Boolean(store.progress.labsPassed[activeLab.id])}
                    onLabPassed={store.markLabPassed}
                  />
                ) : (
                  <PythonLabPanel
                    lab={activeLab}
                    dark={dark}
                    compact={!splitFullscreen}
                    initialSnippet={injectedSnippet}
                    passed={Boolean(store.progress.labsPassed[activeLab.id])}
                    savedDrafts={store.progress.codeDrafts}
                    onSaveDraft={store.saveCodeDraft}
                    onLabPassed={store.markLabPassed}
                    onClearSnippet={() => setInjectedSnippet(null)}
                    insertTargetLabel={insertTargetLabel}
                    onInsertToAnswer={
                      canInsertToCurrentAnswer && activeRun && currentPracticeQid
                        ? (code) => {
                            store.setAnswerValue(activeRun.key, currentPracticeQid, 0, code);
                          }
                        : undefined
                    }
                  />
                )}
              </div>
            </aside>
          )}
        </div>

        {/* Mobile Bottom Tab Bar (< 768px) */}
        <MobileBottomNav
          activeView={activeView}
          retryCount={retryCount}
          onSelectView={(view) => {
            setActiveView(view);
            if (view === 'labs') closeSplitDrawer();
          }}
        />
      </div>

      {/* Upgraded Lecture Section Drawer */}
      <NoteDrawer
        data={EXAM_DATA}
        sectionKey={drawerSection}
        onClose={() => setDrawerSection(null)}
        onOpenFullDoc={(idx) => {
          setActiveDocIndex(idx);
          setActiveView('notes');
        }}
        onSendCodeToLab={handleSendNoteCodeToLab}
        onStartRun={(key) => handleStartRun(key)}
        onGoPlan={() => setActiveView('plan')}
      />

      {/* Global Floating Cartoon AI Study Companion ("小伴") — available on every page */}
      <FloatingAiAssistant
        open={aiTutorOpen}
        data={EXAM_DATA}
        context={assistantContext}
        onOpenChange={setAiTutorOpen}
      />

      {/* Ctrl+K Quick Search Palette */}
      <QuickSearchModal
        open={searchOpen}
        data={EXAM_DATA}
        labs={labs}
        onClose={() => setSearchOpen(false)}
        onOpenQuestion={(qid) => handleStartRun(`one:${qid}`, true)}
        onOpenLab={handleOpenLabFull}
        onOpenDoc={(idx) => {
          setActiveDocIndex(idx);
          setActiveView('notes');
        }}
      />

      {/* Phone / PC Cloud Progress Sync Modal */}
      <SyncModal
        open={syncModalOpen}
        cloudProvider={store.cloudProvider}
        gistConfig={store.gistConfig}
        syncId={store.syncId}
        syncStatus={store.syncStatus}
        storageEnv={store.storageEnv}
        lastSyncedAt={store.lastSyncedAt}
        checkedCount={checkedOrigCount}
        savedRunsCount={Object.keys(store.progress.runs).length}
        labsCount={labsPassedCount}
        onClose={() => setSyncModalOpen(false)}
        onChangeSyncId={store.setSyncId}
        onConnectGist={store.connectGitHubGist}
        onDisconnectGist={store.disconnectGitHubGist}
        onGetGistBindUrl={store.getGistBindUrl}
        onPull={store.pullFromCloud}
        onPush={store.pushToCloud}
        onGetProgressCode={store.encodeProgressCode}
        onMarkChoicesPassed={() => store.markTypePassed(0)}
        onExport={store.exportProgressJson}
        onImport={store.importProgressJson}
      />
    </div>
  );
}
