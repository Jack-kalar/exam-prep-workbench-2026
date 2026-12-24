import { useEffect, useRef, useState } from 'react';
import { Check, Cloud, CloudDownload, CloudUpload, Copy, Download, Smartphone, Upload, X } from 'lucide-react';
import { sanitizeSyncId } from '../store/useExamStore';
import type { StorageEnvironmentInfo } from '../lib/localBackup';

interface Props {
  open: boolean;
  syncId: string;
  syncStatus: 'idle' | 'saving' | 'synced' | 'offline';
  storageEnv: StorageEnvironmentInfo;
  lastSyncedAt: string | null;
  checkedCount: number;
  savedRunsCount: number;
  labsCount: number;
  onClose: () => void;
  onChangeSyncId: (nextId: string) => Promise<{ ok: boolean; found: boolean; applied: boolean }>;
  onPull: () => Promise<{ ok: boolean; found: boolean; applied: boolean }>;
  onPush: () => Promise<boolean>;
  onGetProgressCode: () => string;
  onExport: () => void;
  onImport: (jsonText: string) => void;
}

export function SyncModal({
  open,
  syncId,
  syncStatus,
  storageEnv,
  lastSyncedAt,
  checkedCount,
  savedRunsCount,
  labsCount,
  onClose,
  onChangeSyncId,
  onPull,
  onPush,
  onGetProgressCode,
  onExport,
  onImport,
}: Props) {
  const [inputId, setInputId] = useState(syncId);
  const [pasteCode, setPasteCode] = useState('');
  const [message, setMessage] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setInputId(syncId);
  }, [syncId]);

  if (!open) return null;

  const shareUrl = (() => {
    const u = new URL(window.location.href);
    u.searchParams.set('sync', syncId);
    return u.toString();
  })();

  const handleApplyId = async () => {
    const clean = sanitizeSyncId(inputId);
    if (clean.length < 3) {
      setMessage('同步口令至少 3 位（仅支持英文字母、数字、- 和 _）。');
      return;
    }
    setBusy(true);
    setMessage('');
    const res = await onChangeSyncId(clean);
    setBusy(false);
    if (!res.ok) {
      setMessage('当前无法连接云端，口令已记录在本地。');
    } else if (res.found) {
      setMessage(`已切换到口令「${clean}」，并拉取了云端保存的做题记录！`);
    } else {
      await onPush();
      setMessage(`已启用新口令「${clean}」，并把当前进度备份到了云端！`);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    void onPush();
    setMessage('已立即上传当前进度并复制专属同步链接！发给手机浏览器打开，即可自动同步所有做题记录。');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyProgressCode = () => {
    const code = onGetProgressCode();
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(true);
    setMessage('已复制完整进度迁移码！可直接发到微信/备忘录，在另一台手机或电脑粘贴即可 100% 恢复进度。');
    setTimeout(() => setCopiedCode(false), 2200);
  };

  const handleRestoreProgressCode = () => {
    if (!pasteCode.trim()) {
      setMessage('请先粘贴之前复制的进度迁移码或 JSON 文本。');
      return;
    }
    try {
      onImport(pasteCode);
      setPasteCode('');
      setMessage('进度迁移码恢复成功！所有答题记录、错题和实验状态已更新。');
    } catch {
      setMessage('进度码格式无效，请确认完整复制了以 EXAM1: 开头的全部字符。');
    }
  };

  const isLocalOnly = syncStatus === 'offline';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-[490px] overflow-y-auto rounded-2xl border border-[var(--ws-line)] bg-[var(--ws-raised)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--ws-line)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Cloud className="size-4 text-violet-600 dark:text-violet-400" />
            <h3 className="text-[15px] font-bold text-[var(--ws-ink)]">做题记录保存与跨端同步</h3>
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
          {/* Current Status */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--ws-line)] bg-[var(--ws-tint)] px-3.5 py-2.5">
            <div>
              <div className="font-semibold text-[var(--ws-ink)]">
                当前记录：{checkedCount} 题已核对 · {savedRunsCount} 组练习 · {labsCount} 实验通关
              </div>
              <div className="mt-0.5 text-[11.5px] text-[var(--ws-ink-mute)]">
                {syncStatus === 'synced'
                  ? `云端自动同步已开启${lastSyncedAt ? `（最近同步 ${lastSyncedAt}）` : ''}`
                  : syncStatus === 'saving'
                    ? '正在保存进度…'
                    : !storageEnv.localStorageOk
                      ? '警告：无痕/隐私模式下无法保存记录，请换普通浏览器！'
                      : storageEnv.isInAppBrowser
                        ? `当前在 ${storageEnv.inAppName} 中，建议点右上角「在浏览器中打开」避免退出清空缓存`
                        : '本机 localStorage + IndexedDB 双重自动保存中（刷新/关闭不丢失）'}
              </div>
            </div>
            <span
              className={`size-2.5 shrink-0 rounded-full ${
                !storageEnv.localStorageOk
                  ? 'bg-rose-500'
                  : syncStatus === 'synced'
                    ? 'bg-emerald-500'
                    : syncStatus === 'saving'
                      ? 'bg-amber-500'
                      : 'bg-sky-500'
              }`}
            />
          </div>

          {/* Cloud Sync Section (when running on Cloudflare Worker or Local Server) */}
          {!isLocalOnly && (
            <>
              <div>
                <label className="mb-1.5 block font-semibold text-[var(--ws-ink)]">专属云端同步口令（手机与电脑填同一个即可互通）</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inputId}
                    onChange={(e) => setInputId(e.target.value)}
                    placeholder="例如：myexam2026"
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
                <p className="mt-1 text-[12px] text-[var(--ws-ink-mute)]">
                  把下面带口令的链接发到手机打开，之后手机和电脑每次答题都会自动云端保存并实时同步：
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--ws-ink-soft)]">
                    {shareUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyLink}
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
                    setMessage(r.found ? '已从云端拉取最新做题记录！' : '云端该口令下还没有记录，可先点击上传。');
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
                    setMessage(ok ? '已将当前进度立即上传至云端！' : '云端上传失败，已保留在浏览器本地。');
                  }}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--ws-line)] bg-[var(--ws-surface)] font-medium text-[var(--ws-ink)] hover:border-violet-400 cursor-pointer"
                >
                  <CloudUpload className="size-4 text-emerald-500" /> 立即上传云端
                </button>
              </div>
            </>
          )}

          {/* Universal Phone <-> PC Clipboard Code Transfer (works everywhere incl. GitHub Pages) */}
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.06] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300">
                <Smartphone className="size-4" /> 手机 / 电脑一键迁移进度码
              </div>
              <button
                type="button"
                onClick={handleCopyProgressCode}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-2.5 text-[11.5px] font-semibold text-white hover:bg-sky-700 cursor-pointer"
              >
                {copiedCode ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copiedCode ? '已复制' : '复制进度码'}
              </button>
            </div>
            <p className="mt-1 text-[11.5px] text-[var(--ws-ink-mute)]">
              当前设备每次做题都会自动保存在本地；如需换设备继续刷题，点右上角复制进度码发到微信，在另一台设备粘贴恢复即可：
            </p>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={pasteCode}
                onChange={(e) => setPasteCode(e.target.value)}
                placeholder="在此粘贴 EXAM1:... 进度码"
                className="min-w-0 flex-1 rounded-lg border border-[var(--ws-line)] bg-[var(--ws-raised)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--ws-ink)] focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleRestoreProgressCode}
                className="shrink-0 rounded-lg border border-sky-500/40 bg-[var(--ws-raised)] px-3 py-1.5 text-[12px] font-semibold text-sky-700 hover:bg-sky-500/10 dark:text-sky-300 cursor-pointer"
              >
                粘贴恢复
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--ws-line-soft)] pt-3 text-[12px]">
            <span className="text-[var(--ws-ink-mute)]">离线 JSON 备份：</span>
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
                      setMessage('已导入本地 JSON 备份并同步！');
                    } catch {
                      setMessage('JSON 文件格式无效。');
                    }
                  };
                  rd.readAsText(f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {message && (
            <div className="rounded-xl bg-emerald-500/12 px-3 py-2 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
              {message}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
