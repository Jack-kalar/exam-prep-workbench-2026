import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Link2,
  Smartphone,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { sanitizeSyncId } from '../store/useExamStore';
import type { StorageEnvironmentInfo } from '../lib/localBackup';
import type { GistCloudConfig } from '../lib/gistSync';

interface Props {
  open: boolean;
  cloudProvider: 'github-gist' | 'server-kv' | 'local';
  gistConfig: GistCloudConfig | null;
  syncId: string;
  syncStatus: 'idle' | 'saving' | 'synced' | 'offline';
  storageEnv: StorageEnvironmentInfo;
  lastSyncedAt: string | null;
  checkedCount: number;
  savedRunsCount: number;
  labsCount: number;
  onClose: () => void;
  onChangeSyncId: (nextId: string) => Promise<{ ok: boolean; found: boolean; applied: boolean }>;
  onConnectGist: (token: string) => Promise<{ ok: boolean; existed?: boolean; gistId?: string; error?: string }>;
  onDisconnectGist: () => void;
  onGetGistBindUrl: () => string | null;
  onPull: () => Promise<{ ok: boolean; found: boolean; applied: boolean }>;
  onPush: () => Promise<boolean>;
  onGetProgressCode: () => string;
  onMarkChoicesPassed: () => number;
  onExport: () => void;
  onImport: (jsonText: string) => void;
}

const GITHUB_TOKEN_CREATE_URL =
  'https://github.com/settings/tokens/new?description=exam-prep-workbench-sync&scopes=gist';

