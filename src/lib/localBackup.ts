import type { PracticeRun, ProgressState } from '../types';
import type { GistCloudConfig } from './gistSync';

const IDB_NAME = 'exam-workbench-2026-db';
const IDB_VERSION = 1;
const IDB_STORE = 'state';
const IDB_PROGRESS_KEY = 'progress-v1';
const IDB_GIST_CONFIG_KEY = 'gist-config-v1';
const IDB_DEEPSEEK_CONFIG_KEY = 'deepseek-config-v1';

export interface StorageEnvironmentInfo {
  localStorageOk: boolean;
  isInAppBrowser: boolean;
  inAppName: string;
}

export function detectStorageEnvironment(): StorageEnvironmentInfo {
  let localStorageOk = false;
  try {
    const testKey = '__exam_wb_storage_test__';
    window.localStorage.setItem(testKey, '1');
    localStorageOk = window.localStorage.getItem(testKey) === '1';
    window.localStorage.removeItem(testKey);
  } catch {
    localStorageOk = false;
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  let inAppName = '';
  if (/MicroMessenger/i.test(ua)) inAppName = '微信内置浏览器';
  else if (/\bQQ\/|\bMQQBrowser\b.*QQ/i.test(ua)) inAppName = 'QQ 内置浏览器';
  else if (/DingTalk/i.test(ua)) inAppName = '钉钉内置浏览器';
  else if (/Weibo/i.test(ua)) inAppName = '微博内置浏览器';

  return {
    localStorageOk,
    isInAppBrowser: Boolean(inAppName),
    inAppName,
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveProgressToIdb(progress: ProgressState): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(progress, IDB_PROGRESS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadProgressFromIdb(): Promise<ProgressState | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_PROGRESS_KEY);
      req.onsuccess = () => {
        db.close();
        const val = req.result as Partial<ProgressState> | undefined;
        if (!val || typeof val !== 'object') {
          resolve(null);
          return;
        }
        resolve({
          hist: val.hist || {},
          runs: val.runs || {},
          last: val.last || '',
          labsPassed: val.labsPassed || {},
          codeDrafts: val.codeDrafts || {},
        });
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function saveGistConfigToIdb(cfg: GistCloudConfig | null): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      if (cfg) tx.objectStore(IDB_STORE).put(cfg, IDB_GIST_CONFIG_KEY);
      else tx.objectStore(IDB_STORE).delete(IDB_GIST_CONFIG_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadGistConfigFromIdb(): Promise<GistCloudConfig | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_GIST_CONFIG_KEY);
      req.onsuccess = () => {
        db.close();
        const val = req.result as Partial<GistCloudConfig> | undefined;
        if (val?.token && val?.gistId) {
          resolve({ provider: 'github', token: String(val.token).trim(), gistId: String(val.gistId).trim() });
          return;
        }
        resolve(null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export interface DeepSeekStoredConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export async function saveDeepSeekConfigToIdb(cfg: DeepSeekStoredConfig | null): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      if (cfg && cfg.apiKey) tx.objectStore(IDB_STORE).put(cfg, IDB_DEEPSEEK_CONFIG_KEY);
      else tx.objectStore(IDB_STORE).delete(IDB_DEEPSEEK_CONFIG_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadDeepSeekConfigFromIdb(): Promise<DeepSeekStoredConfig | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_DEEPSEEK_CONFIG_KEY);
      req.onsuccess = () => {
        db.close();
        const val = req.result as Partial<DeepSeekStoredConfig> | undefined;
        if (val?.apiKey) {
          resolve({
            apiKey: String(val.apiKey).trim(),
            baseUrl: String(val.baseUrl || 'https://api.deepseek.com').trim(),
            model: String(val.model || 'deepseek-chat').trim() || 'deepseek-chat',
          });
          return;
        }
        resolve(null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export function runProgressScore(run?: PracticeRun | null): number {
  if (!run) return 0;
  return (
    Object.keys(run.g || {}).length * 4 +
    Object.keys(run.vals || {}).length * 2 +
    Object.keys(run.open || {}).length * 2 +
    (run.sub ? 10 : 0) +
    (run.pos > 0 ? 1 : 0)
  );
}

export function computeProgressWeight(p: Partial<ProgressState> | null | undefined): number {
  if (!p) return 0;
  let runsScore = 0;
  for (const run of Object.values(p.runs || {})) {
    runsScore += 1 + runProgressScore(run);
  }
  return (
    Object.keys(p.hist || {}).length * 5 +
    Object.keys(p.labsPassed || {}).length * 8 +
    Object.keys(p.codeDrafts || {}).length * 2 +
    runsScore
  );
}

export function reconcileProgressState(p: ProgressState): ProgressState {
  const nextHist: Record<string, 0 | 1> = { ...(p.hist || {}) };
  for (const run of Object.values(p.runs || {})) {
    if (!run || !run.g) continue;
    for (const [qid, gVal] of Object.entries(run.g)) {
      if (nextHist[qid] === undefined && (gVal === 0 || gVal === 1)) {
        nextHist[qid] = run.guessed?.[qid] ? 0 : gVal;
      }
    }
  }
  return {
    hist: nextHist,
    runs: p.runs || {},
    last: p.last || '',
    labsPassed: p.labsPassed || {},
    codeDrafts: p.codeDrafts || {},
  };
}

export function mergeProgressStates(base: ProgressState, incoming: ProgressState): ProgressState {
  const mergedRuns: Record<string, PracticeRun> = { ...base.runs };
  for (const [k, incRun] of Object.entries(incoming.runs || {})) {
    const existing = mergedRuns[k];
    if (!existing || runProgressScore(incRun) > runProgressScore(existing)) {
      mergedRuns[k] = incRun;
    }
  }
  return reconcileProgressState({
    hist: { ...base.hist, ...incoming.hist },
    runs: mergedRuns,
    last: incoming.last || base.last || '',
    labsPassed: { ...base.labsPassed, ...incoming.labsPassed },
    codeDrafts: { ...base.codeDrafts, ...incoming.codeDrafts },
  });
}
