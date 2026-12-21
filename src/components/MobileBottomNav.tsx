import { BookOpen, CalendarDays, Code2, Layers, RotateCcw } from 'lucide-react';
import type { ViewId } from '../types';

interface Props {
  activeView: ViewId;
  retryCount: number;
  onSelectView: (view: ViewId) => void;
}

export function MobileBottomNav({ activeView, retryCount, onSelectView }: Props) {
  const items: { id: ViewId; label: string; icon: typeof CalendarDays; badge?: number }[] = [
    { id: 'plan', label: '日程', icon: CalendarDays },
    { id: 'labs', label: '实验', icon: Code2 },
    { id: 'notes', label: '讲义', icon: BookOpen },
    { id: 'bank', label: '题库', icon: Layers },
    { id: 'retry', label: '复练', icon: RotateCcw, badge: retryCount || undefined },
  ];

  return (
    <nav
      aria-label="移动端底部导航"
      className="no-print flex h-[58px] shrink-0 items-center justify-around border-t border-[var(--ws-line)] bg-[var(--ws-rail)] px-1 backdrop-blur-md md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectView(item.id)}
            className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
              active ? 'text-violet-600 dark:text-violet-300' : 'text-[var(--ws-ink-mute)]'
            }`}
          >
            <span className="relative">
              <Icon className="size-5" />
              {item.badge !== undefined && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] rounded-full bg-amber-500 px-1 text-center text-[9.5px] font-bold leading-4 text-white">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </span>
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
