import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Loader2,
  ShieldCheck,
  KeyRound,
  Play,
  Copy,
  Check,
  Activity,
  Globe,
  Users,
  Instagram,
} from 'lucide-react';
import { SocialConnection, WebsiteLiveStats, WebsiteProbeInfo } from '../../types/socialMonitoring';
import { SOCIAL_PLATFORM_GUIDES, socialMonitoringService } from '../../services/socialMonitoringService';
import { getPublicAppOrigin } from '../../lib/runtimeConfig';
import { showToast } from '../../lib/toast';

interface SocialConnectorModalProps {
  isOpen: boolean;
  platform: 'youtube' | 'instagram' | 'tiktok' | 'website';
  workspaceId: string;
  existing?: SocialConnection | null;
  hasServerDefaultKey?: boolean;
  serverDefaults?: {
    youtube_api_key?: boolean;
    instagram_discovery?: boolean;
    instagram_oauth?: boolean;
  };
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function SocialConnectorModal({
  isOpen,
  platform,
  workspaceId,
  existing,
  hasServerDefaultKey = false,
  serverDefaults,
  onClose,
  onSaved,
}: SocialConnectorModalProps) {
  const guide = SOCIAL_PLATFORM_GUIDES[platform];

  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [followersCount, setFollowersCount] = useState('');
  const [config, setConfig] = useState<Record<string, string>>({});
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [probeInfo, setProbeInfo] = useState<WebsiteProbeInfo | null>(null);
  const [webStats, setWebStats] = useState<WebsiteLiveStats | null>(null);
  const [trackerScript, setTrackerScript] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isOAuthPending, setIsOAuthPending] = useState(false);
  const [showCustomSecretOverride, setShowCustomSecretOverride] = useState(false);
  const [showIgManualId, setShowIgManualId] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const hasIgServerOAuth = Boolean(platform === 'instagram' && serverDefaults?.instagram_oauth);
  const hasIgServerDiscovery = Boolean(platform === 'instagram' && (serverDefaults?.instagram_discovery || hasServerDefaultKey));
  const hasAnyServerManagedAccess = Boolean(hasServerDefaultKey || hasIgServerDiscovery || hasIgServerOAuth);

  useEffect(() => {
    if (!isOpen) return;
    setTestResult(null);
    setShowCustomSecretOverride(false);
    setShowIgManualId(false);
    setCopiedScript(false);
    setIsOAuthPending(false);
    setDisplayName(existing?.display_name || guide.title);
    setHandle(existing?.handle || '');
    setFollowersCount(existing?.followers_count ? String(existing.followers_count) : '');
    const nextConfig: Record<string, string> = {};
    for (const field of guide.configFields) {
      nextConfig[field.key] = String(existing?.config?.[field.key] || field.defaultValue || '');
    }
    setConfig(nextConfig);
    setProbeInfo((existing?.config?.probe as WebsiteProbeInfo) || null);
    setWebStats(existing?.web_stats || null);
    setTrackerScript(String(existing?.config?.tracker_script || ''));
    setSecrets({});
  }, [isOpen, platform, existing, guide]);

