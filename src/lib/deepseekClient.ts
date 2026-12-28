import type { ExamData, LabDefinition, MarkdownDoc, PracticeRun, QuizItem, ViewId } from '../types';
import { extractMarkdownSection, isChoiceCorrect, questionTitle, TYPE_NAMES } from './examHelpers';
import {
  loadDeepSeekConfigFromIdb,
  saveDeepSeekConfigToIdb,
  type DeepSeekStoredConfig,
} from './localBackup';

export type DeepSeekConfig = DeepSeekStoredConfig;

export interface TutorChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
}

const DS_STORAGE_KEY = 'exam-workbench-deepseek-config-v1';
const DS_CHAT_CACHE_KEY = 'exam-workbench-tutor-chats-v1';

export const DEFAULT_DEEPSEEK_CONFIG: DeepSeekConfig = {
  apiKey: '',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
};

export function loadDeepSeekConfigLocal(): DeepSeekConfig {
  try {
    const raw = localStorage.getItem(DS_STORAGE_KEY);
    if (!raw) return DEFAULT_DEEPSEEK_CONFIG;
    const parsed = JSON.parse(raw) as Partial<DeepSeekConfig>;
    return {
      apiKey: String(parsed.apiKey || '').trim(),
      baseUrl: String(parsed.baseUrl || 'https://api.deepseek.com').trim() || 'https://api.deepseek.com',
      model: String(parsed.model || 'deepseek-chat').trim() || 'deepseek-chat',
    };
  } catch {
    return DEFAULT_DEEPSEEK_CONFIG;
  }
}

