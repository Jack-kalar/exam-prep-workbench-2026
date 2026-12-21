import { Cloud, Code2, Menu, PanelRightClose, PanelRightOpen, Search } from 'lucide-react';
import type { ExamData, ViewId } from '../types';
import { daysUntil } from '../lib/examHelpers';

interface Props {
  data: ExamData;
  activeView: ViewId;
  activeTitle: string;
  splitOpen: boolean;
  syncId: string;
  syncStatus: 'idle' | 'saving' | 'synced' | 'offline';
  onToggleMobileMenu: () => void;
  onToggleSplit: () => void;
  onOpenSearch: () => void;
  onOpenSync: () => void;
}

const VIEW_LABELS: Record<ViewId, string> = {
  plan: '十日冲刺日程',
  labs: '编程实验室',
  notes: '讲义精读',
  bank: '题库检索',
  exam: '模拟考场',
  retry: '待复练',
  practice: '刷题工作台',
};

export function TopBar({
  data,
  activeView,
  activeTitle,
  splitOpen,
  syncId,
  syncStatus,
  onToggleMobileMenu,
  onToggleSplit,
  onOpenSearch,
  onOpenSync,
}: Props) {
  const toSprintEnd = daysUntil(data.meta.sprintEndDate);
  const toExam = daysUntil(data.meta.examDate);

  const syncText =
    syncStatus === 'saving'
      ? '同步中…'
      : syncStatus === 'synced'
        ? '云同步'
        : syncStatus === 'offline'
          ? '已存本机'
          : '云同步';

  const syncColor =
    syncStatus === 'saving'
      ? 'bg-amber-500'
      : syncStatus === 'synced'
        ? 'bg-emerald-500'
        : 'bg-sky-500';

  return (
    <header className="no-print flex h-[48px] shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-line)] bg-[var(--ws-rail)] px-3 sm:px-4 backdrop-blur-md">
      {/* Left: Mobile Menu Button + Single-Line Breadcrumb */}
      <div className="flex min-w-0 items-center gap-2 text-[13px]">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          aria-label="打开导航菜单"
          className="grid size-8 shrink-0 place-items-center rounded-lg text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] md:hidden cursor-pointer"
        >
          <Menu className="size-4.5" />
        </button>
        <span className="shrink-0 whitespace-nowrap font-semibold text-[var(--ws-ink)]">{VIEW_LABELS[activeView]}</span>
        {activeTitle && activeTitle !== VIEW_LABELS[activeView] && (
          <>
            <span className="hidden sm:inline shrink-0 text-[var(--ws-ink-faint)]">/</span>
            <span className="hidden sm:inline truncate text-[var(--ws-ink-mute)]">{activeTitle}</span>
          </>
        )}
      </div>

      {/* Right: Countdowns + Quick Search + Split Compiler + Cloud Sync */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div className="hidden xl:flex items-center gap-2 whitespace-nowrap rounded-full border border-[var(--ws-line)] bg-[var(--ws-surface)] px-3 py-1 text-[11.5px] text-[var(--ws-ink-mute)]">
          <span>
            距 12/30 学完还剩 <strong className="text-violet-600 dark:text-violet-300">{Math.max(0, toSprintEnd + 1)}</strong> 天
          </span>
          <span className="opacity-30">|</span>
          <span>
            距 1/7 考试 <strong className="text-[var(--ws-ink)]">{Math.max(0, toExam)}</strong> 天
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenSearch}
          title="搜题 / 知识点 (Ctrl+K)"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--ws-line)] bg-[var(--ws-surface)] px-2 sm:px-2.5 text-[12px] text-[var(--ws-ink-mute)] transition-colors hover:border-violet-400/50 hover:text-[var(--ws-ink)] cursor-pointer"
        >
          <Search className="size-3.5 shrink-0" />
          <span className="hidden sm:inline">搜题</span>
          <kbd className="hidden lg:inline rounded bg-[var(--ws-tint)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--ws-ink-mute)]">
            Ctrl K
          </kbd>
        </button>

        {activeView !== 'labs' && (
          <button
            type="button"
            onClick={onToggleSplit}
            title={splitOpen ? '收起编译器' : '打开代码编译器'}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 sm:px-3 text-[12px] font-medium transition-all cursor-pointer ${
              splitOpen
                ? 'bg-violet-600 text-white shadow-sm hover:bg-violet-700'
                : 'border border-violet-500/30 bg-violet-600/10 text-violet-700 hover:bg-violet-600/15 dark:text-violet-300'
            }`}
          >
            <Code2 className="size-3.5 shrink-0" />
            <span className="hidden sm:inline">{splitOpen ? '收起编译器' : '打开编译器'}</span>
            {splitOpen ? (
              <PanelRightClose className="hidden sm:inline size-3.5 shrink-0" />
            ) : (
              <PanelRightOpen className="hidden sm:inline size-3.5 shrink-0" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSync}
          title={`云端进度同步（当前口令：${syncId}）`}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--ws-line)] bg-[var(--ws-surface)] px-2 sm:px-2.5 text-[11.5px] font-medium text-[var(--ws-ink-soft)] transition-colors hover:border-violet-400/60 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
        >
          <span className={`size-1.5 shrink-0 rounded-full ${syncColor}`} />
          <Cloud className="size-3.5 shrink-0 text-violet-500" />
          <span>{syncText}</span>
        </button>
      </div>
    </header>
  );
}
