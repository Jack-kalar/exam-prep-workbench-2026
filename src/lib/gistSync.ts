import type { ProgressState } from '../types';

export interface GistCloudConfig {
  provider: 'github';
  token: string;
  gistId: string;
}

const GIST_FILENAME = 'exam-progress.json';
const GIST_DESCRIPTION = '项目实训备考工作台 · 个人云端进度存档（自动同步）';
const CONFIG_STORAGE_KEY = 'exam-workbench-gist-config-v1';
const HASH_PREFIX = 'ghsync=';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): string {
  const norm = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  const bin = atob(norm + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeGistShareHash(cfg: GistCloudConfig): string {
  const compact = JSON.stringify({ p: cfg.provider, t: cfg.token, g: cfg.gistId });
  return `#${HASH_PREFIX}${toBase64Url(compact)}`;
}

export function parseGistConfigFromHash(hash: string): GistCloudConfig | null {
  try {
    const rawHash = (hash || '').replace(/^#/, '');
    const idx = rawHash.indexOf(HASH_PREFIX);
    if (idx === -1) return null;
    const rest = rawHash.slice(idx + HASH_PREFIX.length).split('&')[0];
    if (!rest) return null;
    const decoded = JSON.parse(fromBase64Url(rest)) as { p?: string; t?: string; g?: string };
    const token = String(decoded.t || '').trim();
    const gistId = String(decoded.g || '').trim();
    if (!token || !gistId) return null;
    return { provider: 'github', token, gistId };
  } catch {
    return null;
  }
}

export function loadGistConfigLocal(): GistCloudConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GistCloudConfig>;
    if (parsed.token && parsed.gistId) {
      return {
        provider: 'github',
        token: String(parsed.token).trim(),
        gistId: String(parsed.gistId).trim(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGistConfigLocal(cfg: GistCloudConfig | null): void {
  try {
    if (!cfg) {
      localStorage.removeItem(CONFIG_STORAGE_KEY);
    } else {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    /* ignore */
  }
}

function ghHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Finds an existing secret exam-progress Gist on the user's GitHub account,
 * or creates a brand-new secret (private) Gist if none exists yet.
 */
export async function findOrCreateGitHubGist(
  rawToken: string,
  initialProgress: ProgressState,
): Promise<{ ok: true; config: GistCloudConfig; existed: boolean } | { ok: false; error: string }> {
  const token = rawToken.trim();
  if (!token) return { ok: false, error: '请先粘贴 GitHub 同步令牌（Token）。' };

  try {
    // 1. Check existing gists for our saved exam-progress.json file
    const listRes = await fetch('https://api.github.com/gists?per_page=30', {
      headers: ghHeaders(token),
      cache: 'no-store',
    });

    if (listRes.status === 401) {
      return { ok: false, error: '令牌无效或已过期，请重新生成并勾选 gist 权限。' };
    }
    if (listRes.status === 403) {
      return { ok: false, error: '权限不足或触发频率限制，请确认令牌已勾选 gist 权限。' };
    }
    if (!listRes.ok) {
      return { ok: false, error: `连接 GitHub 失败（HTTP ${listRes.status}），请稍后重试。` };
    }

    const gists = (await listRes.json()) as Array<{
      id: string;
      files?: Record<string, { filename?: string }>;
    }>;

    const existing = gists.find((g) => g.files && Object.prototype.hasOwnProperty.call(g.files, GIST_FILENAME));
    if (existing?.id) {
      return {
        ok: true,
        config: { provider: 'github', token, gistId: existing.id },
        existed: true,
      };
    }

    // 2. No existing exam Gist yet -> create a new Secret (private) Gist
    const createRes = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers: ghHeaders(token),
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        public: false,
        files: {
          [GIST_FILENAME]: {
            content: JSON.stringify({ ...initialProgress, updatedAt: Date.now() }, null, 2),
          },
        },
      }),
    });

    if (!createRes.ok) {
      const detail = await createRes.text().catch(() => '');
      return {
        ok: false,
        error: `创建私有云存档失败（HTTP ${createRes.status}），请确认令牌勾选了 gist 权限。${detail ? '' : ''}`,
      };
    }

    const created = (await createRes.json()) as { id?: string };
    if (!created.id) {
      return { ok: false, error: 'GitHub 未返回 Gist ID，请重试。' };
    }

    return {
      ok: true,
      config: { provider: 'github', token, gistId: created.id },
      existed: false,
    };
  } catch {
    return { ok: false, error: '网络无法连接 api.github.com，请检查手机网络后重试。' };
  }
}

export async function pullProgressFromGist(
  cfg: GistCloudConfig,
): Promise<{ ok: boolean; exists: boolean; data: (Partial<ProgressState> & { updatedAt?: number }) | null; error?: string }> {
  try {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
      headers: ghHeaders(cfg.token),
      cache: 'no-store',
    });
    if (!res.ok) {
      return { ok: false, exists: false, data: null, error: `HTTP ${res.status}` };
    }
    const gist = (await res.json()) as {
      files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>;
    };
    const file = gist.files?.[GIST_FILENAME];
    if (!file) {
      return { ok: true, exists: false, data: null };
    }
    let text = file.content || '';
    if (file.truncated && file.raw_url) {
      const rawRes = await fetch(file.raw_url, { cache: 'no-store' });
      if (rawRes.ok) text = await rawRes.text();
    }
    if (!text.trim()) {
      return { ok: true, exists: false, data: null };
    }
    const parsed = JSON.parse(text) as Partial<ProgressState> & { updatedAt?: number };
    return { ok: true, exists: true, data: parsed };
  } catch (err) {
    return { ok: false, exists: false, data: null, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function pushProgressToGist(
  cfg: GistCloudConfig,
  payload: ProgressState,
  keepalive = false,
): Promise<boolean> {
  try {
    const body = JSON.stringify({
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify({ ...payload, updatedAt: Date.now() }),
        },
      },
    });
    // keepalive fetch has a 64KB browser limit; only use keepalive when payload fits comfortably
    const canKeepalive = keepalive && body.length < 55_000;
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
      method: 'PATCH',
      headers: ghHeaders(cfg.token),
      body,
      keepalive: canKeepalive,
    });
    return res.ok;
  } catch {
    return false;
  }
}