  useEffect(() => {
    if (!isOpen || platform !== 'instagram') return;
    const onMessage = async (event: MessageEvent) => {
      const allowedOrigins = new Set([window.location.origin, getPublicAppOrigin()]);
      if (!allowedOrigins.has(event.origin)) return;
      const payload = event.data;
      if (!payload || payload.type !== 'MFP_META_OAUTH_RESULT') return;
      setIsOAuthPending(false);
      if (payload.ok) {
        showToast.success(payload.message || 'Instagram berhasil dihubungkan via OAuth!');
        if (payload.connection?.display_name) setDisplayName(payload.connection.display_name);
        if (payload.connection?.handle) setHandle(payload.connection.handle);
        await onSaved();
        onClose();
      } else {
        setTestResult({ ok: false, message: payload.error || 'Gagal menghubungkan Instagram via OAuth.' });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isOpen, platform, onSaved, onClose]);

  if (!isOpen) return null;

  const handleMetaOAuth = async () => {
    setIsOAuthPending(true);
    setTestResult(null);
    try {
      const authUrl = await socialMonitoringService.startMetaOAuth(workspaceId);
      const w = 560;
      const h = 680;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
      const popup = window.open(
        authUrl,
        'mfp_meta_oauth',
        `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`,
      );
      if (!popup) {
        setIsOAuthPending(false);
        if (window.location.protocol === 'mediaflow:' || window.location.protocol === 'file:') {
          showToast.info('Login Instagram dibuka di browser. Setelah selesai, tutup modal ini atau klik Refresh.');
        } else {
          showToast.error('Popup diblokir browser — izinkan popup untuk login Instagram.');
        }
      }
    } catch (err: any) {
      setIsOAuthPending(false);
      setTestResult({ ok: false, message: err?.message || 'Meta OAuth belum siap di server.' });
    }
  };

  const handleTest = async (secretsOverride?: Record<string, string>) => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await socialMonitoringService.testConnection({
        workspaceId,
        platform,
        handle,
        config,
        secrets: secretsOverride ?? secrets,
      });
      if (res.ok) {
        const followers = Number(res.connection?.followers_count);
        const followersText = platform === 'instagram' && Number.isFinite(followers) && followers > 0
          ? ` • ${new Intl.NumberFormat('id-ID').format(followers)} followers`
          : '';
        setTestResult({ ok: true, message: `${res.summary || 'Koneksi berhasil diverifikasi!'}${followersText}` });
        if (res.connection?.display_name) setDisplayName(res.connection.display_name);
        if (res.connection?.handle) setHandle(res.connection.handle);
        if (typeof res.connection?.followers_count === 'number') {
          setFollowersCount(String(res.connection.followers_count));
        }
        if (res.connection?.config && typeof res.connection.config === 'object') {
          const nextStrings: Record<string, string> = {};
          for (const field of guide.configFields) {
            if (res.connection.config[field.key] != null) {
              nextStrings[field.key] = String(res.connection.config[field.key]);
            }
          }
          setConfig((prev) => ({ ...prev, ...nextStrings }));
          if (res.connection.config.probe) {
            setProbeInfo(res.connection.config.probe as WebsiteProbeInfo);
          }
          if (res.connection.config.tracker_script) {
            setTrackerScript(String(res.connection.config.tracker_script));
          }
        }
        if (res.connection?.web_stats) {
          setWebStats(res.connection.web_stats);
        }
      } else {
        setTestResult({ ok: false, message: res.error || 'Koneksi gagal diverifikasi.' });
        if (platform === 'instagram') setShowIgManualId(true);
      }
    } catch (err: any) {
      setTestResult({ ok: false, message: err?.message || 'Gagal menguji koneksi.' });
    } finally {
      setIsTesting(false);
    }
  };

  const handleCopyScript = async () => {
    if (!trackerScript) return;
    try {
      await navigator.clipboard.writeText(trackerScript);
      setCopiedScript(true);
      showToast.success('Script pelacak disalin!');
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      showToast.error('Gagal menyalin script');
    }
  };