export function SyncModal({
  open,
  cloudProvider,
  gistConfig,
  syncId,
  syncStatus,
  storageEnv,
  lastSyncedAt,
  checkedCount,
  savedRunsCount,
  labsCount,
  onClose,
  onChangeSyncId,
  onConnectGist,
  onDisconnectGist,
  onGetGistBindUrl,
  onPull,
  onPush,
  onGetProgressCode,
  onMarkChoicesPassed,
  onExport,
  onImport,
}: Props) {
  const [inputId, setInputId] = useState(syncId);
  const [tokenInput, setTokenInput] = useState('');
  const [pasteCode, setPasteCode] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setInputId(syncId);
  }, [syncId]);

  if (!open) return null;

  const isGistConnected = cloudProvider === 'github-gist' && Boolean(gistConfig);
  const isServerKv = cloudProvider === 'server-kv';

  const kvShareUrl = (() => {
    const u = new URL(window.location.href);
    u.hash = '';
    u.searchParams.set('sync', syncId);
    return u.toString();
  })();

  const gistBindUrl = onGetGistBindUrl();

  const handleApplyId = async () => {
    const clean = sanitizeSyncId(inputId);
    if (clean.length < 3) {
      setMessage({ text: '同步口令至少 3 位（仅支持英文字母、数字、- 和 _）。', error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    const res = await onChangeSyncId(clean);
    setBusy(false);
    if (!res.ok) {
      setMessage({ text: '当前无法连接云端，口令已记录在本地。', error: true });
    } else if (res.found) {
      setMessage({ text: `已切换到口令「${clean}」，并拉取了云端保存的做题记录！` });
    } else {
      await onPush();
      setMessage({ text: `已启用新口令「${clean}」，并把当前进度备份到了云端！` });
    }
  };

  const handleConnectGist = async () => {
    if (!tokenInput.trim()) {
      setMessage({ text: '请先粘贴从 GitHub 生成的 ghp_... 同步令牌。', error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    const res = await onConnectGist(tokenInput);
    setBusy(false);
    if (!res.ok) {
      setMessage({ text: res.error || '绑定失败，请确认令牌已勾选 gist 权限。', error: true });
      return;
    }
    setTokenInput('');
    setMessage({
      text: res.existed
        ? '已成功连接到你已有的 GitHub 私有云存档，并自动合并同步了做题记录！'
        : '已为你自动创建 GitHub 私有云存档并开启后台自动保存！现在可点击下方「复制手机一键绑定链接」同步手机。',
    });
  };

  const handleCopyBindLink = (urlToCopy: string) => {
    navigator.clipboard.writeText(urlToCopy).catch(() => {});
    setCopiedLink(true);
    void onPush();
    setMessage({
      text: '已同步最新进度并复制专属绑定链接！发到手机浏览器打开一次，以后手机和电脑做题都会自动后台同步。',
    });
    setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleCopyProgressCode = () => {
    const code = onGetProgressCode();
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(true);
    setMessage({ text: '已复制离线进度迁移码，可发到微信/备忘录在另一台设备粘贴恢复。' });
    setTimeout(() => setCopiedCode(false), 2200);
  };

  const handleRestoreProgressCode = () => {
    if (!pasteCode.trim()) {
      setMessage({ text: '请先粘贴以 EXAM1: 开头的进度迁移码或 JSON 文本。', error: true });
      return;
    }
    try {
      onImport(pasteCode);
      setPasteCode('');
      setMessage({ text: '进度恢复成功！所有答题记录、错题和实验状态已更新。' });
    } catch {
      setMessage({ text: '进度码格式无效，请确认完整复制了全部字符。', error: true });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-[500px] overflow-y-auto rounded-2xl border border-[var(--ws-line)] bg-[var(--ws-raised)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--ws-line)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Cloud className="size-4 text-violet-600 dark:text-violet-400" />
            <h3 className="text-[15px] font-bold text-[var(--ws-ink)]">后台云端自动保存与手机同步</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-7 place-items-center rounded-lg text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-[13px]">
          {/* Current Status Card */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-tint)] px-3.5 py-2.5">
            <div>
              <div className="font-semibold text-[var(--ws-ink)]">
                当前记录：{checkedCount} 题已核对 · {savedRunsCount} 组练习 · {labsCount} 实验通关
              </div>
              <div className="mt-0.5 text-[11.5px] text-[var(--ws-ink-mute)]">
                {isGistConnected && syncStatus === 'synced'
                  ? `GitHub 私有云自动同步中${lastSyncedAt ? `（最近同步 ${lastSyncedAt}）` : ''}`
                  : isServerKv && syncStatus === 'synced'
                    ? `云端自动同步已开启${lastSyncedAt ? `（最近同步 ${lastSyncedAt}）` : ''}`
                    : syncStatus === 'saving'
                      ? '正在同步保存至云端…'
                      : !storageEnv.localStorageOk
                        ? '警告：无痕模式下无法保存本地记录，请绑定 GitHub 云同步或换普通浏览器！'
                        : '当前仅保存在本机（localStorage + IndexedDB），下方开启 GitHub 私有云即可手机与电脑自动同步'}
              </div>
            </div>
            <span
              className={`size-2.5 shrink-0 rounded-full ${
                !storageEnv.localStorageOk && !isGistConnected
                  ? 'bg-rose-500'
                  : syncStatus === 'synced'
                    ? 'bg-emerald-500'
                    : syncStatus === 'saving'
                      ? 'bg-amber-500'
                      : 'bg-sky-500'
              }`}
            />
          </div>

          {/* GitHub Private Gist Auto-Sync Section */}
          {isGistConnected ? (
            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  <Link2 className="size-4" /> GitHub 私有云同步已生效
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onDisconnectGist();
                    setMessage({ text: '已断开 GitHub 云同步（本地与云端已有记录均不会删除）。' });
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--ws-ink-mute)] hover:bg-[var(--ws-tint)] hover:text-rose-600 cursor-pointer"
                >
                  <Unlink className="size-3" /> 断开
                </button>
              </div>
              <p className="text-[12px] leading-relaxed text-[var(--ws-ink-soft)]">
                每次答题、核对、通关实验都会自动保存在你的 GitHub 私有存档（<code className="font-mono text-[11px]">{gistConfig?.gistId.slice(0, 10)}…</code>）。切回页面时会自动拉取另一台设备的最新进度。
              </p>

              {gistBindUrl && (
                <div className="rounded-lg border border-violet-500/30 bg-[var(--ws-raised)] p-3">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-violet-700 dark:text-violet-300">
                    <Smartphone className="size-4" /> 手机一键绑定链接（个人专属，请勿外传）
                  </div>
                  <p className="mt-1 text-[11.5px] text-[var(--ws-ink-mute)]">
                    复制发到手机浏览器打开一次即可永久绑定；之后手机和电脑直接刷题自动同步：
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-lg border border-[var(--ws-line)] bg-[var(--ws-tint)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ws-ink-soft)]">
                      {gistBindUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopyBindLink(gistBindUrl)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[12px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
                    >
                      {copiedLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                      {copiedLink ? '已复制' : '复制绑定链接'}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const r = await onPull();
                    setBusy(false);
                    setMessage(
                      r.ok
                        ? { text: r.found ? '已从 GitHub 私有云拉取并合并最新记录！' : '云端暂无更旧记录，已就绪。' }
                        : { text: '拉取失败，请检查网络连接。', error: true },
                    );
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] font-medium text-[var(--ws-ink)] hover:border-violet-400 cursor-pointer"
                >
                  <CloudDownload className="size-4 text-violet-600" /> 拉取云端记录
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const ok = await onPush();
                    setBusy(false);
                    setMessage(
                      ok
                        ? { text: '已立即将全部进度保存到 GitHub 私有云！' }
                        : { text: '上传失败，进度已保留在本机，联网后会自动重试。', error: true },
                    );
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] font-medium text-[var(--ws-ink)] hover:border-violet-400 cursor-pointer"
                >
                  <CloudUpload className="size-4 text-emerald-600" /> 立即上传云端
                </button>
              </div>
            </div>
          ) : !isServerKv ? (
            <div className="space-y-3 rounded-xl border border-violet-500/30 bg-violet-600/[0.06] p-3.5">
              <div className="flex items-center gap-1.5 font-bold text-violet-700 dark:text-violet-300">
                <KeyRound className="size-4" /> 开启 GitHub 私有云自动保存（免费 · 手机/电脑互通）
              </div>
              <p className="text-[12px] leading-relaxed text-[var(--ws-ink-soft)]">
                仅需 15 秒绑定一次，以后手机和电脑每次做题都会<strong>自动存到你自己的 GitHub 私有 Gist</strong>，切换设备自动同步，再也不丢记录：
              </p>
              <a
                href={GITHUB_TOKEN_CREATE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-violet-500/40 bg-[var(--ws-raised)] px-3.5 py-2 text-[12.5px] font-semibold text-violet-700 hover:bg-violet-50 dark:text-violet-300"
              >
                <span>第 1 步：点此去 GitHub 一键生成同步令牌（仅勾选 gist）</span>
                <ExternalLink className="size-3.5 shrink-0" />
              </a>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="第 2 步：粘贴生成的 ghp_... 令牌"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-raised)] px-3 py-2 font-mono text-[12.5px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConnectGist()}
                  className="shrink-0 rounded-xl bg-violet-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? '连接中…' : '开启同步'}
                </button>
              </div>
            </div>
          ) : (
            /* Cloudflare KV / Local Server Mode */
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block font-semibold text-[var(--ws-ink)]">专属云端同步口令（手机与电脑填同一个即可互通）</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inputId}
                    onChange={(e) => setInputId(e.target.value)}
                    placeholder="例如：jack-exam-2026"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] px-3 py-2 font-mono text-[13px] text-[var(--ws-ink)] focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApplyId()}
                    className="shrink-0 rounded-xl bg-violet-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                  >
                    切换/绑定
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-violet-500/30 bg-violet-600/[0.06] p-3.5">
                <div className="flex items-center gap-1.5 font-semibold text-violet-700 dark:text-violet-300">
                  <Smartphone className="size-4" /> 一键同步到手机浏览器
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--ws-ink-soft)]">
                    {kvShareUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyBindLink(kvShareUrl)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[12px] font-semibold text-white hover:bg-violet-700 cursor-pointer"
                  >
                    {copiedLink ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copiedLink ? '已复制' : '复制链接'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const r = await onPull();
                    setBusy(false);
                    setMessage({ text: r.found ? '已从云端拉取最新做题记录！' : '云端该口令下还没有记录，可先点击上传。' });
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] font-medium text-[var(--ws-ink)] hover:border-violet-400 cursor-pointer"
                >
                  <CloudDownload className="size-4 text-violet-500" /> 拉取云端记录
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const ok = await onPush();
                    setBusy(false);
                    setMessage(
                      ok
                        ? { text: '已将当前进度立即上传至云端！' }
                        : { text: '云端上传失败，已保留在浏览器本地。', error: true },
                    );
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] font-medium text-[var(--ws-ink)] hover:border-violet-400 cursor-pointer"
                >
                  <CloudUpload className="size-4 text-emerald-500" /> 立即上传云端
                </button>
              </div>
            </div>
          )}

          {/* Offline Clipboard Code & JSON Backup */}
          <details className="rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] p-3">
            <summary className="cursor-pointer select-none text-[12.5px] font-semibold text-[var(--ws-ink-soft)]">
              离线进度码 / JSON 文件备份（可选兜底）
            </summary>
            <div className="mt-3 space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pasteCode}
                  onChange={(e) => setPasteCode(e.target.value)}
                  placeholder="粘贴 EXAM1:... 进度码"
                  className="min-w-0 flex-1 rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--ws-ink)] focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleRestoreProgressCode}
                  className="shrink-0 rounded-lg border border-sky-500/40 bg-[var(--ws-raised)] px-3 py-1.5 text-[12px] font-semibold text-sky-700 hover:bg-sky-500/10 dark:text-sky-300 cursor-pointer"
                >
                  恢复
                </button>
                <button
                  type="button"
                  onClick={handleCopyProgressCode}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-sky-700 cursor-pointer"
                >
                  {copiedCode ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedCode ? '已复制' : '复制'}
                </button>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--ws-line-soft)] pt-2.5 text-[12px]">
                <span className="text-[var(--ws-ink-mute)]">JSON 文件备份：</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onExport}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--ws-line)] px-2.5 py-1 text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] cursor-pointer"
                  >
                    <Download className="size-3.5" /> 导出
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--ws-line)] px-2.5 py-1 text-[var(--ws-ink-soft)] hover:bg-[var(--ws-tint)] cursor-pointer"
                  >
                    <Upload className="size-3.5" /> 导入
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const rd = new FileReader();
                      rd.onload = () => {
                        try {
                          onImport(String(rd.result || ''));
                          setMessage({ text: '已导入本地 JSON 备份并同步！' });
                        } catch {
                          setMessage({ text: 'JSON 文件格式无效。', error: true });
                        }
                      };
                      rd.readAsText(f);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ws-line-soft)] pt-2.5 text-[12px]">
                <span className="text-[var(--ws-ink-mute)]">换设备/清缓存补录进度：</span>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        '将全部 103 道选择题补标为「已通过」？（不会覆盖你已有的其他题目记录，后续仍可随时回看或重刷）',
                      )
                    ) {
                      onMarkChoicesPassed();
                      setMessage({ text: '已补标全部 103 道选择题为已通过，并自动保存！' });
                    }
                  }}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300 cursor-pointer"
                >
                  一键补标 103 选择题已完成
                </button>
              </div>
            </div>
          </details>

          {message && (
            <div
              className={`rounded-xl px-3 py-2 text-[12px] font-medium ${
                message.error
                  ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {message.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
