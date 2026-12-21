export interface MarkdownLinkActions {
  onOpenDoc: (docIndex: number) => void;
  onStartRun: (runKey: string) => void;
  onGoPlan: () => void;
}

/**
 * Intercept clicks inside rendered Markdown prose so relative `.md`/`.html` links
 * route cleanly inside the SPA instead of reloading the page, while external URLs open in a new tab.
 */
export function handleMarkdownLinkClick(e: React.MouseEvent<HTMLElement>, actions: MarkdownLinkActions) {
  const anchor = (e.target as HTMLElement | null)?.closest('a');
  if (!anchor) return;
  const rawHref = anchor.getAttribute('href') || '';
  if (!rawHref) return;

  if (/^https?:\/\//i.test(rawHref)) {
    e.preventDefault();
    window.open(rawHref, '_blank', 'noopener,noreferrer');
    return;
  }

  if (rawHref.startsWith('#')) return;

  e.preventDefault();
  let decoded = rawHref;
  try {
    decoded = decodeURIComponent(rawHref);
  } catch {
    /* keep raw */
  }

  if (decoded.includes('00') && decoded.includes('备考路线')) {
    actions.onOpenDoc(0);
  } else if (decoded.includes('01') || decoded.includes('软件开发过程')) {
    actions.onOpenDoc(1);
  } else if (decoded.includes('02') || decoded.includes('Agent')) {
    actions.onOpenDoc(2);
  } else if (decoded.includes('03') || decoded.includes('综合题拆解')) {
    actions.onOpenDoc(3);
  } else if (decoded.includes('04') || decoded.includes('编程实战')) {
    actions.onOpenDoc(4);
  } else if (decoded.includes('选择题')) {
    actions.onStartRun('t0');
  } else if (decoded.includes('填空题')) {
    actions.onStartRun('t1');
  } else if (decoded.includes('简答题')) {
    actions.onStartRun('t2');
  } else if (decoded.includes('综合题')) {
    actions.onStartRun('t3');
  } else if (decoded.includes('开始复习.html')) {
    actions.onGoPlan();
  }
}

export function guessLabFromCode(raw: string, className: string): { isRunnable: boolean; isGit: boolean; labId: string } {
  const isGit = className.includes('language-bash') || /\bgit\s+(init|add|commit|push|remote|status|checkout)\b/.test(raw);
  if (isGit) return { isRunnable: true, isGit: true, labId: 'lab-git-school' };

  const isPython =
    className.includes('language-python') ||
    raw.includes('def ') ||
    raw.includes('@tool') ||
    raw.includes('create_agent') ||
    raw.includes('StateGraph');
  if (!isPython) return { isRunnable: false, isGit: false, labId: 'lab-react-loop' };

  if (raw.includes('query_order') || raw.includes('lookup(')) {
    return { isRunnable: true, isGit: false, labId: 'lab-langchain-order' };
  }
  if (raw.includes('@tool') || raw.includes('create_agent') || raw.includes('query_score')) {
    return { isRunnable: true, isGit: false, labId: 'lab-langchain-score' };
  }
  if (raw.includes('StateGraph') || raw.includes('add_messages') || raw.includes('interrupt')) {
    return { isRunnable: true, isGit: false, labId: 'lab-langgraph-budget' };
  }
  return { isRunnable: true, isGit: false, labId: 'lab-react-loop' };
}

/**
 * Attach crisp Copy + Run-in-Compiler buttons to code blocks inside any rendered Markdown container.
 */
export function enhanceMarkdownCodeBlocks(
  container: HTMLElement | null,
  onSendCodeToLab: (code: string, labId: string) => void,
) {
  if (!container) return;
  const pres = container.querySelectorAll('pre');
  pres.forEach((pre) => {
    if (pre.querySelector('.maic-code-actions')) return;
    const codeEl = pre.querySelector('code');
    const cls = codeEl?.className || '';
    const raw = codeEl?.textContent || '';
    const { isRunnable, isGit, labId } = guessLabFromCode(raw, cls);

    const bar = document.createElement('div');
    bar.className = 'maic-code-actions absolute top-2 right-2 flex items-center gap-1.5 font-sans';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className =
      'rounded-md border border-slate-600/80 bg-slate-800/90 hover:bg-slate-700 px-2 py-1 text-[11px] font-medium text-slate-200 cursor-pointer transition-colors';
    copyBtn.textContent = '复制';
    copyBtn.onclick = () => {
      navigator.clipboard.writeText(raw).catch(() => {});
      copyBtn.textContent = '已复制 ✓';
      setTimeout(() => (copyBtn.textContent = '复制'), 1400);
    };
    bar.appendChild(copyBtn);

    if (isRunnable) {
      const runBtn = document.createElement('button');
      runBtn.type = 'button';
      runBtn.className =
        'rounded-md bg-violet-600/95 hover:bg-violet-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow cursor-pointer transition-colors';
      runBtn.textContent = isGit ? '▶ Git 沙箱演练' : '▶ 载入编译器运行';
      runBtn.onclick = () => {
        onSendCodeToLab(isGit ? '' : raw, labId);
      };
      bar.appendChild(runBtn);
    }

    pre.style.position = 'relative';
    pre.style.paddingTop = '2.5rem';
    pre.appendChild(bar);
  });
}
