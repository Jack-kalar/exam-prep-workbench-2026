import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  GripHorizontal,
  KeyRound,
  Maximize2,
  Minimize2,
  Minus,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { ExamData } from '../types';
import {
  buildContextSystemPrompt,
  hydrateDeepSeekConfig,
  loadDeepSeekConfigLocal,
  loadTutorChatsCache,
  saveDeepSeekConfig,
  saveTutorChatsCache,
  streamDeepSeekChat,
  type AssistantPageContext,
  type DeepSeekConfig,
  type TutorChatMessage,
} from '../lib/deepseekClient';

interface Props {
  open: boolean;
  data: ExamData;
  context: AssistantPageContext;
  onOpenChange: (open: boolean) => void;
}

type WindowSizeMode = 'compact' | 'large' | 'fullscreen';

interface MascotPosState {
  x: number;
  y: number;
  docked: 'left' | 'right' | null;
}

const MODEL_PRESETS = ['deepseek-chat', 'deepseek-reasoner', 'deepseek-v4.1-flash'];
const POS_STORAGE_KEY = 'exam-workbench-mascot-pos-v1';
const MASCOT_SIZE = 58;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getDefaultMascotPos(): MascotPosState {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const h = typeof window !== 'undefined' ? window.innerHeight : 800;
  const isMobile = w < 768;
  return {
    x: Math.max(12, w - MASCOT_SIZE - (isMobile ? 12 : 22)),
    y: Math.max(64, h - MASCOT_SIZE - (isMobile ? 104 : 36)),
    docked: null,
  };
}

function loadMascotPos(): MascotPosState {
  const fallback = getDefaultMascotPos();
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<MascotPosState>;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const bottomSafe = w < 768 ? 96 : 36;
    const x = typeof parsed.x === 'number' ? clamp(parsed.x, 8, Math.max(8, w - MASCOT_SIZE - 8)) : fallback.x;
    const y = typeof parsed.y === 'number' ? clamp(parsed.y, 56, Math.max(56, h - MASCOT_SIZE - bottomSafe)) : fallback.y;
    const docked = parsed.docked === 'left' || parsed.docked === 'right' ? parsed.docked : null;
    return { x, y, docked };
  } catch {
    return fallback;
  }
}

function saveMascotPos(pos: MascotPosState): void {
  try {
    localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    /* ignore */
  }
}

