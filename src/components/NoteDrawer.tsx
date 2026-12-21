import { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import { BookOpen, ExternalLink, Maximize2, Minimize2, X } from 'lucide-react';
import type { ExamData } from '../types';
import { extractMarkdownSection } from '../lib/examHelpers';
import { enhanceMarkdownCodeBlocks, handleMarkdownLinkClick } from '../lib/markdownHelpers';

interface Props {
  data: ExamData;
  sectionKey: string | null;
  onClose: () => void;
  onOpenFullDoc: (docIndex: number) => void;
  onSendCodeToLab: (code: string, labId: string) => void;
  onStartRun: (runKey: string) => void;
  onGoPlan: () => void;
}

export function NoteDrawer({
  data,
  sectionKey,
  onClose,
  onOpenFullDoc,
  onSendCodeToLab,
  onStartRun,
  onGoPlan,
}: Props) {
  const [fullscreen, setFullscreen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  const docIndex = useMemo(() => {
    if (!sectionKey) return 0;
    if (sectionKey.startsWith('S')) return 1;
    if (sectionKey.startsWith('A')) return 2;
    if (sectionKey.startsWith('Z')) return 3;
    return 0;
  }, [sectionKey]);

  const section = useMemo(() => {
    if (!sectionKey) return null;
    return extractMarkdownSection(data, sectionKey);
  }, [data, sectionKey]);

  const html = useMemo(() => {
    if (!section) return '';
    return marked.parse(section.markdown, { gfm: true }) as string;
  }, [section]);

  // Close cleanly on Escape key
  useEffect(() => {
    if (!sectionKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sectionKey, onClose]);

  // Reset scroll & attach Copy + Run buttons inside the drawer
  useEffect(() => {
    if (!sectionKey || !bodyRef.current) return;
    bodyRef.current.scrollTop = 0;
    enhanceMarkdownCodeBlocks(bodyRef.current, (code, labId) => {
      onClose();
      onSendCodeToLab(code, labId);
    });
  }, [sectionKey, html, onClose, onSendCodeToLab]);

  if (!sectionKey || !section) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`回看讲义 ${section.title}`}
    >
      <div
        className={`flex h-full flex-col border-l border-[var(--ws-line)] bg-[var(--ws-raised)] shadow-2xl transition-[width,max-width] duration-200 ${
          fullscreen ? 'w-full max-w-none border-l-0' : 'w-full max-w-[720px]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-line)] bg-[var(--ws-rail)] px-5 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <BookOpen className="size-4 shrink-0 text-violet-600 dark:text-violet-400" />
            <h3 className="truncate text-[15px] font-bold text-[var(--ws-ink)]">回看讲义 · {section.title}</h3>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullDoc(docIndex);
              }}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 text-[12px] font-medium text-[var(--ws-ink-soft)] hover:border-violet-400 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
            >
              <ExternalLink className="size-3.5" /> 完整讲义页
            </button>
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              title={fullscreen ? '退出全屏（还原侧栏）' : '全屏阅读讲义'}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-violet-500/35 bg-violet-600/10 px-2.5 text-[12px] font-semibold text-violet-700 hover:bg-violet-600/18 dark:text-violet-300 cursor-pointer"
            >
              {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              {fullscreen ? '还原侧栏' : '全屏阅读'}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="关闭讲义（Esc）"
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 text-[12px] font-medium text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] cursor-pointer"
            >
              回到原题 <X className="size-3.5" />
            </button>
          </div>
        </div>

        <div
          ref={bodyRef}
          onClick={(e) =>
            handleMarkdownLinkClick(e, {
              onOpenDoc: (idx) => {
                onClose();
                onOpenFullDoc(idx);
              },
              onStartRun: (key) => {
                onClose();
                onStartRun(key);
              },
              onGoPlan: () => {
                onClose();
                onGoPlan();
              },
            })
          }
          className="flex-1 overflow-y-auto px-6 py-6 sm:px-8"
        >
          <article
            className={`maic-prose ${fullscreen ? 'mx-auto max-w-[960px]' : ''}`}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </div>
    </div>
  );
}