export function saveDeepSeekConfig(cfg: DeepSeekConfig): void {
  const clean: DeepSeekConfig = {
    apiKey: cfg.apiKey.trim(),
    baseUrl: cfg.baseUrl.trim().replace(/\/+$/, '') || 'https://api.deepseek.com',
    model: cfg.model.trim() || 'deepseek-chat',
  };
  try {
    if (!clean.apiKey) {
      localStorage.removeItem(DS_STORAGE_KEY);
    } else {
      localStorage.setItem(DS_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    /* ignore */
  }
  void saveDeepSeekConfigToIdb(clean.apiKey ? clean : null);
}

export async function hydrateDeepSeekConfig(): Promise<DeepSeekConfig> {
  const local = loadDeepSeekConfigLocal();
  if (local.apiKey) return local;
  const fromIdb = await loadDeepSeekConfigFromIdb();
  if (fromIdb?.apiKey) {
    try {
      localStorage.setItem(DS_STORAGE_KEY, JSON.stringify(fromIdb));
    } catch {
      /* ignore */
    }
    return fromIdb;
  }
  return local;
}

export function loadTutorChatsCache(): Record<string, TutorChatMessage[]> {
  try {
    const raw = localStorage.getItem(DS_CHAT_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TutorChatMessage[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveTutorChatsCache(chats: Record<string, TutorChatMessage[]>): void {
  try {
    // Keep up to the 25 most recently updated questions so storage stays compact
    const entries = Object.entries(chats).filter(([, list]) => list.length > 0);
    const trimmed = Object.fromEntries(entries.slice(-25));
    localStorage.setItem(DS_CHAT_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore storage full */
  }
}

export function stripHtmlToText(html: string): string {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildQuestionTutorSystemPrompt(
  data: ExamData,
  q: QuizItem,
  run: PracticeRun,
  hideAnswerInExam: boolean,
): string {
  const title = questionTitle(q);
  const typeLabel = TYPE_NAMES[q.t];
  const stem = q.t === 4 && q.question ? stripHtmlToText(q.question) : q.q;
  const hint = data.hints[q.id];
  const vals = run.vals[q.id] || [];

  let optionsBlock = '';
  if (q.t === 0 && q.opts) {
    const order = run.order[q.id] || [0, 1, 2, 3];
    optionsBlock =
      '\n当前界面选项顺序：\n' +
      order.map((origIdx, dispIdx) => `${'ABCD'[dispIdx]}. ${q.opts![origIdx]}`).join('\n');
  }

  let studentAnswerBlock = '学生尚未作答。';
  if (q.t === 0 && q.opts && vals[0] !== undefined) {
    const order = run.order[q.id] || [0, 1, 2, 3];
    const dispIdx = order.indexOf(Number(vals[0]));
    const dispLetter = dispIdx >= 0 ? 'ABCD'[dispIdx] : '?';
    const optText = q.opts[Number(vals[0])] || '';
    const verdict = hideAnswerInExam ? '（模拟考未交卷）' : isChoiceCorrect(q, run) ? '（已判对）' : '（答错了）';
    studentAnswerBlock = `学生选择了：${dispLetter}. ${optText} ${verdict}`;
  } else if (q.t >= 1) {
    const filled = vals.map((v) => String(v ?? '').trim()).filter(Boolean);
    if (filled.length > 0) {
      const grade = run.g[q.id];
      const verdict = grade === 1 ? '（已标通过）' : grade === 0 ? '（已标待复练）' : '';
      studentAnswerBlock = `学生作答内容：${filled.join(' | ')} ${verdict}`;
    }
  }

  let refAnswerBlock = '';
  if (hideAnswerInExam) {
    refAnswerBlock = '【注意】当前处于限时闭卷模拟考交卷前，请仅给解题思路和知识点引导，切勿直接泄题或说出最终答案！';
  } else {
    const cleanAns =
      q.t === 0 && q.opts
        ? (() => {
            const rightOrig = 'ABCD'.indexOf(q.ans);
            const order = run.order[q.id] || [0, 1, 2, 3];
            const dispLetter = 'ABCD'[order.indexOf(rightOrig)] || q.ans;
            return `当前页面选项 ${dispLetter}（原题号 ${q.ans}）：${q.opts[rightOrig] || ''}${q.more ? `\n补充说明：${q.more}` : ''}`;
          })()
        : stripHtmlToText(q.ans);
    refAnswerBlock = `课程官方参考答案：\n${cleanAns}${hint ? `\n\n【重要·课程勘误/老师最新重点提示】：\n${hint}` : ''}`;
  }

  const refs = q.src || [q.m === 'Z' ? q.id : q.m];
  const primarySection = refs[0] ? extractMarkdownSection(data, refs[0]) : null;
  const lectureExcerpt = primarySection
    ? primarySection.markdown.slice(0, 1800)
    : '';

  return [
    '你是“项目实训（软件工程 + AI Agent）”专属一对一金牌讲题助教，正在帮一名备考学生逐题冲刺满分。',
    '要求：',
    '1. 严格以本课程的官方参考答案、老师最新勘误提示及配套讲义口径为准，不要给出与课程题库冲突的答案。',
    '2. 讲题风格清晰、精炼、结构化（适合手机小屏阅读），善用通俗类比、对比排错和“考场 1 句话记忆口诀”。',
    '3. 若是选择题，说明正确项原因并逐一排除易混干扰项；若是填空/简答/综合/代码题，标出“采分关键词”与常见失分坑。',
    '',
    `【当前题目】${title}（${typeLabel}题，模块 ${q.m}）`,
    `题干：${stem}${optionsBlock}`,
    '',
    `【学生当前状态】${studentAnswerBlock}`,
    '',
    refAnswerBlock,
    lectureExcerpt ? `\n【课程配套讲义节选】\n${lectureExcerpt}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface AssistantPageContext {
  view: ViewId;
  contextKey: string;
  badgeTitle: string;
  summaryText: string;
  question?: QuizItem | null;
  run?: PracticeRun | null;
  doc?: MarkdownDoc | null;
  lab?: LabDefinition | null;
  labCodeDraft?: string;
  stats: {
    checkedOrig: number;
    totalOrig: number;
    retryCount: number;
    labsPassed: number;
    totalLabs: number;
  };
}

export function buildContextSystemPrompt(data: ExamData, ctx: AssistantPageContext): string {
  if (ctx.view === 'practice' && ctx.question && ctx.run) {
    const hideAnswer = Boolean(ctx.run.exam && !ctx.run.sub);
    return buildQuestionTutorSystemPrompt(data, ctx.question, ctx.run, hideAnswer);
  }

  const baseRules = [
    '你是“项目实训（软件工程 + AI Agent）”专属卡通学习小助手「小伴」，陪伴学生在 2026-12-30 前学完 260 道原题与 9 个实验、冲刺 2027-01-07 期末满分。',
    '回答风格：清晰精炼、通俗易懂、结构化排版（适合手机与电脑阅读），严格遵守本课程题库与讲义口径（特别注意老师 12/28 最新调整：软件填 15=流程、软件填 26=整合、软件填 30=奖惩、Agent 填 43=提示注入/越狱/数据污染/敏感信息泄露）。',
    `学生当前总进度：已核对原题 ${ctx.stats.checkedOrig}/${ctx.stats.totalOrig}，待复练 ${ctx.stats.retryCount} 题，实验通关 ${ctx.stats.labsPassed}/${ctx.stats.totalLabs}。`,
  ];

  if (ctx.view === 'notes' && ctx.doc) {
    return [
      ...baseRules,
      '',
      `【当前页面：讲义精读】《${ctx.doc.name}》（${ctx.doc.subtitle}）`,
      `【讲义节选】\n${ctx.doc.markdown.slice(0, 2200)}`,
    ].join('\n');
  }

  if (ctx.view === 'labs' && ctx.lab) {
    return [
      ...baseRules,
      '',
      `【当前页面：编程实验室】${ctx.lab.title}（${ctx.lab.badge}）`,
      `实验目标：${ctx.lab.summary}`,
      `得分要点：\n${ctx.lab.checklist.map((c, i) => `${i + 1}. ${c}`).join('\n')}`,
      ctx.labCodeDraft ? `\n【学生当前编辑器代码草稿】\n\`\`\`python\n${ctx.labCodeDraft.slice(0, 1800)}\n\`\`\`` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    ...baseRules,
    '',
    `【当前页面】${ctx.badgeTitle}（${ctx.summaryText}）`,
    '请结合软件开发过程（需求/三层架构/Git/敏捷 Scrum/项目管理十大领域与五过程）以及 AI Agent（ReAct/RAG/RAGAS/MCP/Skills/LangChain/LangGraph/200K 上下文/安全护栏）课程考纲解答学生提问。',
  ].join('\n');
}

export async function streamDeepSeekChat(params: {
  config: DeepSeekConfig;
  systemPrompt: string;
  history: TutorChatMessage[];
  signal?: AbortSignal;
  onUpdate: (partial: { content: string; reasoning: string }) => void;
}): Promise<{ content: string; reasoning: string }> {
  const { config, systemPrompt, history, signal, onUpdate } = params;
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;

  const apiMessages = [
    { role: 'system', content: systemPrompt },
    ...history.map((m) => ({ role: m.role, content: m.content })),
  ];

  const bodyPayload: Record<string, unknown> = {
    model: config.model.trim() || 'deepseek-chat',
    messages: apiMessages,
    stream: true,
  };
  if (!/reasoner|\br1\b/i.test(config.model)) {
    bodyPayload.temperature = 0.4;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify(bodyPayload),
    signal,
  });

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
    } catch {
      detail = await res.text().catch(() => '');
    }
    if (res.status === 401) {
      throw new Error('DeepSeek API Key 无效或未填对，请检查是否完整复制了 sk-... 密钥。');
    }
    if (res.status === 402) {
      throw new Error('DeepSeek 账号余额不足，请前往 platform.deepseek.com 确认余额。');
    }
    if (res.status === 429) {
      throw new Error('DeepSeek 请求触发限流，请稍等几秒后重试。');
    }
    throw new Error(`DeepSeek 接口返回 HTTP ${res.status}${detail ? `：${detail}` : ''}`);
  }

  if (!res.body) {
    throw new Error('当前浏览器不支持流式响应，请更新浏览器重试。');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  let reasoning = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let nlIdx = buffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = buffer.slice(0, nlIdx).trim();
      buffer = buffer.slice(nlIdx + 1);
      if (line.startsWith('data:')) {
        const dataStr = line.slice(5).trim();
        if (dataStr && dataStr !== '[DONE]') {
          try {
            const parsed = JSON.parse(dataStr) as {
              choices?: Array<{ delta?: { content?: string; reasoning_content?: string } }>;
            };
            const delta = parsed.choices?.[0]?.delta;
            if (delta?.reasoning_content) reasoning += delta.reasoning_content;
            if (delta?.content) content += delta.content;
            if (delta?.content || delta?.reasoning_content) {
              onUpdate({ content, reasoning });
            }
          } catch {
            /* ignore partial JSON */
          }
        }
      }
      nlIdx = buffer.indexOf('\n');
    }
  }

  return { content, reasoning };
}
