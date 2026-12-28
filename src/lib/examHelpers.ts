import type { ExamData, PracticeRun, QuizItem } from '../types';

export const TYPE_NAMES = ['选择', '填空', '简答', '综合', '变式'] as const;
export const TYPE_SCORES = [1, 2, 5, 10, 0] as const;

export const REFS_BY_ID: Record<string, [string, string]> = {
  SC3: ['Git 官方文档 (git-stage)', 'https://git-scm.com/docs/git-stage'],
  SC7: ['Git 官方文档 (git-pull)', 'https://git-scm.com/docs/git-pull'],
  SC16: ['2020 Scrum 指南', 'https://scrumguides.org/scrum-guide.html'],
  AC17: ['MCP 架构说明', 'https://modelcontextprotocol.io/docs/learn/architecture'],
  AF41: ['Agent Skills 规范', 'https://agentskills.io/specification'],
  AC58: ['LangGraph add_messages 文档', 'https://reference.langchain.com/python/langgraph/graph/message/add_messages'],
  AF27: ['Ragas Context Precision 文档', 'https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/context_precision/'],
  V11: ['Ragas Context Precision 文档', 'https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/context_precision/'],
};

export function questionTitle(q: QuizItem): string {
  const num = q.id.match(/\d+/)?.[0] || q.id;
  const domain = q.t < 3 ? (q.id[0] === 'S' ? '软件 ' : 'Agent ') : '';
  return `${domain}${TYPE_NAMES[q.t]}${q.t === 4 ? '练习' : '题'} ${num}`;
}

export function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function isChoiceCorrect(q: QuizItem, run: PracticeRun): boolean {
  if (q.t !== 0) return false;
  const val = run.vals[q.id]?.[0];
  return val === 'ABCD'.indexOf(q.ans);
}

function normBlankToken(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[\s\-_/·・.,，。;；:：、'"“”‘’()（）[\]【】《》+]+/g, '')
    .trim();
}

function extractBlankAcceptableSet(rawPart: string): string[] {
  const cleaned = rawPart.replace(/<[^>]+>/g, '').trim();
  const candidates = new Set<string>();
  const add = (s: string) => {
    const n = normBlankToken(s);
    if (n) candidates.add(n);
  };
  add(cleaned);
  // Handle parenthetical aliases like "向量（Vector）" or "Model Context Protocol（模型上下文协议）"
  const withoutParen = cleaned.replace(/[（(][^）)]*[）)]/g, ' ').trim();
  add(withoutParen);
  const parenMatches = cleaned.match(/[（(]([^）)]+)[）)]/g);
  if (parenMatches) {
    for (const m of parenMatches) {
      add(m.slice(1, -1));
    }
  }
  // Handle bilingual comma aliases like "Model Context Protocol，模型上下文协议" or "Workflow / Chain"
  for (const sub of cleaned.split(/[,，/／]/)) {
    add(sub);
  }
  return [...candidates];
}

/**
 * Tolerant blank-answer matcher for 1-click fill-in-the-blank auto-grading.
 * Handles Chinese/English aliases (e.g. "向量" vs "Vector"), case, whitespace,
 * and unordered multi-blank sets (e.g. "数据污染" / "越狱" swapped).
 */