  const handleSave = async (andSync: boolean) => {
    setIsSaving(true);
    try {
      await socialMonitoringService.saveConnection({
        workspaceId,
        platform,
        displayName: displayName.trim() || guide.title,
        handle: handle.trim(),
        followersCount: Number(followersCount) || 0,
        config,
        secrets,
      });

      if (andSync) {
        try {
          await socialMonitoringService.syncPlatform(workspaceId, platform);
          showToast.success(`${guide.title} terhubung & data tersinkron.`);
        } catch (syncErr: any) {
          showToast.info(`Konfigurasi tersimpan, namun sync awal gagal: ${syncErr?.message || 'Cek kredensial'}`);
        }
      } else {
        showToast.success(`Konfigurasi ${guide.title} disimpan.`);
      }

      await onSaved();
      onClose();
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal menyimpan koneksi');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setIsSaving(true);
    try {
      await socialMonitoringService.disconnectPlatform(workspaceId, platform);
      showToast.success(`${guide.title} diputuskan.`);
      await onSaved();
      onClose();
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal memutus koneksi');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#14151A] dark:text-white">{guide.title}</h3>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#DCFCE7] text-[#15803D]">
                {guide.costLabel}
              </span>
            </div>
            <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-0.5">{guide.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#666D7C] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Guided Quick Setup Steps */}
          <div className="rounded-xl bg-[#F8F9FB] dark:bg-slate-800/60 border border-[#EAECEF] dark:border-slate-700 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#14151A] dark:text-white flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[#7C6AF2]" />
                Panduan Setup Cepat
              </span>
              {guide.docsUrl && (
                <a
                  href={guide.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11.5px] font-semibold text-[#7C6AF2] hover:underline flex items-center gap-1"
                >
                  Buka Console <ExternalLink size={11} />
                </a>
              )}
            </div>
            <ol className="space-y-1 text-[11.5px] text-[#666D7C] dark:text-slate-300 list-decimal pl-4">
              {guide.steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>

          {platform === 'instagram' && guide.secretFields.map((field) => {
            const masked = existing?.masked_credentials?.[field.key];
            return (
              <div key={field.key}>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[#14151A] dark:text-slate-200 flex items-center gap-1.5">
                    <KeyRound size={12} className="text-[#7C6AF2]" />
                    {field.label}
                  </label>
                  {masked && (
                    <span className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C]">
                      Tersimpan: {masked}
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  autoComplete="off"
                  value={secrets[field.key] || ''}
                  onChange={(e) => setSecrets((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  onPaste={(e) => {
                    if (platform !== 'instagram') return;
                    const pasted = e.clipboardData.getData('text').trim();
                    if (pasted.length < 20 || isTesting || isSaving) return;
                    // Verify right away so the account and follower count show up without extra clicks.
                    const next = { ...secrets, [field.key]: pasted };
                    setSecrets(next);
                    e.preventDefault();
                    void handleTest(next);
                  }}
                  placeholder={masked ? 'Kosongkan jika tetap memakai token tersimpan' : field.placeholder}
                  className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]/30"
                />
                {field.hint && (
                  <p className="text-[11px] text-[#667085] mt-1">{field.hint}</p>
                )}
                <button
                  type="button"
                  onClick={() => setShowIgManualId((v) => !v)}
                  className="mt-1.5 text-[11px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                >
                  {showIgManualId ? 'Sembunyikan ID akun manual' : 'Lanjutan: isi ID akun Instagram manual'}
                </button>
              </div>
            );
          })}


          <div className={`grid grid-cols-1 ${platform === 'website' ? '' : 'sm:grid-cols-2'} gap-3`}>
            <div>
              <label className="block text-xs font-semibold text-[#14151A] dark:text-slate-200 mb-1">
                {platform === 'website' ? 'Nama Website / Label' : 'Nama Akun / Label'}
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={guide.title}
                className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]/30"
              />
            </div>
            {platform !== 'website' && (
              <div>
                <label className="block text-xs font-semibold text-[#14151A] dark:text-slate-200 mb-1">
                  Handle / Domain
                </label>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder={platform === 'instagram' ? 'Otomatis dari token' : '@akun_resmi'}
                  className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]/30"
                />
              </div>
            )}
          </div>

          {platform === 'instagram' && hasIgServerOAuth && (
            <div className="rounded-xl border border-[#FBCFE8] dark:border-pink-900/50 bg-[#FDF2F8] dark:bg-pink-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[#9D174D] dark:text-pink-300 flex items-center gap-1.5">
                  <Instagram size={14} />
                  Login Instagram OAuth 1-Klik
                </div>
                <p className="text-[11px] text-[#831843]/80 dark:text-pink-200/80">
                  Ambil reach, saves, shares &amp; komentar akun Anda secara otomatis tanpa copy-paste Token.
                </p>
              </div>
              <button
                type="button"
                onClick={handleMetaOAuth}
                disabled={isOAuthPending || isSaving}
                className="h-9 px-3.5 rounded-lg bg-[#DB2777] hover:bg-[#BE185D] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {isOAuthPending ? <Loader2 size={13} className="animate-spin" /> : <Instagram size={13} />}
                {isOAuthPending ? 'Menunggu OAuth...' : 'Connect with Instagram'}
              </button>
            </div>
          )}

          {guide.configFields
            .filter((field) => !(platform === 'instagram' && field.key === 'ig_user_id' && !showIgManualId))
            .map((field) => (
              <div key={field.key}>
                <label className="block text-xs font-semibold text-[#14151A] dark:text-slate-200 mb-1">
                  {field.label}
                </label>
                <input
                  type={field.key === 'site_url' ? 'url' : 'text'}
                  value={config[field.key] || ''}
                  onChange={(e) => setConfig((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  placeholder={field.placeholder}
                  className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]/30"
                />
              </div>
            ))}

          {platform === 'website' && (
            <div className="space-y-3">
              {(probeInfo || webStats) && (
                <div className="rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/50 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#14151A] dark:text-white flex items-center gap-1.5">
                      <Activity size={14} className="text-[#7C6AF2]" />
                      Status Monitoring Real-Time
                    </span>
                    {probeInfo && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            probeInfo.online
                              ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-rose-950/50 dark:text-rose-300'
                          }`}
                        >
                          {probeInfo.online ? `Online • HTTP ${probeInfo.http_status || 200}` : 'Website Down'}
                        </span>
                        {typeof probeInfo.latency_ms === 'number' && (
                          <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 text-[#14151A] dark:text-slate-200 tabular-nums">
                            {probeInfo.latency_ms} ms
                          </span>
                        )}
                        {probeInfo.ssl && (
                          <span className="px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#4338CA] dark:bg-indigo-950/50 dark:text-indigo-300">
                            SSL HTTPS
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 px-2.5 py-2">
                      <div className="text-[10.5px] text-[#666D7C] dark:text-slate-400 flex items-center justify-center gap-1">
                        <Users size={11} className="text-emerald-500" />
                        Active Now
                      </div>
                      <div className="text-sm font-bold text-[#14151A] dark:text-white tabular-nums mt-0.5">
                        {webStats?.active_visitors ?? 0}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 px-2.5 py-2">
                      <div className="text-[10.5px] text-[#666D7C] dark:text-slate-400">Visitors (30d)</div>
                      <div className="text-sm font-bold text-[#14151A] dark:text-white tabular-nums mt-0.5">
                        {webStats?.unique_visitors ?? 0}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 px-2.5 py-2">
                      <div className="text-[10.5px] text-[#666D7C] dark:text-slate-400">Pageviews</div>
                      <div className="text-sm font-bold text-[#14151A] dark:text-white tabular-nums mt-0.5">
                        {webStats?.total_pageviews ?? 0}
                      </div>
                    </div>
                  </div>

                  {probeInfo && (
                    <div className="text-[11px] flex items-center justify-between gap-2 text-[#666D7C] dark:text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Globe size={12} />
                        Status Script Visitor:
                      </span>
                      <span
                        className={`font-semibold text-right ${
                          probeInfo.script_detected
                            ? 'text-[#15803D] dark:text-emerald-400'
                            : 'text-[#B45309] dark:text-amber-400'
                        }`}
                      >
                        {probeInfo.script_detected
                          ? 'Terpasang di halaman utama'
                          : probeInfo.script_behind_cache
                            ? 'Sudah terpasang, namun halaman depan masih terkena cache (Purge All cache WordPress/CDN)'
                            : 'Belum terdeteksi di HTML (opsional untuk visitor telemetry)'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#14151A] dark:text-white">
                    Script Pelacak Visitor Real-Time (1 Baris)
                  </span>
                  {trackerScript && (
                    <button
                      type="button"
                      onClick={handleCopyScript}
                      className="h-7 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-[#D5D9E2] dark:border-slate-700 text-[11px] font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedScript ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                      {copiedScript ? 'Disalin' : 'Salin Script'}
                    </button>
                  )}
                </div>
                {trackerScript ? (
                  <pre className="p-2.5 rounded-lg bg-[#14151A] text-emerald-300 text-[11px] font-mono overflow-x-auto select-all whitespace-pre-wrap break-all">
                    {trackerScript}
                  </pre>
                ) : (
                  <p className="text-[11px] text-[#666D7C] dark:text-slate-400">
                    Masukkan URL website Anda lalu klik <strong className="text-[#14151A] dark:text-white">Test Koneksi</strong> atau <strong className="text-[#14151A] dark:text-white">Simpan &amp; Sync</strong> untuk menghasilkan kode <code className="px-1 py-0.5 rounded bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700">&lt;script&gt;</code> unik workspace ini.
                  </p>
                )}
              </div>
            </div>
          )}

          {hasAnyServerManagedAccess && (
            <div className="rounded-xl bg-[#DCFCE7]/60 dark:bg-emerald-950/25 border border-[#16A34A]/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#15803D] dark:text-emerald-300">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>
                  {platform === 'instagram'
                    ? hasIgServerDiscovery
                      ? 'Mode Cepat @username aktif — cukup ketik @username akun IG Business/Creator.'
                      : 'OAuth 1-Klik aktif — gunakan tombol Connect with Instagram, atau tempel token di atas.'
                    : 'API Key bawaan aplikasi aktif — cukup isi @handle atau Channel ID saja.'}
                </span>
              </div>
              {platform !== 'instagram' && (
              <button
                type="button"
                onClick={() => setShowCustomSecretOverride((v) => !v)}
                className="text-[11px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
              >
                {showCustomSecretOverride ? 'Sembunyikan lanjutan' : 'Pakai API Key pribadi'}
              </button>
              )}
            </div>
          )}

          {platform !== 'instagram' && (!hasAnyServerManagedAccess || showCustomSecretOverride) && guide.secretFields.map((field) => {
            const masked = existing?.masked_credentials?.[field.key];
            return (
              <div key={field.key}>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[#14151A] dark:text-slate-200 flex items-center gap-1.5">
                    <KeyRound size={12} className="text-[#7C6AF2]" />
                    {field.label}
                  </label>
                  {masked && (
                    <span className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C]">
                      Tersimpan: {masked}
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  autoComplete="off"
                  value={secrets[field.key] || ''}
                  onChange={(e) => setSecrets((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  placeholder={masked ? 'Kosongkan jika tetap memakai token tersimpan' : field.placeholder}
                  className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]/30"
                />
                {field.hint && (
                  <p className="text-[11px] text-[#667085] mt-1">{field.hint}</p>
                )}
              </div>
            );
          })}

          {testResult && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border ${
                testResult.ok
                  ? 'bg-[#DCFCE7]/60 dark:bg-emerald-950/35 border-[#16A34A]/30 text-[#15803D] dark:text-emerald-300'
                  : 'bg-[#FEE2E2]/70 dark:bg-rose-950/35 border-[#DC2626]/30 text-[#B91C1C] dark:text-rose-300'
              }`}
            >
              {testResult.ok ? <CheckCircle2 size={15} className="shrink-0 mt-0.5" /> : <AlertCircle size={15} className="shrink-0 mt-0.5" />}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        <div className="sticky bottom-0 z-10 px-5 py-3.5 border-t border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleTest()}
              disabled={isTesting || isSaving}
              className="h-9 px-3 rounded-lg border border-[#D5D9E2] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isTesting ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
              Test Koneksi
            </button>
            {existing && (
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isSaving}
                className="h-9 px-3 rounded-lg text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]/60 cursor-pointer disabled:opacity-50"
              >
                Putuskan
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={isSaving}
              className="h-9 px-3.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] cursor-pointer disabled:opacity-50"
            >
              Simpan Saja
            </button>
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={isSaving}
              className="h-9 px-4 rounded-lg bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSaving && <Loader2 size={13} className="animate-spin" />}
              Simpan & Sync
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
