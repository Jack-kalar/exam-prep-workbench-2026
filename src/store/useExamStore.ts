import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExamData, PracticeRun, ProgressState } from '../types';
import { isBlankAnswerMatch, isChoiceCorrect, questionTitle, shuffle, TYPE_NAMES } from '../lib/examHelpers';
import {
  computeProgressWeight,
  detectStorageEnvironment,
  loadGistConfigFromIdb,
  loadProgressFromIdb,
  mergeProgressStates,
  reconcileProgressState,
  saveGistConfigToIdb,
  saveProgressToIdb,
} from '../lib/localBackup';
import {
  encodeGistShareHash,
  findOrCreateGitHubGist,
  loadGistConfigLocal,
  parseGistConfigFromHash,
  pullProgressFromGist,
  pushProgressToGist,
  saveGistConfigLocal,
  type GistCloudConfig,
} from '../lib/gistSync';

const STORAGE_KEY = 'exam-workbench-2026-12-21-v1';
const BACKUP_STORAGE_KEY = 'exam-workbench-2026-12-21-v1-backup';
const SYNC_ID_KEY = 'exam-workbench-sync-id-v1';

const EMPTY_PROGRESS: ProgressState = {
  hist: {},
  runs: {},
  last: '',
  labsPassed: {},
  codeDrafts: {},
};

export function sanitizeSyncId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
}

const DEFAULT_SYNC_ID = 'jack-exam-2026';

function resolveInitialSyncId(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = sanitizeSyncId(params.get('sync') || '');
    if (fromUrl.length >= 3) {
      localStorage.setItem(SYNC_ID_KEY, fromUrl);
      return fromUrl;
    }
    const saved = sanitizeSyncId(localStorage.getItem(SYNC_ID_KEY) || '');
    if (saved.length >= 3) return saved;
    localStorage.setItem(SYNC_ID_KEY, DEFAULT_SYNC_ID);
    return DEFAULT_SYNC_ID;
  } catch {
    return DEFAULT_SYNC_ID;
  }
}

function resolveInitialGistConfig(): { config: GistCloudConfig | null; fromHash: boolean } {
  try {
    const fromHash = parseGistConfigFromHash(window.location.hash);
    if (fromHash) {
      saveGistConfigLocal(fromHash);
      void saveGistConfigToIdb(fromHash);
      // Clean sensitive token hash from address bar immediately after saving locally
      const cleanUrl = `${window.location.pathname}${window.location.search}`;
      window.history.replaceState({}, '', cleanUrl);
      return { config: fromHash, fromHash: true };
    }
    return { config: loadGistConfigLocal(), fromHash: false };
  } catch {
    return { config: null, fromHash: false };
  }
}

function parseProgressRaw(raw: string | null): ProgressState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return reconcileProgressState({
      hist: parsed.hist || {},
      runs: parsed.runs || {},
      last: parsed.last || '',
      labsPassed: parsed.labsPassed || {},
      codeDrafts: parsed.codeDrafts || {},
    });
  } catch {
    return null;
  }
}

function loadLocal(): ProgressState {
  try {
    const primary = parseProgressRaw(localStorage.getItem(STORAGE_KEY));
    const backup = parseProgressRaw(localStorage.getItem(BACKUP_STORAGE_KEY));
    if (primary && backup) {
      const merged = mergeProgressStates(backup, primary);
      if (computeProgressWeight(merged) > computeProgressWeight(primary)) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {
          /* ignore */
        }
      }
      return merged;
    }
    if (primary) return primary;
    if (backup) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(backup));
      } catch {
        /* ignore */
      }
      return backup;
    }
    return EMPTY_PROGRESS;
  } catch {
    return EMPTY_PROGRESS;
  }
}

