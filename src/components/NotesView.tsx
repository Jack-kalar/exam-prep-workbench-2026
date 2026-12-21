import { useEffect, useMemo, useRef } from 'react';
import { marked } from 'marked';
import { ArrowUp, BookOpen, Code2, Play } from 'lucide-react';
import type { ExamData } from '../types';
import { enhanceMarkdownCodeBlocks, handleMarkdownLinkClick } from '../lib/markdownHelpers';

interface Props {
  data: ExamData;
  activeDocIndex: number;
  onSelectDoc: (idx: number) => void;
  onSendCodeToLab: (code: string, labId?: string) => void;
  onStartModulePractice: (runKey: string) => void;
  onGoPlan: () => void;
  onScrollTop: () => void;
}

export function NotesView({
  data,
  activeDocIndex,
  onSelectDoc,
  onSendCodeToLab,
  onStartModulePractice,
  onGoPlan,
  onScrollTop,
}: Props) {
  const doc = data.docs[activeDocIndex] || data.docs[0];
  const articleRef = useRef<HTMLElement>(null);

  const { html, toc } = useMemo(() => {
    const headings: { id: string; label: string; modKey?: string }[] = [];
    const renderer = new marked.Renderer();
    renderer.heading = ({ tokens, depth }) => {
      const text = tokens.map((t) => ('text' in t ? t.text : t.raw)).join('');
      if (depth === 2) {
        const modMatch = text.match(/^(S\d+|A\d+)/);
        const zMatch = text.match(/^第\s*(\d+)\s*题/);
        const id = modMatch ? `sec-${modMatch[1]}` : zMatch ? `sec-Z${zMatch[1]}` : `h-${headings.length}`;
        const label = modMatch ? modMatch[1] : zMatch ? `综 ${zMatch[1]}` : text.slice(0, 12);
        const modKey = modMatch ? modMatch[1] : zMatch ? 'Z' : undefined;
        headings.push({ id, label, modKey });
        return `<h2 id="${id}">${text}</h2>`;
      }
      return `<h${depth}>${text}</h${depth}>`;
    };
    const rendered = marked.parse(doc.markdown, { renderer, gfm: true, breaks: false }) as string;
    return { html: rendered, toc: headings };
  }, [doc]);

  useEffect(() => {
    enhanceMarkdownCodeBlocks(articleRef.current, (code, labId) => onSendCodeToLab(code, labId));
  }, [html, onSendCodeToLab]);

  return (
    <div className="relative mx-auto max-w-[1040px] space-y-4 p-4 sm:p-6">
      {/* Doc Switcher Tabs (ordered 00 -> 04) */}
      <div className="flex flex-wrap gap-2">
        {data.docs.map((d, idx) => {
          const active = idx === activeDocIndex;
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => onSelectDoc(idx)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13px] font-semibold transition-all cursor-pointer ${
                active
                  ? 'border-violet-500 bg-violet-600 text-white shadow-sm'
                  : 'border-[var(--ws-line)] bg-[var(--ws-surface)] text-[var(--ws-ink-soft)] hover:border-violet-400/50 hover:text-[var(--ws-ink)]'
              }`}
            >
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                  active ? 'bg-white/20 text-white' : 'bg-[var(--ws-tint)] text-[var(--ws-ink-mute)]'
                }`}
              >
                {d.code}
              </span>
              <span>{d.name}</span>
            </button>
          );
        })}
      </div>

      {/* Subtitle + In-Page TOC Pills */}
      <div className="ws-card rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] text-[var(--ws-ink-mute)]">
            <BookOpen className="size-4 shrink-0 text-violet-600 dark:text-violet-400" />
            <span>{doc.subtitle}</span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-600/10 px-2.5 py-0.5 text-[11.5px] font-medium text-violet-700 dark:text-violet-300">
            <Code2 className="size-3.5" /> 文中代码块可一键载入编译器运行
          </span>
        </div>

        {toc.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--ws-line-soft)] pt-3">
            {toc.map((item) => (
              <div key={item.id} className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)]">
                <button
                  type="button"
                  onClick={() => document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="px-2.5 py-1 text-[12px] font-medium text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
                >
                  {item.label}
                </button>
                {item.modKey && data.modules[item.modKey] && (
                  <button
                    type="button"
                    onClick={() => onStartModulePractice(`m${item.modKey}`)}
                    title={`直接刷 ${item.label} 原题`}
                    className="border-l border-[var(--ws-line)] bg-violet-600/8 px-1.5 py-1 text-violet-600 hover:bg-violet-600/18 dark:text-violet-300 cursor-pointer"
                  >
                    <Play className="size-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rendered Markdown Article with internal .md link interception */}
      <article
        ref={articleRef}
        onClick={(e) =>
          handleMarkdownLinkClick(e, {
            onOpenDoc: onSelectDoc,
            onStartRun: onStartModulePractice,
            onGoPlan: onGoPlan,
          })
        }
        className="ws-card-elevated maic-prose rounded-2xl p-6 sm:p-8"
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {/* Floating Scroll-to-Top Pill */}
      <div className="sticky bottom-4 flex justify-end pointer-events-none">
        <button
          type="button"
          onClick={onScrollTop}
          className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-[var(--ws-line)] bg-[var(--ws-raised)]/95 px-3.5 py-2 text-[12px] font-semibold text-[var(--ws-ink-soft)] shadow-lg backdrop-blur hover:border-violet-400 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
        >
          <ArrowUp className="size-3.5" /> 回到顶部
        </button>
      </div>
    </div>
  );
}
