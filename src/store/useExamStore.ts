import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExamData, PracticeRun, ProgressState } from '../types';
import { isChoiceCorrect, questionTitle, shuffle, TYPE_NAMES } from '../lib/examHelpers';
import {
  computeProgressWeight,
  detectStorageEnvironment,
  loadProgressFromIdb,
  mergeProgressStates,
  saveProgressToIdb,
} from '../lib/localBackup';

const STORAGE_KEY = 'exam-workbench-2026-12-21-v1';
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
    const generated = `exam-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(SYNC_ID_KEY, generated);
    return generated;
  } catch {
    return 'exam-default';
  }
}

function loadLocal(): ProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    return {
      hist: parsed.hist || {},
      runs: parsed.runs || {},
      last: parsed.last || '',
      labsPassed: parsed.labsPassed || {},
      codeDrafts: parsed.codeDrafts || {},
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

function saveLocalSync(next: ProgressState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function buildRunSpec(data: ExamData, key: string, hist: Record<string, 0 | 1>): { name: string; list: string[]; exam: boolean } | null {
  const origIds = Object.keys(data.quiz).filter((id) => !id.startsWith('V'));
  if (key === 'start') return { name: '15 分钟摸底自测', list: data.start, exam: true };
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
  const [syncId, setSyncIdState] = useState<string>(resolveInitialSyncId);
  const syncIdRef = useRef<string>(syncId);
  syncIdRef.current = syncId;

  const [progress, setProgress] = useState<ProgressState>(loadLocal);
  const progressRef = useRef<ProgressState>(progress);
  progressRef.current = progress;

  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'synced' | 'offline'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const cloudAvailableRef = useRef<boolean | null>(null);
  const dirtyCloudRef = useRef<boolean>(false);
  const syncTimer = useRef<number | null>(null);

  const pushToCloud = useCallback(
    async (targetSyncId: string, payload: ProgressState, keepalive = false): Promise<boolean> => {
      if (!keepalive) setSyncStatus('saving');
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
            setSyncStatus('synced');
            setLastSyncedAt(
              new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            );
          }
          return true;
        }
        cloudAvailableRef.current = false;
        if (!keepalive) setSyncStatus('offline');
        return false;
      } catch {
        cloudAvailableRef.current = false;
        if (!keepalive) setSyncStatus('offline');
        return false;
      }
    },
    [],
  );

  const pullFromCloud = useCallback(
    async (targetSyncId: string, forceOverwrite = false): Promise<{ ok: boolean; found: boolean; applied: boolean }> => {
      try {
        const res = await fetch(`/api/progress?syncId=${encodeURIComponent(targetSyncId)}`);
        if (!res.ok) {
          cloudAvailableRef.current = false;
          setSyncStatus('offline');
          return { ok: false, found: false, applied: false };
        }
        const body = await res.json();
        cloudAvailableRef.current = true;
        setSyncStatus('synced');
        if (!body?.exists || !body.data) {
          // If cloud has no record yet but device has progress, back it up right away
          if (computeProgressWeight(progressRef.current) > 0) {
            void pushToCloud(targetSyncId, progressRef.current);
          }
          return { ok: true, found: false, applied: false };
        }
        const remote = body.data as Partial<ProgressState>;
        const cleanRemote: ProgressState = {
          hist: remote.hist || {},
          runs: remote.runs || {},
          last: remote.last || '',
          labsPassed: remote.labsPassed || {},
          codeDrafts: remote.codeDrafts || {},
        };

        const local = progressRef.current;
        if (forceOverwrite || computeProgressWeight(cleanRemote) > computeProgressWeight(local)) {
          const appliedState = forceOverwrite ? cleanRemote : mergeProgressStates(local, cleanRemote);
          progressRef.current = appliedState;
          setProgress(appliedState);
          saveLocalSync(appliedState);
          void saveProgressToIdb(appliedState);
          setLastSyncedAt(
            new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          );
          return { ok: true, found: true, applied: true };
        }
        return { ok: true, found: true, applied: false };
      } catch {
        cloudAvailableRef.current = false;
        setSyncStatus('offline');
        return { ok: false, found: false, applied: false };
      }
    },
    [pushToCloud],
  );

  // Hydrate from IndexedDB backup in case mobile browser cleared localStorage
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
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync on mount for active syncId (if ?sync= is in URL, prefer cloud record when present)
  useEffect(() => {
    const hasUrlSync = sanitizeSyncId(new URLSearchParams(window.location.search).get('sync') || '').length >= 3;
    void pullFromCloud(syncIdRef.current, hasUrlSync);
  }, [pullFromCloud]);

  // Flush unsaved local/cloud changes immediately when mobile user backgrounds or closes tab
  useEffect(() => {
    const flushNow = () => {
      const snap = progressRef.current;
      saveLocalSync(snap);
      void saveProgressToIdb(snap);
      if (dirtyCloudRef.current && cloudAvailableRef.current !== false) {
        if (syncTimer.current) {
          window.clearTimeout(syncTimer.current);
          syncTimer.current = null;
        }
        void pushToCloud(syncIdRef.current, snap, true);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pushToCloud]);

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
      if (cloudAvailableRef.current === false) {
        setSyncStatus('offline');
        return;
      }
      dirtyCloudRef.current = true;
      setSyncStatus('saving');
      if (syncTimer.current) window.clearTimeout(syncTimer.current);
      syncTimer.current = window.setTimeout(() => {
        syncTimer.current = null;
        void pushToCloud(syncIdRef.current, progressRef.current);
      }, 300);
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

  const revealAnswer = useCallback(
    (runKey: string, qid: string, skip = false) => {
      const q = data.quiz[qid];
      if (!q) return;
      updateRun(runKey, (run, hist) => {
        const nextOpen = { ...run.open, [qid]: true };
        if (q.t !== 0) {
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
    syncId,
    syncStatus,
    lastSyncedAt,
    setSyncId,
    pullFromCloud: () => pullFromCloud(syncIdRef.current, true),
    pushToCloud: () => pushToCloud(syncIdRef.current, progressRef.current),
    openRun,
    setAnswerValue,
    revealAnswer,
    selfGrade,
    toggleGuessed,
    submitExam,
    setPosition,
    markLabPassed,
    saveCodeDraft,
    encodeProgressCode,
    exportProgressJson,
    importProgressJson,
  };
}