/** Cute custom SVG cartoon AI study companion ("小伴") — pure sRGB hex for 100% mobile compat */
function MascotSvg({ thinking, peeking }: { thinking?: boolean; peeking?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const bodyGradId = `xbBody-${uid}`;
  const visorGradId = `xbVisor-${uid}`;
  return (
    <svg viewBox="0 0 64 64" className="size-full select-none" aria-hidden="true">
      <defs>
        <linearGradient id={bodyGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id={visorGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e1b4b" />
          <stop offset="100%" stopColor="#312e81" />
        </linearGradient>
      </defs>
      {/* Antenna / graduation sparkle */}
      <line x1="32" y1="12" x2="32" y2="5" stroke="#c4b5fd" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="5" r="3.6" fill={thinking ? '#fbbf24' : '#34d399'} />
      {/* Little cute ear pods */}
      <rect x="4" y="26" width="7" height="14" rx="3.5" fill="#6d28d9" />
      <rect x="53" y="26" width="7" height="14" rx="3.5" fill="#6d28d9" />
      {/* Main rounded robot/owl head */}
      <rect x="10" y="12" width="44" height="42" rx="18" fill={`url(#${bodyGradId})`} stroke="#ede9fe" strokeWidth="2" />
      {/* Face visor */}
      <rect x="16" y="22" width="32" height="21" rx="10" fill={`url(#${visorGradId})`} />
      {/* Sparkling eyes */}
      {thinking ? (
        <>
          <circle cx="25" cy="32" r="2.5" fill="#fbbf24" />
          <circle cx="32" cy="32" r="2.5" fill="#34d399" />
          <circle cx="39" cy="32" r="2.5" fill="#38bdf8" />
        </>
      ) : (
        <>
          <circle cx={peeking ? '24' : '25.5'} cy="31" r="3.8" fill="#ffffff" />
          <circle cx={peeking ? '25' : '26.5'} cy="30" r="1.5" fill="#38bdf8" />
          <circle cx={peeking ? '38' : '38.5'} cy="31" r="3.8" fill="#ffffff" />
          <circle cx={peeking ? '39' : '39.5'} cy="30" r="1.5" fill="#38bdf8" />
          {/* Rosy cheeks */}
          <ellipse cx="20.5" cy="36.5" rx="2.6" ry="1.4" fill="#fb7185" opacity="0.7" />
          <ellipse cx="43.5" cy="36.5" rx="2.6" ry="1.4" fill="#fb7185" opacity="0.7" />
          {/* Cute smile */}
          <path d="M28.5 36.8 Q32 39.8 35.5 36.8" fill="none" stroke="#c4b5fd" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {/* Tiny collar badge */}
      <rect x="24" y="50" width="16" height="5" rx="2.5" fill="#ede9fe" opacity="0.85" />
    </svg>
  );
}

function getQuickPromptsForContext(ctx: AssistantPageContext): Array<{ label: string; prompt: string }> {
  if (ctx.view === 'practice') {
    return [
      {
        label: '精讲这题',
        prompt: '请精讲这道题：用通俗的话讲清核心考点、为什么选/填这个答案、易混干扰项怎么排错，并给一句考场记忆口诀。',
      },
      {
        label: '分析我的作答',
        prompt: '请对照官方参考答案和采分点，逐条分析我当前的作答哪里对、哪里有遗漏，并告诉我考场怎么写能拿满分。',
      },
      {
        label: '考场记忆口诀',
        prompt: '把这道题和同模块易混考点压缩成 10 秒能记住的考场口诀与核心关键词。',
      },
      {
        label: '出 1 道变式题',
        prompt: '围绕同一考点出一道换业务场景的考前模拟变式题（只出 1 题，最后用分隔线给出参考答案）。',
      },
    ];
  }
  if (ctx.view === 'labs') {
    return [
      { label: '讲解实验代码逻辑', prompt: '请用通俗语言拆解当前实验的核心代码逻辑与每一块在考场上的采分点。' },
      { label: '检查我代码里的坑', prompt: '请审查我当前编辑器里的代码草稿，指出潜在语法/逻辑错误或考场高频扣分点。' },
      { label: '手写闭卷速记模板', prompt: '请把本实验压缩成考场闭卷手写最简满分模板（标出绝对不能漏写的几行）。' },
    ];
  }
  if (ctx.view === 'notes') {
    return [
      { label: '提炼本篇必背考点', prompt: '请把当前这篇讲义最容易考选择、填空、简答的核心考点按清单提炼出来。' },
      { label: '举通俗例子讲明白', prompt: '请结合校园报修助手/点餐系统等生活例子，把这篇讲义里最抽象的概念讲通俗。' },
      { label: '考我 2 道速测题', prompt: '根据当前这篇讲义立刻出 2 道考场风格小测题考考我（先出题，分隔线后给答案）。' },
    ];
  }
  return [
    { label: '规划今天冲刺重点', prompt: '结合我目前的刷题进度和距离考试的天数，给我安排一个今天最高效的复习顺序。' },
    { label: '易混概念速辨', prompt: '帮我用一张简洁对比表区分本课程最容易混的 4 组概念（如 MCP vs Skills、RAG vs Function Calling、Scrum 角色等）。' },
    { label: '老师 12/28 新调 4 题速记', prompt: '帮我把老师 12/28 最新调整的 4 道填空重点题整理成一句考前必背口诀。' },
  ];
}

export function FloatingAiAssistant({ open, data, context, onOpenChange }: Props) {
  const [config, setConfig] = useState<DeepSeekConfig>(loadDeepSeekConfigLocal);
  const [showSettings, setShowSettings] = useState<boolean>(() => !loadDeepSeekConfigLocal().apiKey);
  const [apiKeyDraft, setApiKeyDraft] = useState<string>(() => loadDeepSeekConfigLocal().apiKey);
  const [baseUrlDraft, setBaseUrlDraft] = useState<string>(() => loadDeepSeekConfigLocal().baseUrl);
  const [modelDraft, setModelDraft] = useState<string>(() => loadDeepSeekConfigLocal().model);
  const [savedToast, setSavedToast] = useState(false);

  const [chatsByKey, setChatsByKey] = useState<Record<string, TutorChatMessage[]>>(loadTutorChatsCache);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Mascot position & edge-dock state
  const [viewportW, setViewportW] = useState<number>(() => (typeof window !== 'undefined' ? window.innerWidth : 1280));
  const [mascotPos, setMascotPos] = useState<MascotPosState>(loadMascotPos);
  const [draggingMascot, setDraggingMascot] = useState(false);
  const mascotDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origDocked: 'left' | 'right' | null;
    moved: boolean;
  } | null>(null);

  // Floating Chat Window size, position & drag-resize state (desktop)
  const [sizeMode, setSizeMode] = useState<WindowSizeMode>('compact');
  const [winRect, setWinRect] = useState<{ x: number; y: number; w: number; h: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const w = Math.min(410, Math.max(330, vw - 24));
    const h = Math.min(580, Math.max(420, vh - 96));
    return { x: Math.max(12, vw - w - 20), y: Math.max(56, vh - h - 20), w, h };
  });
  const winDragRef = useRef<{
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Hydrate DeepSeek config from IndexedDB backup
  useEffect(() => {
    void hydrateDeepSeekConfig().then((hydrated) => {
      if (hydrated.apiKey) {
        setConfig(hydrated);
        setApiKeyDraft(hydrated.apiKey);
        setBaseUrlDraft(hydrated.baseUrl);
        setModelDraft(hydrated.model);
        setShowSettings(false);
      }
    });
  }, []);

  // Clamp mascot and window inside viewport on window resize / mobile rotation
  useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const bottomSafe = vw < 768 ? 96 : 36;
      setViewportW(vw);
      setMascotPos((prev) => ({
        ...prev,
        x: clamp(prev.x, 8, Math.max(8, vw - MASCOT_SIZE - 8)),
        y: clamp(prev.y, 56, Math.max(56, vh - MASCOT_SIZE - bottomSafe)),
      }));
      setWinRect((prev) => {
        const w = Math.min(prev.w, vw - 16);
        const h = Math.min(prev.h, vh - 24);
        return {
          w,
          h,
          x: clamp(prev.x, 8, Math.max(8, vw - w - 8)),
          y: clamp(prev.y, 8, Math.max(8, vh - h - 8)),
        };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Desktop window drag/resize pointer listeners
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = winDragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (drag.mode === 'move') {
        setWinRect((prev) => ({
          ...prev,
          x: clamp(drag.origX + dx, 8, Math.max(8, vw - prev.w - 8)),
          y: clamp(drag.origY + dy, 8, Math.max(8, vh - prev.h - 8)),
        }));
      } else {
        const nextW = clamp(drag.origW + dx, 320, vw - 16);
        const nextH = clamp(drag.origH + dy, 360, vh - 24);
        setWinRect((prev) => ({
          ...prev,
          w: nextW,
          h: nextH,
          x: clamp(prev.x, 8, Math.max(8, vw - nextW - 8)),
          y: clamp(prev.y, 8, Math.max(8, vh - nextH - 8)),
        }));
      }
    };
    const onUp = () => {
      if (winDragRef.current) {
        winDragRef.current = null;
        document.body.style.userSelect = '';
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Esc minimizes floating window back to mascot
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  // Cancel active stream only when closing or switching context key
  useEffect(() => {
    setErrorMsg(null);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      setStreaming(false);
    };
  }, [context.contextKey]);

  const messages = useMemo(
    () => chatsByKey[context.contextKey] || [],
    [chatsByKey, context.contextKey],
  );
  const quickPrompts = useMemo(() => getQuickPromptsForContext(context), [context]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streaming, open]);

  const updateContextMessages = useCallback(
    (targetKey: string, updater: (prev: TutorChatMessage[]) => TutorChatMessage[]) => {
      setChatsByKey((prev) => {
        const nextList = updater(prev[targetKey] || []);
        const nextMap = { ...prev, [targetKey]: nextList };
        saveTutorChatsCache(nextMap);
        return nextMap;
      });
    },
    [],
  );

  const handleSaveConfig = () => {
    const nextCfg: DeepSeekConfig = {
      apiKey: apiKeyDraft.trim(),
      baseUrl: baseUrlDraft.trim().replace(/\/+$/, '') || 'https://api.deepseek.com',
      model: modelDraft.trim() || 'deepseek-chat',
    };
    saveDeepSeekConfig(nextCfg);
    setConfig(nextCfg);
    setSavedToast(true);
    setErrorMsg(null);
    if (nextCfg.apiKey) setShowSettings(false);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const handleSend = useCallback(
    async (promptText?: string) => {
      if (streaming) return;
      const text = (promptText ?? input).trim();
      if (!text) return;

      if (!config.apiKey.trim()) {
        setShowSettings(true);
        setErrorMsg('请先填写你的 DeepSeek API Key（sk-...），保存配置后即可开始讲题。');
        return;
      }

      const targetKey = context.contextKey;
      const userMsg: TutorChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
      };
      const assistantId = `a-${Date.now() + 1}`;
      const placeholder: TutorChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        reasoning: '',
      };

      const historyForApi = [...(chatsByKey[targetKey] || []), userMsg];
      updateContextMessages(targetKey, (prev) => [...prev, userMsg, placeholder]);
      if (promptText === undefined) setInput('');
      setErrorMsg(null);
      setStreaming(true);

      const ctrl = new AbortController();
      abortRef.current = ctrl;

      try {
        const systemPrompt = buildContextSystemPrompt(data, context);
        await streamDeepSeekChat({
          config,
          systemPrompt,
          history: historyForApi,
          signal: ctrl.signal,
          onUpdate: ({ content, reasoning }) => {
            updateContextMessages(targetKey, (prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content, reasoning } : m)),
            );
          },
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          /* stopped by user */
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          setErrorMsg(msg);
          updateContextMessages(targetKey, (prev) =>
            prev.filter((m) => !(m.id === assistantId && !m.content && !m.reasoning)),
          );
        }
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
        setStreaming(false);
      }
    },
    [chatsByKey, config, context, data, input, streaming, updateContextMessages],
  );

  // Mascot Pointer Drag + Edge Snap-to-Hide
  const handleMascotPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-dock-btn="1"]')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore synthetic pointer events */
    }
    mascotDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: mascotPos.docked === 'left' ? 8 : mascotPos.docked === 'right' ? window.innerWidth - MASCOT_SIZE - 8 : mascotPos.x,
      origY: mascotPos.y,
      origDocked: mascotPos.docked,
      moved: false,
    };
  };

  const handleMascotPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = mascotDragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > 6) {
      d.moved = true;
      setDraggingMascot(true);
    }
    if (!d.moved) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bottomSafe = vw < 768 ? 96 : 36;
    const nextY = clamp(d.origY + dy, 52, Math.max(52, vh - MASCOT_SIZE - bottomSafe));
    // While sliding a docked tab vertically along the edge, keep it docked until pulled > 22px away
    if (d.origDocked && Math.abs(dx) < 22) {
      setMascotPos({ x: d.origX, y: nextY, docked: d.origDocked });
      return;
    }
    const nextX = clamp(d.origX + dx, 0, Math.max(0, vw - MASCOT_SIZE));
    setMascotPos({ x: nextX, y: nextY, docked: null });
  };

  const handleMascotPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = mascotDragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    mascotDragRef.current = null;
    setDraggingMascot(false);

    if (!d.moved) {
      // Short click/tap: if docked, undock and open chat; if floating, open chat!
      if (mascotPos.docked) {
        const vw = window.innerWidth;
        const undocked: MascotPosState = {
          x: mascotPos.docked === 'left' ? 14 : Math.max(14, vw - MASCOT_SIZE - 14),
          y: mascotPos.y,
          docked: null,
        };
        setMascotPos(undocked);
        saveMascotPos(undocked);
      }
      onOpenChange(true);
      return;
    }

    // Drag finished: snap to docked side if dragged right onto left/right edge
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bottomSafe = vw < 768 ? 96 : 36;
    const dx = e.clientX - d.startX;
    const curX = clamp(d.origX + dx, 0, Math.max(0, vw - MASCOT_SIZE));
    const curY = clamp(d.origY + (e.clientY - d.startY), 52, Math.max(52, vh - MASCOT_SIZE - bottomSafe));
    let docked: 'left' | 'right' | null = null;
    if (d.origDocked && Math.abs(dx) < 22) docked = d.origDocked;
    else if (curX <= 12) docked = 'left';
    else if (curX >= vw - MASCOT_SIZE - 12) docked = 'right';

    const finalPos: MascotPosState = {
      x: docked === 'left' ? 8 : docked === 'right' ? Math.max(8, vw - MASCOT_SIZE - 8) : curX,
      y: curY,
      docked,
    };
    setMascotPos(finalPos);
    saveMascotPos(finalPos);
  };

  const handleMascotPointerCancel = () => {
    mascotDragRef.current = null;
    setDraggingMascot(false);
  };

  const dockToNearestEdge = (closeWindow = true) => {
    const vw = window.innerWidth;
    const side: 'left' | 'right' = mascotPos.x + MASCOT_SIZE / 2 < vw / 2 ? 'left' : 'right';
    const next: MascotPosState = {
      x: side === 'left' ? 8 : Math.max(8, vw - MASCOT_SIZE - 8),
      y: mascotPos.y,
      docked: side,
    };
    setMascotPos(next);
    saveMascotPos(next);
    if (closeWindow) onOpenChange(false);
  };

  const cycleSizeMode = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 640) {
      setSizeMode((m) => (m === 'fullscreen' ? 'compact' : 'fullscreen'));
      return;
    }
    setSizeMode((prev) => {
      if (prev === 'compact') {
        const w = Math.min(580, vw - 24);
        const h = Math.min(680, vh - 40);
        setWinRect({ x: Math.max(12, vw - w - 20), y: Math.max(20, vh - h - 20), w, h });
        return 'large';
      }
      if (prev === 'large') return 'fullscreen';
      const w = Math.min(410, vw - 24);
      const h = Math.min(560, vh - 60);
      setWinRect({ x: Math.max(12, vw - w - 20), y: Math.max(24, vh - h - 20), w, h });
      return 'compact';
    });
  };

  // --- RENDER MINIMIZED FLOATING CARTOON MASCOT OR DOCKED EDGE TAB ---
  if (!open) {
    if (mascotPos.docked) {
      const isLeft = mascotPos.docked === 'left';
      return (
        <div
          onPointerDown={handleMascotPointerDown}
          onPointerMove={handleMascotPointerMove}
          onPointerUp={handleMascotPointerUp}
          onPointerCancel={handleMascotPointerCancel}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenChange(true);
            }
          }}
          style={{
            top: `${mascotPos.y}px`,
            left: isLeft ? '0px' : undefined,
            right: isLeft ? undefined : '0px',
            touchAction: 'none',
          }}
          title="点击呼出 AI 讲题小助手「小伴」（可上下拖动位置）"
          aria-label="展开 AI 讲题小助手"
          role="button"
          className={`no-print fixed z-40 flex h-[54px] w-[34px] cursor-pointer items-center justify-center border border-violet-500/40 bg-violet-600/95 text-white shadow-lg transition-transform hover:scale-105 ${
            isLeft ? 'rounded-r-2xl border-l-0 pl-0.5' : 'rounded-l-2xl border-r-0 pr-0.5'
          }`}
        >
          <div className="flex flex-col items-center gap-0.5">
            <div className="size-6">
              <MascotSvg peeking thinking={streaming} />
            </div>
            {isLeft ? <ChevronRight className="size-3 opacity-85" /> : <ChevronLeft className="size-3 opacity-85" />}
          </div>
        </div>
      );
    }

    return (
      <div
        onPointerDown={handleMascotPointerDown}
        onPointerMove={handleMascotPointerMove}
        onPointerUp={handleMascotPointerUp}
        onPointerCancel={handleMascotPointerCancel}
        style={{
          left: `${mascotPos.x}px`,
          top: `${mascotPos.y}px`,
          touchAction: 'none',
        }}
        className={`no-print fixed z-40 flex flex-col items-center select-none ${
          draggingMascot ? 'cursor-grabbing scale-105' : 'cursor-grab'
        }`}
      >
        {/* Main Cartoon Mascot Bubble */}
        <div
          role="button"
          aria-label="打开 AI 讲题小助手小伴"
          title="点击打开 AI 讲题小助手「小伴」｜按住可自由拖动，拖到左右边缘可贴边隐藏"
          className="relative grid size-[58px] place-items-center rounded-full border-2 border-violet-300/80 bg-violet-600 p-1 shadow-xl transition-transform hover:scale-105"
        >
          <MascotSvg thinking={streaming} />
          <span className="absolute -top-1 -right-1 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold leading-none text-white shadow-xs">
            AI
          </span>
        </div>

        {/* Tiny Label + 1-Tap Edge-Hide Pill */}
        <div className="mt-1 flex items-center gap-0.5 rounded-full border border-[var(--ws-line)] bg-[var(--ws-raised)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ws-ink-soft)] shadow-sm">
          <span>小伴</span>
          <button
            type="button"
            data-dock-btn="1"
            onClick={(e) => {
              e.stopPropagation();
              dockToNearestEdge(false);
            }}
            title="隐藏到屏幕边缘"
            aria-label="隐藏 AI 助手到边缘"
            className="grid size-4 place-items-center rounded-full text-[var(--ws-ink-mute)] hover:bg-violet-600/15 hover:text-violet-600 cursor-pointer"
          >
            <EyeOff className="size-2.5" />
          </button>
        </div>
      </div>
    );
  }

  // --- RENDER EXPANDED DRAGGABLE / RESIZABLE / FULLSCREEN FLOATING CHAT WINDOW ---
  const isMobile = viewportW < 640;
  const isFullscreen = sizeMode === 'fullscreen';

  const windowStyle: React.CSSProperties | undefined = isFullscreen
    ? undefined
    : isMobile
      ? {
          left: '3vw',
          width: '94vw',
          height: '62vh',
          bottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }
      : {
          left: `${winRect.x}px`,
          top: `${winRect.y}px`,
          width: `${winRect.w}px`,
          height: `${winRect.h}px`,
        };

  return (
    <div
      style={windowStyle}
      className={`no-print fixed z-50 flex flex-col overflow-hidden border border-[var(--ws-line)] bg-[var(--ws-raised)] shadow-2xl ${
        isFullscreen ? 'inset-0 h-[100dvh] w-screen rounded-none border-0' : 'rounded-2xl'
      }`}
    >
      {/* Draggable Header Bar */}
      <div
        onPointerDown={(e) => {
          if (isFullscreen || isMobile) return;
          if ((e.target as HTMLElement).closest('button')) return;
          document.body.style.userSelect = 'none';
          winDragRef.current = {
            mode: 'move',
            startX: e.clientX,
            startY: e.clientY,
            origX: winRect.x,
            origY: winRect.y,
            origW: winRect.w,
            origH: winRect.h,
          };
        }}
        className={`flex shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-line)] bg-violet-600/[0.07] px-3.5 py-2.5 ${
          !isFullscreen && !isMobile ? 'cursor-move select-none' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="size-8 shrink-0">
            <MascotSvg thinking={streaming} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13.5px] font-bold text-[var(--ws-ink)]">
                AI 助教小伴 · {context.badgeTitle}
              </span>
              {!isFullscreen && !isMobile && (
                <GripHorizontal className="hidden sm:inline size-3.5 shrink-0 text-[var(--ws-ink-faint)]" />
              )}
            </div>
            <div className="truncate text-[10.5px] text-[var(--ws-ink-mute)]">
              {config.apiKey
                ? `模型 ${config.model} · 拖顶栏移动 / 右下角缩放`
                : '点设置填写 DeepSeek API Key 与模型名（如 deepseek-v4.1-flash）'}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            title="配置 API Key / 接口地址 / 模型名"
            className={`grid size-7 place-items-center rounded-lg cursor-pointer ${
              showSettings || !config.apiKey
                ? 'bg-violet-600/20 text-violet-700 dark:text-violet-300'
                : 'text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)]'
            }`}
          >
            <Settings2 className="size-3.5" />
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                updateContextMessages(context.contextKey, () => []);
                setErrorMsg(null);
              }}
              title="清空当前对话"
              className="grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={cycleSizeMode}
            title={isFullscreen ? '还原浮窗' : sizeMode === 'large' ? '全屏放大' : '放大窗口'}
            className="grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => dockToNearestEdge(true)}
            title="隐藏到屏幕边缘"
            className="grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            <EyeOff className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onOpenChange(false)}
            title="最小化为卡通悬浮球 (Esc)"
            className="grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
          >
            <Minus className="size-4" />
          </button>
        </div>
      </div>

      {/* Inline DeepSeek API Config Panel */}
      {showSettings && (
        <div className="shrink-0 space-y-2.5 border-b border-[var(--ws-line)] bg-violet-600/[0.06] px-4 py-3 text-[12px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-violet-700 dark:text-violet-300">
              <KeyRound className="size-3.5" /> 配置 DeepSeek API（仅存本机浏览器）
            </div>
            {config.apiKey && (
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="text-[11px] text-[var(--ws-ink-mute)] hover:underline cursor-pointer"
              >
                收起
              </button>
            )}
          </div>

          <div className="space-y-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[var(--ws-ink-soft)]">API Key</label>
              <input
                type="password"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder="粘贴你的 API Key（sk-...）"
                className="w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3 py-1.5 font-mono text-[12px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--ws-ink-soft)]">接口地址 (Base URL)</label>
                <input
                  type="text"
                  value={baseUrlDraft}
                  onChange={(e) => setBaseUrlDraft(e.target.value)}
                  placeholder="https://api.deepseek.com"
                  className="w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--ws-ink-soft)]">模型名称 (Model ID)</label>
                <input
                  type="text"
                  value={modelDraft}
                  onChange={(e) => setModelDraft(e.target.value)}
                  placeholder="例如 deepseek-v4.1-flash"
                  className="w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1">
                {MODEL_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModelDraft(m)}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] cursor-pointer ${
                      modelDraft === m
                        ? 'border-violet-500 bg-violet-600/15 font-semibold text-violet-700 dark:text-violet-300'
                        : 'border-[var(--ws-line)] bg-[var(--ws-raised)] text-[var(--ws-ink-mute)] hover:border-violet-400'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSaveConfig}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-4 text-[12px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
              >
                {savedToast ? <Check className="size-3.5" /> : null}
                {savedToast ? '已保存' : '保存配置'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Context-Aware Quick Prompt Chips */}
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--ws-line-soft)] px-3.5 py-2">
        {quickPrompts.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={streaming}
            onClick={() => void handleSend(item.prompt)}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-violet-500/30 bg-violet-600/10 px-2.5 py-1 text-[11.5px] font-semibold text-violet-700 transition-colors hover:bg-violet-600/20 disabled:opacity-50 dark:text-violet-300 cursor-pointer"
          >
            <Sparkles className="size-3 shrink-0" />
            {item.label}
          </button>
        ))}
      </div>

      {/* Chat Messages Area */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3.5">
        {messages.length === 0 ? (
          <div className="rounded-2xl border border-[var(--ws-line)] bg-[var(--ws-tint)] p-3.5 text-[12.5px] leading-relaxed text-[var(--ws-ink-soft)]">
            <div className="font-bold text-[var(--ws-ink)]">嗨！我是你的备考小助教「小伴」👋</div>
            <p className="mt-1 line-clamp-2 text-[12px] text-[var(--ws-ink-mute)]">
              当前感知上下文：<strong>{context.badgeTitle}</strong> — {context.summaryText}
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[11.5px] text-[var(--ws-ink-mute)]">
              <li>在刷题页会自动读取当前题目、你的作答、参考答案和老师勘误；在讲义/实验页会自动读取讲义与你的代码。</li>
              <li>可直接点上方快捷按钮，或把窗口放大/全屏阅读，不用时点右上角「眼睛」即可藏到屏幕边缘。</li>
            </ul>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
              {m.role === 'user' ? (
                <div className="max-w-[88%] rounded-2xl bg-violet-600 px-3.5 py-2 text-[13px] leading-relaxed text-white shadow-xs">
                  {m.content}
                </div>
              ) : (
                <div className="w-full rounded-2xl border border-[var(--ws-line)] bg-[var(--ws-surface)] px-3.5 py-2.5 text-[13px] shadow-xs">
                  {m.reasoning && (
                    <details className="mb-2 rounded-xl border border-[var(--ws-line-soft)] bg-[var(--ws-tint)] px-2.5 py-1.5 text-[11.5px] text-[var(--ws-ink-mute)]">
                      <summary className="cursor-pointer select-none font-semibold">深度思考过程</summary>
                      <div className="mt-1 whitespace-pre-wrap leading-relaxed">{m.reasoning}</div>
                    </details>
                  )}
                  {m.content ? (
                    <div
                      className="maic-prose text-[13.5px] leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: marked.parse(m.content) as string }}
                    />
                  ) : (
                    <div className="text-[12px] text-[var(--ws-ink-mute)]">小伴正在思考并组织讲解…</div>
                  )}
                </div>
              )}
            </div>
          ))
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] font-medium text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Bottom Input Area + Desktop Corner Resize Grip */}
      <div
        className="relative shrink-0 border-t border-[var(--ws-line)] bg-[var(--ws-raised)] px-3 py-2.5"
        style={{ paddingBottom: isFullscreen ? 'max(0.625rem, env(safe-area-inset-bottom))' : undefined }}
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              context.view === 'practice'
                ? '针对这道题追问（如：为什么不能选 B？给我举个例子…）'
                : '向小伴提问任何考点、代码或复习问题…'
            }
            className="min-w-0 flex-1 resize-none rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] px-3 py-1.5 text-[13px] leading-snug text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
          />
          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-rose-600 px-3 text-[12px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              <Square className="size-3.5 fill-current" /> 停止
            </button>
          ) : (
            <button
              type="button"
              disabled={!input.trim()}
              onClick={() => void handleSend()}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-3.5 text-[12px] font-semibold text-white hover:bg-violet-700 disabled:opacity-45 cursor-pointer"
            >
              <Send className="size-3.5" /> 发送
            </button>
          )}
        </div>

        {/* Desktop Bottom-Right Corner Resize Handle */}
        {!isFullscreen && !isMobile && (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              document.body.style.userSelect = 'none';
              winDragRef.current = {
                mode: 'resize',
                startX: e.clientX,
                startY: e.clientY,
                origX: winRect.x,
                origY: winRect.y,
                origW: winRect.w,
                origH: winRect.h,
              };
            }}
            title="按住拖拽缩放窗口大小"
            className="absolute right-0.5 bottom-0.5 size-4 cursor-nwse-resize opacity-55 hover:opacity-100"
          >
            <svg viewBox="0 0 12 12" className="size-full text-[var(--ws-ink-mute)]">
              <path d="M11 3L3 11M11 7L7 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
