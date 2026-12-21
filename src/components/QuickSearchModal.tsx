import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Code2, Search, X } from 'lucide-react';
import type { ExamData, LabDefinition } from '../types';
import { normalizeSearch, questionTitle } from '../lib/examHelpers';

interface Props {
  open: boolean;
  data: ExamData;
  labs: LabDefinition[];
  onClose: () => void;
  onOpenQuestion: (qid: string) => void;
  onOpenLab: (labId: string) => void;
  onOpenDoc: (idx: number) => void;
}

type FlatItem =
  | { kind: 'lab'; id: string; label: string; sub: string }
  | { kind: 'q'; id: string; label: string; sub: string }
  | { kind: 'doc'; idx: number; id: string; label: string; sub: string };

export function QuickSearchModal({
  open,
  data,
  labs,
  onClose,
  onOpenQuestion,
  onOpenLab,
  onOpenDoc,
}: Props) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const flatItems = useMemo<FlatItem[]>(() => {
    const w = normalizeSearch(query);
    if (!w) {
      return [
        ...labs.slice(0, 4).map((l): FlatItem => ({ kind: 'lab', id: l.id, label: l.shortTitle, sub: l.badge })),
        ...['Z4', 'Z9', 'V6', 'V17', 'SJ1', 'SC22']
          .map((id) => data.quiz[id])
          .filter(Boolean)
          .map((q): FlatItem => ({ kind: 'q', id: q.id, label: questionTitle(q), sub: q.q })),
        ...data.docs.map((d, idx): FlatItem => ({ kind: 'doc', idx, id: d.id, label: d.name, sub: d.subtitle })),
      ];
    }

    const matchedLabs = labs
      .filter((l) => normalizeSearch(`${l.title} ${l.badge} ${l.summary}`).includes(w))
      .map((l): FlatItem => ({ kind: 'lab', id: l.id, label: l.shortTitle, sub: l.badge }));

    const matchedQuestions = Object.values(data.quiz)
      .filter((q) => {
        const nt = normalizeSearch(questionTitle(q));
        const nb = normalizeSearch(`${q.q} ${(q.opts || []).join(' ')}`);
        return nt.includes(w) || nb.includes(w) || q.id.toLowerCase() === w;
      })
      .slice(0, 14)
      .map((q): FlatItem => ({ kind: 'q', id: q.id, label: questionTitle(q), sub: q.q }));

    const matchedDocs = data.docs
      .map((d, idx) => ({ d, idx }))
      .filter(({ d }) => normalizeSearch(`${d.name} ${d.subtitle}`).includes(w))
      .map(({ d, idx }): FlatItem => ({ kind: 'doc', idx, id: d.id, label: d.name, sub: d.subtitle }));

    return [...matchedLabs, ...matchedQuestions, ...matchedDocs];
  }, [query, data, labs]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const activate = (item: FlatItem) => {
    if (item.kind === 'lab') onOpenLab(item.id);
    else if (item.kind === 'q') onOpenQuestion(item.id);
    else onOpenDoc(item.idx);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 p-4 pt-[12vh] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] overflow-hidden rounded-2xl border border-[var(--ws-line)] bg-[var(--ws-raised)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--ws-line)] px-4 py-3">
          <Search className="size-4 text-violet-500" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown' && flatItems.length) {
                e.preventDefault();
                setActiveIndex((i) => (i + 1) % flatItems.length);
              } else if (e.key === 'ArrowUp' && flatItems.length) {
                e.preventDefault();
                setActiveIndex((i) => (i - 1 + flatItems.length) % flatItems.length);
              } else if (e.key === 'Enter' && flatItems[activeIndex]) {
                e.preventDefault();
                activate(flatItems[activeIndex]);
              }
            }}
            placeholder="快速跳转：搜题号（综9、软件简1、V17）、实验或知识点（↑↓选择，Enter打开）…"
            className="flex-1 bg-transparent text-[14px] text-[var(--ws-ink)] placeholder:text-[var(--ws-ink-faint)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2.5 space-y-1">
          {flatItems.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[var(--ws-ink-mute)]">没有匹配到题目、实验或讲义。</div>
          ) : (
            flatItems.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => activate(item)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] transition-colors cursor-pointer ${
                    selected ? 'bg-violet-600/12 text-[var(--ws-ink)]' : 'hover:bg-violet-500/8'
                  }`}
                >
                  {item.kind === 'lab' && <Code2 className="size-4 shrink-0 text-violet-500" />}
                  {item.kind === 'doc' && <BookOpen className="size-4 shrink-0 text-emerald-500" />}
                  {item.kind === 'q' && (
                    <span className="shrink-0 rounded-md bg-violet-600/12 px-1.5 py-0.5 text-[11.5px] font-semibold text-violet-700 dark:text-violet-300">
                      {item.label}
                    </span>
                  )}
                  {item.kind !== 'q' && <span className="shrink-0 font-semibold text-[var(--ws-ink)]">{item.label}</span>}
                  <span className="truncate text-[12.5px] text-[var(--ws-ink-mute)]">{item.sub}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