export function isBlankAnswerMatch(
  userVals: (string | number)[],
  rawAnsHtml: string,
  blankCount: number,
): boolean {
  const needed = Math.max(1, blankCount || 1);
  const plainAns = String(rawAnsHtml || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();

  let parts: string[] = [plainAns];
  if (needed > 1) {
    const bySemi = plainAns.split(/[；;\n]+/).map((s) => s.trim()).filter(Boolean);
    if (bySemi.length === needed) {
      parts = bySemi;
    } else {
      const byPause = plainAns.split(/[；;、\n]+/).map((s) => s.trim()).filter(Boolean);
      if (byPause.length === needed) {
        parts = byPause;
      } else {
        const byAll = plainAns.split(/[；;、,，\n]+/).map((s) => s.trim()).filter(Boolean);
        if (byAll.length === needed) parts = byAll;
      }
    }
  }

  const userNorms = Array.from({ length: needed }, (_, i) => normBlankToken(String(userVals[i] ?? '')));
  if (userNorms.some((u) => !u)) return false;

  if (parts.length !== needed) {
    // Fallback: compare concatenated answer
    return normBlankToken(userNorms.join('')) === normBlankToken(plainAns);
  }

  const expectedSets = parts.map(extractBlankAcceptableSet);

  // 1. Exact slot-by-slot match
  if (userNorms.every((u, i) => expectedSets[i].includes(u))) {
    return true;
  }

  // 2. Order-insensitive bipartite match (e.g. user wrote "数据污染" then "越狱")
  if (needed <= 6) {
    const used = new Array<boolean>(needed).fill(false);
    const dfs = (idx: number): boolean => {
      if (idx === needed) return true;
      for (let j = 0; j < needed; j++) {
        if (!used[j] && expectedSets[j].includes(userNorms[idx])) {
          used[j] = true;
          if (dfs(idx + 1)) return true;
          used[j] = false;
        }
      }
      return false;
    };
    if (dfs(0)) return true;
  }

  return false;
}

export function isItemReady(q: QuizItem, run: PracticeRun): boolean {
  const arr = run.vals[q.id];
  if (!arr) return false;
  const needed = q.nb || 1;
  for (let i = 0; i < needed; i++) {
    const v = arr[i];
    if (v === undefined || v === null || !String(v).trim()) return false;
  }
  return true;
}

export function isRunCompleted(run?: PracticeRun): boolean {
  if (!run || !run.list.length) return false;
  return run.list.every((id) => run.g[id] !== undefined);
}

export function runPoints(run: PracticeRun, quiz: Record<string, QuizItem>): number {
  return run.list.reduce((sum, id) => sum + (run.g[id] || 0) * TYPE_SCORES[quiz[id].t], 0);
}

export function normalizeSearch(str: string): string {
  return str
    .toLowerCase()
    .replace(/\s|题/g, '')
    .replace(/选择/g, '选')
    .replace(/填空/g, '填')
    .replace(/简答/g, '简')
    .replace(/综合/g, '综')
    .replace(/练习/g, '');
}

export function getTodayDayIndex(data: ExamData): number {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = data.meta.startDate.split('-').map(Number);
  const startUtc = Date.UTC(y, m - 1, d);
  return Math.round((todayUtc - startUtc) / 86400000);
}

export function daysUntil(dateStr: string): number {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - todayUtc) / 86400000);
}

/** Extract a specific section (like S1, A3, Z4) from the corresponding markdown doc. */
export function extractMarkdownSection(data: ExamData, sectionKey: string): { title: string; markdown: string } | null {
  if (!sectionKey) return null;
  let docIndex = 1;
  let pattern: RegExp;
  if (sectionKey.startsWith('S')) {
    docIndex = 1;
    pattern = new RegExp(`^##\\s+${sectionKey}\\b`, 'm');
  } else if (sectionKey.startsWith('A')) {
    docIndex = 2;
    pattern = new RegExp(`^##\\s+${sectionKey}\\b`, 'm');
  } else if (sectionKey.startsWith('Z')) {
    docIndex = 3;
    const num = sectionKey.slice(1);
    pattern = new RegExp(`^##\\s+第\\s*${num}\\s*题`, 'm');
  } else {
    return null;
  }

  const doc = data.docs[docIndex];
  if (!doc) return null;
  const match = doc.markdown.match(pattern);
  if (!match || match.index === undefined) {
    return { title: doc.name, markdown: doc.markdown };
  }
  const start = match.index;
  const rest = doc.markdown.slice(start + match[0].length);
  const nextHeading = rest.search(/^##\s+/m);
  const chunk = nextHeading === -1 ? doc.markdown.slice(start) : doc.markdown.slice(start, start + match[0].length + nextHeading);
  const firstLine = chunk.split(/\r?\n/)[0].replace(/^##\s+/, '').trim();
  return { title: firstLine || sectionKey, markdown: chunk.trim() };
}