function saveLocalSync(next: ProgressState): boolean {
  try {
    const serialized = JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY, serialized);
    // High-water-mark backup mirror: never overwrite a richer backup with an empty/lighter state
    const nextWeight = computeProgressWeight(next);
    if (nextWeight > 0) {
      const existingBackup = parseProgressRaw(localStorage.getItem(BACKUP_STORAGE_KEY));
      if (!existingBackup || nextWeight >= computeProgressWeight(existingBackup)) {
        localStorage.setItem(BACKUP_STORAGE_KEY, serialized);
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function buildRunSpec(data: ExamData, key: string, hist: Record<string, 0 | 1>): { name: string; list: string[]; exam: boolean } | null {
  const origIds = Object.keys(data.quiz).filter((id) => !id.startsWith('V'));
  if (key === 'start') return { name: '15 分钟摸底自测', list: data.start, exam: true };
  if (key === 'teacher_updates') {
    return { name: '老师 12/28 新调整重点填空（4 题）', list: ['SF15', 'SF26', 'SF30', 'AF43'], exam: false };
  }
  if (key === 'retry') {
    const fails = Object.keys(hist).filter((id) => hist[id] === 0 && data.quiz[id]);
    return { name: '待复练错题清零', list: shuffle(fails), exam: false };
  }
  if (key === 'new') {
    const unseen = origIds.filter((id) => hist[id] === undefined);
    return { name: '未核对原题专项', list: shuffle(unseen), exam: false };
  }
  if (key.startsWith('one:') || key.startsWith('review:')) {
    const id = key.split(':')[1];
    const q = data.quiz[id];
    if (!q) return null;
    return { name: questionTitle(q), list: [id], exam: false };
  }
  if (key.startsWith('d')) {
    const idx = Number(key.slice(1));
    const day = data.days[idx];
    if (!day) return null;
    return { name: `${day.dateLabel} · ${day.name}`, list: day.list, exam: day.exam };
  }
  if (key.startsWith('v')) {
    const idx = Number(key.slice(1));
    const day = data.days[idx];
    if (!day || !day.v.length) return null;
    return { name: `${day.dateLabel} · 换条件变式练习`, list: day.v, exam: false };
  }
  if (key.startsWith('m')) {
    const modKey = key.slice(1);
    const mod = data.modules[modKey];
    if (!mod) return null;
    return { name: `${modKey} · ${mod.name}`, list: mod.list, exam: false };
  }
  if (key.startsWith('t')) {
    const t = Number(key.slice(1));
    const list = Object.keys(data.quiz).filter((id) => data.quiz[id].t === t);
    return { name: `${TYPE_NAMES[t]}题专项训练`, list, exam: false };
  }
  return null;
}

export function createRun(data: ExamData, key: string, hist: Record<string, 0 | 1>): PracticeRun | null {
  const spec = buildRunSpec(data, key, hist);
  if (!spec || !spec.list.length) return null;
  const order: Record<string, number[]> = {};
  for (const id of spec.list) {
    if (data.quiz[id]?.t === 0) {
      order[id] = shuffle([0, 1, 2, 3]);
    }
  }
  return {
    key,
    name: spec.name,
    list: spec.list,
    order,
    pos: 0,
    exam: spec.exam,
    sub: false,
    g: {},
    vals: {},
    open: {},
    guessed: {},
    startedAt: Date.now(),
  };
}

export function useExamStore(data: ExamData) {
  const [storageEnv] = useState(detectStorageEnvironment);
  const [initialGist] = useState(resolveInitialGistConfig);
  const [gistConfig, setGistConfigState] = useState<GistCloudConfig | null>(initialGist.config);
  const gistConfigRef = useRef<GistCloudConfig | null>(gistConfig);
  gistConfigRef.current = gistConfig;

  const [syncId, setSyncIdState] = useState<string>(resolveInitialSyncId);
  const syncIdRef = useRef<string>(syncId);
  syncIdRef.current = syncId;

  const [progress, setProgress] = useState<ProgressState>(loadLocal);
  const progressRef = useRef<ProgressState>(progress);
  progressRef.current = progress;

  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'synced' | 'offline'>(
    initialGist.config ? 'saving' : 'idle',
  );
  const [cloudProvider, setCloudProvider] = useState<'github-gist' | 'server-kv' | 'local'>(
    initialGist.config ? 'github-gist' : 'local',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const cloudAvailableRef = useRef<boolean | null>(initialGist.config ? true : null);
  const dirtyCloudRef = useRef<boolean>(false);
  const lastPullTsRef = useRef<number>(0);
  const syncTimer = useRef<number | null>(null);

  const pushToCloud = useCallback(
    async (targetSyncId: string, payload: ProgressState, keepalive = false): Promise<boolean> => {
      const activeGist = gistConfigRef.current;
      if (!keepalive) setSyncStatus('saving');

      if (activeGist) {
        const ok = await pushProgressToGist(activeGist, payload, keepalive);
        if (ok) {
          cloudAvailableRef.current = true;
          dirtyCloudRef.current = false;
          if (!keepalive) {
            setCloudProvider('github-gist');
            setSyncStatus('synced');
            setLastSyncedAt(
              new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            );
          }
          return true;
        }
        if (!keepalive) setSyncStatus('offline');
        return false;
      }

      try {
        const res = await fetch(`/api/progress?syncId=${encodeURIComponent(targetSyncId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, updatedAt: Date.now() }),
          keepalive,
        });
        if (res.ok) {
          cloudAvailableRef.current = true;
          dirtyCloudRef.current = false;
          if (!keepalive) {
            setCloudProvider('server-kv');
            setSyncStatus('synced');
            setLastSyncedAt(
              new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            );
          }
          return true;
        }
        cloudAvailableRef.current = false;
        if (!keepalive) {
          setCloudProvider('local');
          setSyncStatus('offline');
        }
        return false;
      } catch {
        cloudAvailableRef.current = false;
        if (!keepalive) {
          setCloudProvider('local');
          setSyncStatus('offline');
        }
        return false;
      }
    },
    [],
  );

  const applyRemoteProgress = useCallback(
    (
      remote: Partial<ProgressState>,
      forceOverwrite: boolean,
      targetSyncId: string,
    ): { applied: boolean } => {
      const cleanRemote: ProgressState = {
        hist: remote.hist || {},
        runs: remote.runs || {},
        last: remote.last || '',
        labsPassed: remote.labsPassed || {},
        codeDrafts: remote.codeDrafts || {},
      };

      const local = progressRef.current;
      const localWeight = computeProgressWeight(local);
      const remoteWeight = computeProgressWeight(cleanRemote);

      if (forceOverwrite) {
        // Always merge so pulling from cloud can never erase richer local progress
        const nextState = mergeProgressStates(local, cleanRemote);
        progressRef.current = nextState;
        setProgress(nextState);
        saveLocalSync(nextState);
        void saveProgressToIdb(nextState);
        if (computeProgressWeight(nextState) > remoteWeight) {
          void pushToCloud(targetSyncId, nextState);
        }
        return { applied: true };
      }

      const merged = mergeProgressStates(local, cleanRemote);
      const mergedWeight = computeProgressWeight(merged);
      if (mergedWeight > localWeight) {
        progressRef.current = merged;
        setProgress(merged);
        saveLocalSync(merged);
        void saveProgressToIdb(merged);
        if (mergedWeight > remoteWeight) {
          void pushToCloud(targetSyncId, merged);
        }
        return { applied: true };
      }
      if (localWeight > remoteWeight) {
        void pushToCloud(targetSyncId, local);
      }
      return { applied: false };
    },
    [pushToCloud],
  );

  const pullFromCloud = useCallback(
    async (targetSyncId: string, forceOverwrite = false): Promise<{ ok: boolean; found: boolean; applied: boolean }> => {
      lastPullTsRef.current = Date.now();
      const activeGist = gistConfigRef.current;

      if (activeGist) {
        const res = await pullProgressFromGist(activeGist);
        if (!res.ok) {
          setSyncStatus('offline');
          return { ok: false, found: false, applied: false };
        }
        cloudAvailableRef.current = true;
        setCloudProvider('github-gist');
        setSyncStatus('synced');
        setLastSyncedAt(
          new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        );
        if (!res.exists || !res.data) {
          if (computeProgressWeight(progressRef.current) > 0) {
            void pushToCloud(targetSyncId, progressRef.current);
          }
          return { ok: true, found: false, applied: false };
        }
        const { applied } = applyRemoteProgress(res.data, forceOverwrite, targetSyncId);
        return { ok: true, found: true, applied };
      }

      try {
        const res = await fetch(`/api/progress?syncId=${encodeURIComponent(targetSyncId)}`);
        if (!res.ok) {
          cloudAvailableRef.current = false;
          setCloudProvider('local');
          setSyncStatus('offline');
          return { ok: false, found: false, applied: false };
        }
        const body = await res.json();
        cloudAvailableRef.current = true;
        setCloudProvider('server-kv');
        setSyncStatus('synced');
        if (!body?.exists || !body.data) {
          if (computeProgressWeight(progressRef.current) > 0) {
            void pushToCloud(targetSyncId, progressRef.current);
          }
          return { ok: true, found: false, applied: false };
        }
        const { applied } = applyRemoteProgress(body.data as Partial<ProgressState>, forceOverwrite, targetSyncId);
        if (applied) {
          setLastSyncedAt(
            new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          );
        }
        return { ok: true, found: true, applied };
      } catch {
        cloudAvailableRef.current = false;
        setCloudProvider('local');
        setSyncStatus('offline');
        return { ok: false, found: false, applied: false };
      }
    },
    [applyRemoteProgress, pushToCloud],
  );

  // Hydrate progress & Gist cloud config from IndexedDB backup if mobile browser cleared localStorage
  useEffect(() => {
    let cancelled = false;
    void loadProgressFromIdb().then((fromIdb) => {
      if (cancelled || !fromIdb) return;
      const local = progressRef.current;
      if (computeProgressWeight(fromIdb) > computeProgressWeight(local)) {
        const merged = mergeProgressStates(local, fromIdb);
        progressRef.current = merged;
        setProgress(merged);
        saveLocalSync(merged);
      } else if (computeProgressWeight(local) > computeProgressWeight(fromIdb)) {
        void saveProgressToIdb(local);
      }
    });

    if (!gistConfigRef.current) {
      void loadGistConfigFromIdb().then((idbCfg) => {
        if (cancelled || !idbCfg || gistConfigRef.current) return;
        gistConfigRef.current = idbCfg;
        setGistConfigState(idbCfg);
        saveGistConfigLocal(idbCfg);
        cloudAvailableRef.current = true;
        setCloudProvider('github-gist');
        void pullFromCloud(syncIdRef.current, false);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [pullFromCloud]);

  // Sync on mount for active cloud backend
  useEffect(() => {
    const hasUrlSync = sanitizeSyncId(new URLSearchParams(window.location.search).get('sync') || '').length >= 3;
    void pullFromCloud(syncIdRef.current, hasUrlSync || initialGist.fromHash);
  }, [initialGist.fromHash, pullFromCloud]);

  // Flush unsaved changes on hide/close AND auto-pull latest cloud changes when returning to tab
  useEffect(() => {
    const flushNow = () => {
      const snap = progressRef.current;
      saveLocalSync(snap);
      void saveProgressToIdb(snap);
      if (dirtyCloudRef.current && (gistConfigRef.current || cloudAvailableRef.current !== false)) {
        if (syncTimer.current) {
          window.clearTimeout(syncTimer.current);
          syncTimer.current = null;
        }
        void pushToCloud(syncIdRef.current, snap, true);
      }
    };
    const pullIfStale = () => {
      if (!gistConfigRef.current && cloudAvailableRef.current !== true) return;
      if (Date.now() - lastPullTsRef.current < 12_000) return;
      void pullFromCloud(syncIdRef.current, false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
      else if (document.visibilityState === 'visible') pullIfStale();
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('focus', pullIfStale);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('focus', pullIfStale);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pullFromCloud, pushToCloud]);

  const connectGitHubGist = useCallback(
    async (rawToken: string): Promise<{ ok: boolean; existed?: boolean; gistId?: string; error?: string }> => {
      setSyncStatus('saving');
      const res = await findOrCreateGitHubGist(rawToken, progressRef.current);
      if (!res.ok) {
        setSyncStatus(gistConfigRef.current ? 'synced' : 'offline');
        return { ok: false, error: res.error };
      }
      gistConfigRef.current = res.config;
      setGistConfigState(res.config);
      saveGistConfigLocal(res.config);
      void saveGistConfigToIdb(res.config);
      cloudAvailableRef.current = true;
      setCloudProvider('github-gist');
      if (res.existed) {
        await pullFromCloud(syncIdRef.current, false);
      } else {
        setSyncStatus('synced');
        setLastSyncedAt(
          new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        );
      }
      return { ok: true, existed: res.existed, gistId: res.config.gistId };
    },
    [pullFromCloud],
  );

  const disconnectGitHubGist = useCallback(() => {
    gistConfigRef.current = null;
    setGistConfigState(null);
    saveGistConfigLocal(null);
    void saveGistConfigToIdb(null);
    cloudAvailableRef.current = null;
    setCloudProvider('local');
    setSyncStatus('offline');
  }, []);

  const getGistBindUrl = useCallback((): string | null => {
    const cfg = gistConfigRef.current;
    if (!cfg) return null;
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}${encodeGistShareHash(cfg)}`;
  }, []);

  const setSyncId = useCallback(
    async (nextRaw: string): Promise<{ ok: boolean; found: boolean; applied: boolean }> => {
      const cleaned = sanitizeSyncId(nextRaw);
      if (cleaned.length < 3) return { ok: false, found: false, applied: false };
      syncIdRef.current = cleaned;
      setSyncIdState(cleaned);
      try {
        localStorage.setItem(SYNC_ID_KEY, cleaned);
        const url = new URL(window.location.href);
        url.searchParams.set('sync', cleaned);
        window.history.replaceState({}, '', url.toString());
      } catch {
        /* ignore */
      }
      return pullFromCloud(cleaned, true);
    },
    [pullFromCloud],
  );

  const persist = useCallback(
    (next: ProgressState) => {
      saveLocalSync(next);
      void saveProgressToIdb(next);
      if (!gistConfigRef.current && cloudAvailableRef.current === false) {
        setSyncStatus('offline');
        return;
      }
      dirtyCloudRef.current = true;
      setSyncStatus('saving');
      if (syncTimer.current) window.clearTimeout(syncTimer.current);
      syncTimer.current = window.setTimeout(() => {
        syncTimer.current = null;
        void pushToCloud(syncIdRef.current, progressRef.current);
      }, gistConfigRef.current ? 550 : 300);
    },
    [pushToCloud],
  );

  const updateProgress = useCallback(
    (updater: (prev: ProgressState) => ProgressState) => {
      const next = updater(progressRef.current);
      progressRef.current = next;
      setProgress(next);
      persist(next);
    },
    [persist],
  );

  const openRun = useCallback(
    (key: string, fresh = false): PracticeRun | null => {
      const current = progressRef.current;
      let run: PracticeRun | null = current.runs[key] ?? null;
      if (!run || fresh) {
        run = createRun(data, key, current.hist);
      }
      if (!run) return null;
      const finalRun = run;
      const next: ProgressState = {
        ...current,
        last: key,
        runs: { ...current.runs, [key]: finalRun },
      };
      progressRef.current = next;
      setProgress(next);
      persist(next);
      return finalRun;
    },
    [data, persist],
  );

  const updateRun = useCallback(
    (key: string, updater: (run: PracticeRun, hist: Record<string, 0 | 1>) => { run: PracticeRun; hist?: Record<string, 0 | 1> }) => {
      updateProgress((prev) => {
        const current = prev.runs[key];
        if (!current) return prev;
        const { run, hist } = updater(current, prev.hist);
        return {
          ...prev,
          hist: hist ?? prev.hist,
          runs: { ...prev.runs, [key]: run },
        };
      });
    },
    [updateProgress],
  );

  const setAnswerValue = useCallback(
    (runKey: string, qid: string, slot: number, val: string | number) => {
      updateRun(runKey, (run) => {
        const prevArr = [...(run.vals[qid] || [])];
        prevArr[slot] = val;
        return { run: { ...run, vals: { ...run.vals, [qid]: prevArr } } };
      });
    },
    [updateRun],
  );

  const selectAndRevealChoice = useCallback(
    (runKey: string, qid: string, origIdx: number) => {
      const q = data.quiz[qid];
      if (!q || q.t !== 0) return;
      updateRun(runKey, (run, hist) => {
        const nextVals = { ...run.vals, [qid]: [origIdx] };
        const nextOpen = { ...run.open, [qid]: true };
        const ok = origIdx === 'ABCD'.indexOf(q.ans);
        const grade: 0 | 1 = ok ? 1 : 0;
        const nextG = { ...run.g, [qid]: grade };
        const nextHist = { ...hist, [qid]: run.guessed[qid] ? 0 : grade };
        return {
          run: { ...run, vals: nextVals, open: nextOpen, g: nextG },
          hist: nextHist,
        };
      });
    },
    [data.quiz, updateRun],
  );

  const revealAnswer = useCallback(
    (runKey: string, qid: string, skip = false, autoGradeBlank = false) => {
      const q = data.quiz[qid];
      if (!q) return;
      updateRun(runKey, (run, hist) => {
        const nextOpen = { ...run.open, [qid]: true };
        if (q.t !== 0) {
          if (q.t === 1 && autoGradeBlank && !skip) {
            const vals = run.vals[qid] || [];
            const hasTyped = vals.some((v) => String(v ?? '').trim().length > 0);
            if (hasTyped) {
              const matched = isBlankAnswerMatch(vals, q.ans, q.nb || 1);
              const grade: 0 | 1 = matched ? 1 : 0;
              return {
                run: { ...run, open: nextOpen, g: { ...run.g, [qid]: grade } },
                hist: { ...hist, [qid]: grade },
              };
            }
          }
          return { run: { ...run, open: nextOpen } };
        }
        const ok = isChoiceCorrect(q, run);
        const guessed = { ...run.guessed };
        if (skip && ok) guessed[qid] = true;
        const grade: 0 | 1 = ok ? 1 : 0;
        const nextG = { ...run.g, [qid]: grade };
        const nextHist = { ...hist, [qid]: guessed[qid] ? 0 : grade };
        return {
          run: { ...run, open: nextOpen, guessed, g: nextG },
          hist: nextHist,
        };
      });
    },
    [data.quiz, updateRun],
  );

  const batchCheckAnswered = useCallback(
    (runKey: string): { checked: number; passed: number; failed: number; subjectiveOpened: number } => {
      const current = progressRef.current.runs[runKey];
      if (!current) return { checked: 0, passed: 0, failed: 0, subjectiveOpened: 0 };

      let checked = 0;
      let passed = 0;
      let failed = 0;
      let subjectiveOpened = 0;

      const nextOpen = { ...current.open };
      const nextG = { ...current.g };
      const nextHist = { ...progressRef.current.hist };

      for (const id of current.list) {
        const q = data.quiz[id];
        if (!q) continue;
        const vals = current.vals[id] || [];
        const hasAnyAnswer =
          q.t === 0
            ? vals[0] !== undefined && vals[0] !== null && vals[0] !== ''
            : vals.some((v) => String(v ?? '').trim().length > 0);
        if (!hasAnyAnswer) continue;

        // Skip questions already graded
        if (nextG[id] !== undefined) continue;

        nextOpen[id] = true;
        if (q.t === 0) {
          const ok = isChoiceCorrect(q, current);
          const grade: 0 | 1 = ok ? 1 : 0;
          nextG[id] = grade;
          nextHist[id] = current.guessed[id] ? 0 : grade;
          checked += 1;
          if (grade === 1) passed += 1;
          else failed += 1;
        } else if (q.t === 1) {
          const ok = isBlankAnswerMatch(vals, q.ans, q.nb || 1);
          const grade: 0 | 1 = ok ? 1 : 0;
          nextG[id] = grade;
          nextHist[id] = grade;
          checked += 1;
          if (grade === 1) passed += 1;
          else failed += 1;
        } else {
          if (!current.open[id]) {
            checked += 1;
            subjectiveOpened += 1;
          }
        }
      }

      if (checked > 0) {
        const nextRun: PracticeRun = { ...current, open: nextOpen, g: nextG };
        const nextProgress: ProgressState = {
          ...progressRef.current,
          hist: nextHist,
          runs: { ...progressRef.current.runs, [runKey]: nextRun },
        };
        progressRef.current = nextProgress;
        setProgress(nextProgress);
        persist(nextProgress);
      }

      return { checked, passed, failed, subjectiveOpened };
    },
    [data.quiz, persist],
  );

  const selfGrade = useCallback(
    (runKey: string, qid: string, grade: 0 | 1) => {
      updateRun(runKey, (run, hist) => {
        const nextG = { ...run.g, [qid]: grade };
        const nextHist = { ...hist, [qid]: run.guessed[qid] ? 0 : grade };
        return { run: { ...run, g: nextG }, hist: nextHist };
      });
    },
    [updateRun],
  );

  const toggleGuessed = useCallback(
    (runKey: string, qid: string) => {
      updateRun(runKey, (run, hist) => {
        const nowGuessed = !run.guessed[qid];
        const guessed = { ...run.guessed, [qid]: nowGuessed };
        const nextHist: Record<string, 0 | 1> = { ...hist, [qid]: nowGuessed ? 0 : (run.g[qid] ?? 1) };
        return { run: { ...run, guessed }, hist: nextHist };
      });
    },
    [updateRun],
  );

  const submitExam = useCallback(
    (runKey: string) => {
      updateRun(runKey, (run, hist) => {
        const nextG = { ...run.g };
        const nextHist = { ...hist };
        for (const id of run.list) {
          const q = data.quiz[id];
          if (q?.t === 0) {
            const g: 0 | 1 = isChoiceCorrect(q, run) ? 1 : 0;
            nextG[id] = g;
            nextHist[id] = run.guessed[id] ? 0 : g;
          }
        }
        return {
          run: { ...run, sub: true, pos: 0, g: nextG },
          hist: nextHist,
        };
      });
    },
    [data.quiz, updateRun],
  );

  const setPosition = useCallback(
    (runKey: string, pos: number) => {
      updateRun(runKey, (run) => ({
        run: { ...run, pos: Math.max(0, Math.min(pos, run.list.length - 1)) },
      }));
    },
    [updateRun],
  );

  const markLabPassed = useCallback(
    (labId: string) => {
      updateProgress((prev) => ({
        ...prev,
        labsPassed: { ...prev.labsPassed, [labId]: true },
      }));
    },
    [updateProgress],
  );

  const saveCodeDraft = useCallback(
    (draftKey: string, code: string) => {
      updateProgress((prev) => ({
        ...prev,
        codeDrafts: { ...prev.codeDrafts, [draftKey]: code },
      }));
    },
    [updateProgress],
  );

  const markTypePassed = useCallback(
    (questionType: number): number => {
      const ids = Object.keys(data.quiz).filter((id) => data.quiz[id].t === questionType);
      if (!ids.length) return 0;
      let added = 0;
      updateProgress((prev) => {
        const nextHist: Record<string, 0 | 1> = { ...prev.hist };
        for (const id of ids) {
          if (nextHist[id] === undefined) added += 1;
          if (nextHist[id] !== 1) nextHist[id] = 1;
        }
        return {
          ...prev,
          hist: nextHist,
        };
      });
      return added;
    },
    [data.quiz, updateProgress],
  );

  const exportProgressJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(progressRef.current, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `项目实训备考进度_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const encodeProgressCode = useCallback((): string => {
    const json = JSON.stringify(progressRef.current);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return `EXAM1:${btoa(bin)}`;
  }, []);

  const importProgressJson = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim();
      let jsonText = trimmed;
      if (trimmed.startsWith('EXAM1:')) {
        const bin = atob(trimmed.slice(6).trim());
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        jsonText = new TextDecoder().decode(bytes);
      }
      const parsed = JSON.parse(jsonText) as Partial<ProgressState>;
      const next: ProgressState = {
        hist: parsed.hist || {},
        runs: parsed.runs || {},
        last: parsed.last || '',
        labsPassed: parsed.labsPassed || {},
        codeDrafts: parsed.codeDrafts || {},
      };
      progressRef.current = next;
      setProgress(next);
      persist(next);
    },
    [persist],
  );

  return {
    progress,
    storageEnv,
    cloudProvider,
    gistConfig,
    syncId,
    syncStatus,
    lastSyncedAt,
    setSyncId,
    connectGitHubGist,
    disconnectGitHubGist,
    getGistBindUrl,
    pullFromCloud: () => pullFromCloud(syncIdRef.current, true),
    pushToCloud: () => pushToCloud(syncIdRef.current, progressRef.current),
    openRun,
    setAnswerValue,
    selectAndRevealChoice,
    revealAnswer,
    batchCheckAnswered,
    selfGrade,
    toggleGuessed,
    submitExam,
    setPosition,
    markLabPassed,
    saveCodeDraft,
    markTypePassed,
    encodeProgressCode,
    exportProgressJson,
    importProgressJson,
  };
}
