import { useRef } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Code2,
  Download,
  FileCheck2,
  Layers,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Sparkles,
  Sun,
  Terminal,
  Upload,
} from 'lucide-react';
import type { ExamData, LabDefinition, ProgressState, ViewId } from '../types';
import { getTodayDayIndex, isRunCompleted } from '../lib/examHelpers';

interface Props {
  data: ExamData;
  labs: LabDefinition[];
  progress: ProgressState;
  activeView: ViewId;
  collapsed: boolean;
  dark: boolean;
  health: { ok: boolean; python?: string; git?: string } | null;
  onToggleCollapse: () => void;
  onToggleDark: () => void;
  onSelectView: (view: ViewId) => void;
  onJumpToDay: (dayIndex: number) => void;
  onOpenLab: (labId: string) => void;
  onExport: () => void;
  onImport: (jsonText: string) => void;
}

export function WorkspaceRail({
  data,
  labs,
  progress,
  activeView,
  collapsed,
  dark,
  health,
  onToggleCollapse,
  onToggleDark,
  onSelectView,
  onJumpToDay,
  onOpenLab,
  onExport,
  onImport,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const retryCount = Object.keys(progress.hist).filter((id) => progress.hist[id] === 0 && data.quiz[id]).length;
  const labsPassedCount = labs.filter((l) => progress.labsPassed[l.id]).length;
  const todayIdx = getTodayDayIndex(data);

  const navItems: { id: ViewId; label: string; icon: typeof CalendarDays; badge?: string | number; warn?: boolean }[] = [
    { id: 'plan', label: '冲刺日程', icon: CalendarDays, badge: '12/21–30' },
    { id: 'labs', label: '编程实验室', icon: Code2, badge: `${labsPassedCount}/${labs.length}` },
    { id: 'notes', label: '讲义精读', icon: BookOpen, badge: data.docs.length },
    { id: 'bank', label: '题库检索', icon: Layers, badge: 290 },
    { id: 'exam', label: '模拟考场', icon: FileCheck2, badge: '3卷' },
    { id: 'retry', label: '待复练', icon: RotateCcw, badge: retryCount || undefined, warn: retryCount > 0 },
  ];

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        onImport(String(reader.result || ''));
      } catch {
        alert('导入失败：请选择有效的 JSON 进度备份文件。');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <aside
      className={`ws-rail no-print flex h-full shrink-0 flex-col transition-[width] duration-200 select-none ${
        collapsed ? 'w-[62px]' : 'w-[258px]'
      }`}
    >
      {/* Top Brand Lockup (OpenMAIC Pro Workbench style) */}
      <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-[var(--ws-line-soft)] px-3">
        {!collapsed && (
          <button
            type="button"
            onClick={() => onSelectView('plan')}
            className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-85 cursor-pointer"
          >
            <span className="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-sm">
              <Sparkles className="size-4" />
            </span>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-[14px] font-bold tracking-tight text-[var(--ws-ink)]">
                项目实训
                <span className="rounded-md bg-violet-600/12 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-violet-600 dark:bg-violet-400/15 dark:text-violet-300">
                  LAB
                </span>
              </div>
              <div className="text-[11px] text-[var(--ws-ink-mute)]">备考 · 编译器工作台</div>
            </div>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          title={collapsed ? '展开导航栏' : '收起导航栏'}
          className={`grid size-8 place-items-center rounded-lg text-[var(--ws-ink-mute)] transition-colors hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer ${
            collapsed ? 'mx-auto' : ''
          }`}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
      </div>

      {/* Primary Nav */}
      <nav className="flex flex-col gap-1 p-2" aria-label="主导航">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              title={collapsed ? item.label : undefined}
              className={`group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-violet-600/12 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300'
                  : 'text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)]'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <Icon className={`size-4 shrink-0 ${active ? 'text-violet-600 dark:text-violet-300' : 'text-[var(--ws-ink-mute)] group-hover:text-[var(--ws-ink)]'}`} />
              {!collapsed && (
                <>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                        item.warn
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                          : active
                            ? 'bg-violet-600/15 text-violet-700 dark:text-violet-200'
                            : 'bg-[var(--ws-tint)] text-[var(--ws-ink-mute)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      {/* Learning Order Tree (Days 1–10: Dec 21 - Dec 30) */}
      {!collapsed && (
        <div className="flex-1 overflow-y-auto border-t border-[var(--ws-line-soft)] px-2.5 py-3">
          <div className="mb-2 flex items-center justify-between px-1.5">
            <span className="text-[11px] font-semibold tracking-wider text-[var(--ws-ink-mute)] uppercase">
              十日学习顺序（12/21–30）
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            {data.days.slice(0, 10).map((day) => {
              const run = progress.runs[`d${day.index}`];
              const doneCount = run ? Object.keys(run.g).length : 0;
              const finished = isRunCompleted(run);
              const isToday = day.index === todayIdx;
              return (
                <button
                  key={day.index}
                  type="button"
                  onClick={() => onJumpToDay(day.index)}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] transition-colors cursor-pointer ${
                    isToday
                      ? 'bg-violet-600/10 text-violet-700 dark:bg-violet-400/15 dark:text-violet-200 font-semibold'
                      : 'text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)]'
                  }`}
                >
                  {finished ? (
                    <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
                  ) : (
                    <span
                      className={`grid size-3.5 shrink-0 place-items-center rounded-full text-[9px] font-bold ${
                        isToday
                          ? 'bg-violet-600 text-white'
                          : 'border border-[var(--ws-line)] text-[var(--ws-ink-mute)]'
                      }`}
                    >
                      {day.index + 1}
                    </span>
                  )}
                  <span className="truncate flex-1">
                    <span className="mr-1 opacity-70">{day.dateLabel.replace(' / ', '/')}</span>
                    {day.modules.slice(0, 2).join('+')}
                  </span>
                  {day.labs.length > 0 && (
                    <Terminal
                      className="size-3 shrink-0 text-violet-500/80"
                      aria-label="含编译器实验"
                    />
                  )}
                  <span className="text-[10px] text-[var(--ws-ink-mute)] tabular-nums">
                    {doneCount}/{day.list.length}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 mb-1.5 px-1.5 text-[11px] font-semibold tracking-wider text-[var(--ws-ink-mute)] uppercase">
            编程大题直达
          </div>
          <div className="flex flex-col gap-0.5">
            {[
              { id: 'lab-git-school', label: 'Git 6步推送沙箱 (简1)' },
              { id: 'lab-react-loop', label: 'Python ReAct 循环 (综9)' },
              { id: 'lab-langchain-score', label: 'LangChain 查成绩 (综4)' },
              { id: 'lab-api-sop', label: 'API 改造与分页 (综6)' },
            ].map((item) => {
              const passed = progress.labsPassed[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenLab(item.id)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-[var(--ws-ink-soft)] transition-colors hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
                >
                  <span
                    className={`size-1.5 shrink-0 rounded-full ${
                      passed ? 'bg-emerald-500' : 'bg-violet-500/60'
                    }`}
                  />
                  <span className="truncate flex-1">{item.label}</span>
                  {passed && <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">已通</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Utilities (OpenMAIC Rail Footer) */}
      <div className="mt-auto border-t border-[var(--ws-line-soft)] p-2">
        {!collapsed && (
          <div className="mb-2 flex items-center gap-2 rounded-lg bg-[var(--ws-tint)] px-2.5 py-1.5 text-[11px] text-[var(--ws-ink-mute)]">
            <span
              className={`size-2 shrink-0 rounded-full ${
                health?.ok ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]' : 'bg-amber-500'
              }`}
            />
            <span className="truncate">
              {health?.ok ? `${health.python} · Git 就绪` : '本地编译服务检测中…'}
            </span>
          </div>
        )}
        <div className={`flex items-center ${collapsed ? 'flex-col gap-1' : 'justify-between gap-1'}`}>
          <button
            type="button"
            onClick={onToggleDark}
            title={dark ? '切换到浅色模式' : '切换到深色模式'}
            className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[12px] text-[var(--ws-ink-mute)] transition-colors hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            {!collapsed && <span>{dark ? '浅色' : '深色'}</span>}
          </button>
          <button
            type="button"
            onClick={onExport}
            title="导出进度备份 (JSON)"
            className="grid size-8 place-items-center rounded-lg text-[var(--ws-ink-mute)] transition-colors hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            <Download className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            title="导入进度备份 (JSON)"
            className="grid size-8 place-items-center rounded-lg text-[var(--ws-ink-mute)] transition-colors hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            <Upload className="size-3.5" />
          </button>
          <input ref={fileRef} type="file" accept="application/json" onChange={handleFileImport} className="hidden" />
        </div>
      </div>
    </aside>
  );
}
