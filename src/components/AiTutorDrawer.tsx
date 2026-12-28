import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import {
  Bot,
  Check,
  KeyRound,
  Maximize2,
  Minimize2,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { ExamData, PracticeRun, QuizItem } from '../types';
import { questionTitle, TYPE_NAMES } from '../lib/examHelpers';
import {
  buildQuestionTutorSystemPrompt,
  hydrateDeepSeekConfig,
  loadDeepSeekConfigLocal,
  loadTutorChatsCache,
  saveDeepSeekConfig,
  saveTutorChatsCache,
  streamDeepSeekChat,
  type DeepSeekConfig,
  type TutorChatMessage,
} from '../lib/deepseekClient';

interface Props {
  open: boolean;
  data: ExamData;
  question: QuizItem | null;
  run: PracticeRun | null;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  {
    label: '精讲这题',
    prompt: '请精讲这道题：用通俗的话讲清核心考点、为什么选/填这个答案、易混干扰项怎么排错，并给一句考场记忆口诀。',
  },
  {
    label: '分析我的作答',
    prompt: '请对照官方参考答案和采分点，逐条分析我当前的作答哪里对、哪里有遗漏或易踩坑，并告诉我考场怎么改写能拿满分。',
  },
  {
    label: '考场记忆口诀',
    prompt: '请把这道题和同模块的易混考点压缩成 10 秒能记住的考场口诀 + 核心关键词清单。',
  },
  {
    label: '出 1 道变式题',
    prompt: '请围绕同一考点出一道换业务场景的考前模拟变式题（只出 1 题，最后用分隔线给出参考答案与采分点）。',
  },
];

const MODEL_PRESETS = ['deepseek-chat', 'deepseek-reasoner', 'deepseek-v4.1-flash'];

export function AiTutorDrawer({ open, data, question, run, onClose }: Props) {
  const [config, setConfig] = useState<DeepSeekConfig>(loadDeepSeekConfigLocal);
  const [showSettings, setShowSettings] = useState<boolean>(() => !loadDeepSeekConfigLocal().apiKey);
  const [apiKeyDraft, setApiKeyDraft] = useState<string>(() => loadDeepSeekConfigLocal().apiKey);
  const [baseUrlDraft, setBaseUrlDraft] = useState<string>(() => loadDeepSeekConfigLocal().baseUrl);
  const [modelDraft, setModelDraft] = useState<string>(() => loadDeepSeekConfigLocal().model);
  const [savedToast, setSavedToast] = useState(false);

  const [chatsByQid, setChatsByQid] = useState<Record<string, TutorChatMessage[]>>(loadTutorChatsCache);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Hydrate DeepSeek config from IndexedDB backup if localStorage was cleared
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

  // Esc key closes drawer
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Stop active stream if switching question or closing drawer
  useEffect(() => {
    setErrorMsg(null);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      setStreaming(false);
    };
  }, [question?.id, open]);

  const qid = question?.id || '';
  const messages = useMemo(() => (qid ? chatsByQid[qid] || [] : []), [chatsByQid, qid]);

  // Auto-scroll to bottom on new tokens
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, streaming]);

  const updateQuestionMessages = useCallback(
    (targetQid: string, updater: (prev: TutorChatMessage[]) => TutorChatMessage[]) => {
      setChatsByQid((prev) => {
        const nextList = updater(prev[targetQid] || []);
        const nextMap = { ...prev, [targetQid]: nextList };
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
      if (!question || !run || streaming) return;
      const text = (promptText ?? input).trim();
      if (!text) return;

      if (!config.apiKey.trim()) {
        setShowSettings(true);
        setErrorMsg('请先填写你的 DeepSeek API Key（sk-...），保存后即可开始讲题。');
        return;
      }

      const targetQid = question.id;
      const userMsg: TutorChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
      };
      const assistantId = `a-${Date.now() + 1}`;
      const assistantPlaceholder: TutorChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        reasoning: '',
      };

      const historyForApi = [...(chatsByQid[targetQid] || []), userMsg];
      updateQuestionMessages(targetQid, (prev) => [...prev, userMsg, assistantPlaceholder]);
      if (promptText === undefined) setInput('');
      setErrorMsg(null);
      setStreaming(true);

      const ctrl = new AbortController();
      abortRef.current = ctrl;

      try {
        const hideAnswer = Boolean(run.exam && !run.sub);
        const systemPrompt = buildQuestionTutorSystemPrompt(data, question, run, hideAnswer);

        await streamDeepSeekChat({
          config,
          systemPrompt,
          history: historyForApi,
          signal: ctrl.signal,
          onUpdate: ({ content, reasoning }) => {
            updateQuestionMessages(targetQid, (prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content, reasoning } : m)),
            );
          },
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          /* user stopped generation */
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          setErrorMsg(msg);
          updateQuestionMessages(targetQid, (prev) =>
            prev.filter((m) => !(m.id === assistantId && !m.content && !m.reasoning)),
          );
        }
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
        setStreaming(false);
      }
    },
    [chatsByQid, config, data, input, question, run, streaming, updateQuestionMessages],
  );

  if (!open || !question || !run) return null;

  const hideAnswerInExam = Boolean(run.exam && !run.sub);
  const title = hideAnswerInExam ? `${TYPE_NAMES[question.t]}题（模拟考中）` : questionTitle(question);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className={`flex h-full flex-col border-l border-[var(--ws-line)] bg-[var(--ws-raised)] shadow-2xl transition-[width,max-width] duration-200 ${
          fullscreen ? 'w-screen max-w-none' : 'w-full max-w-[540px]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-line)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="ws-brand-badge grid size-7 shrink-0 place-items-center rounded-lg text-white">
              <Bot className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[14px] font-bold text-[var(--ws-ink)]">
                DeepSeek 讲题助教 · {title}
              </div>
              <div className="truncate text-[11px] text-[var(--ws-ink-mute)]">
                {config.apiKey
                  ? `模型 ${config.model} · 每题独立对话`
                  : '请点右上角配置 API Key、接口地址与模型名（仅存本机）'}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              title="配置 API Key / 模型名 / 接口地址"
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11.5px] font-semibold cursor-pointer ${
                showSettings || !config.apiKey
                  ? 'bg-violet-600/15 text-violet-700 dark:text-violet-300'
                  : 'text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)]'
              }`}
            >
              <Settings2 className="size-3.5" />
              <span className="hidden sm:inline">配置</span>
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  updateQuestionMessages(qid, () => []);
                  setErrorMsg(null);
                }}
                title="清空本题对话"
                className="grid size-8 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="size-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              title={fullscreen ? '退出全屏' : '全屏阅读'}
              className="hidden sm:grid size-8 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
            >
              {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              title="关闭 (Esc)"
              className="grid size-8 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-[var(--ws-ink)] cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Inline DeepSeek API Key Setup Panel */}
        {showSettings && (
          <div className="shrink-0 space-y-3 border-b border-[var(--ws-line)] bg-violet-600/[0.06] px-4 py-3.5 text-[12.5px]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-bold text-violet-700 dark:text-violet-300">
                <KeyRound className="size-4" /> 配置你的 DeepSeek API Key
              </div>
              {config.apiKey && (
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="text-[11.5px] text-[var(--ws-ink-mute)] hover:underline cursor-pointer"
                >
                  收起
                </button>
              )}
            </div>
            <p className="text-[11.5px] leading-relaxed text-[var(--ws-ink-mute)]">
              支持 DeepSeek 官方或任意 OpenAI 兼容接口（如 <strong>v4.1-flash</strong> 等自定义模型名）。密钥仅保存在本机浏览器，直连你的接口地址。
            </p>
            <div className="space-y-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--ws-ink-soft)]">API Key</label>
                <input
                  type="password"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder="粘贴你的 API Key（sk-...）"
                  className="w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3 py-2 font-mono text-[12.5px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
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
                    className="w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3 py-1.5 font-mono text-[11.5px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--ws-ink-soft)]">模型名称 (Model ID)</label>
                  <input
                    type="text"
                    value={modelDraft}
                    onChange={(e) => setModelDraft(e.target.value)}
                    placeholder="例如 deepseek-v4.1-flash"
                    className="w-full rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3 py-1.5 font-mono text-[11.5px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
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

        {/* Quick One-Tap Tutor Prompts */}
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--ws-line-soft)] px-4 py-2.5">
          {QUICK_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={streaming}
              onClick={() => void handleSend(item.prompt)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-violet-500/30 bg-violet-600/10 px-3 py-1 text-[12px] font-semibold text-violet-700 transition-colors hover:bg-violet-600/20 disabled:opacity-50 dark:text-violet-300 cursor-pointer"
            >
              <Sparkles className="size-3 shrink-0" />
              {item.label}
            </button>
          ))}
        </div>

        {/* Chat Messages Scroll Area */}
        <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="rounded-2xl border border-[var(--ws-line)] bg-[var(--ws-tint)] p-4 text-[13px] leading-relaxed text-[var(--ws-ink-soft)]">
              <div className="font-bold text-[var(--ws-ink)]">已自动载入本题上下文：</div>
              <p className="mt-1 line-clamp-2 text-[12.5px] text-[var(--ws-ink-mute)]">{question.q}</p>
              <ul className="mt-2.5 list-disc space-y-1 pl-4 text-[12px] text-[var(--ws-ink-mute)]">
                <li>已自动携带本题题干、你的作答、官方参考答案、老师最新勘误提示及对应模块讲义。</li>
                <li>直接点上方 <strong>「精讲这题」</strong> 或 <strong>「分析我的作答」</strong>，或在下方输入任何追问即可开始一对一讲解。</li>
              </ul>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                {m.role === 'user' ? (
                  <div className="max-w-[88%] rounded-2xl bg-violet-600 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-white shadow-xs">
                    {m.content}
                  </div>
                ) : (
                  <div className="w-full rounded-2xl border border-[var(--ws-line)] bg-[var(--ws-surface)] px-4 py-3 text-[13.5px] shadow-xs">
                    {m.reasoning && (
                      <details className="mb-2.5 rounded-xl border border-[var(--ws-line-soft)] bg-[var(--ws-tint)] px-3 py-2 text-[12px] text-[var(--ws-ink-mute)]">
                        <summary className="cursor-pointer select-none font-semibold">
                          DeepSeek-R1 深度推理过程
                        </summary>
                        <div className="mt-1.5 whitespace-pre-wrap leading-relaxed">{m.reasoning}</div>
                      </details>
                    )}
                    {m.content ? (
                      <div
                        className="maic-prose text-[14px] leading-relaxed"
                        dangerouslySetInnerHTML={{ __html: marked.parse(m.content) as string }}
                      />
                    ) : (
                      <div className="text-[12.5px] text-[var(--ws-ink-mute)]">DeepSeek 正在组织讲解…</div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-[12.5px] font-medium text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Bottom Input Bar */}
        <div
          className="shrink-0 border-t border-[var(--ws-line)] bg-[var(--ws-raised)] px-3.5 py-2.5"
          style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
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
              placeholder="针对这道题追问（如：为什么不能选 B？再举个生活例子…）"
              className="min-w-0 flex-1 resize-none rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] px-3 py-2 text-[13.5px] leading-snug text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
            />
            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-rose-600 px-3.5 text-[12.5px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                <Square className="size-3.5 fill-current" /> 停止
              </button>
            ) : (
              <button
                type="button"
                disabled={!input.trim()}
                onClick={() => void handleSend()}
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-4 text-[12.5px] font-semibold text-white hover:bg-violet-700 disabled:opacity-45 cursor-pointer"
              >
                <Send className="size-3.5" /> 发送
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
