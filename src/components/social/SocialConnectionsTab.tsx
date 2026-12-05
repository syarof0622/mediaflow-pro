import React from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { PageSizeOption, PaginationBar } from '../ui/PaginationBar';
import { SOCIAL_PLATFORM_GUIDES } from '../../services/socialMonitoringService';
import { formatRelativeTime, PLATFORM_META } from './socialMeta';
import type { SocialConnection, SocialPlatform, SocialSyncLog } from '../../types/socialMonitoring';

interface SocialConnectionsTabProps {
  connections: SocialConnection[];
  logsCount: number;
  displayedLogs: SocialSyncLog[];
  isSyncing: boolean;
  onSyncAll: (platform?: 'youtube' | 'instagram' | 'tiktok' | 'website') => void;
  onOpenConnector: (platform: 'youtube' | 'instagram' | 'tiktok' | 'website') => void;
  onOpenCsvImport: (platform: SocialPlatform) => void;
  getConnFor: (platform: SocialPlatform) => SocialConnection | undefined;
  logsPage: number;
  logsPageSize: PageSizeOption;
  onLogsPageChange: (page: number) => void;
  onLogsPageSizeChange: (size: PageSizeOption) => void;
}

export const SocialConnectionsTab = React.memo(function SocialConnectionsTab({
  connections,
  logsCount,
  displayedLogs,
  isSyncing,
  onSyncAll,
  onOpenConnector,
  onOpenCsvImport,
  getConnFor,
  logsPage,
  logsPageSize,
  onLogsPageChange,
  onLogsPageSizeChange,
}: SocialConnectionsTabProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#DCFCE7]/60 dark:bg-emerald-950/20 border border-[#16A34A]/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#15803D] dark:text-emerald-300">
        <span className="flex items-center gap-2 font-semibold">
          <ShieldCheck size={16} />
          Integrasi API &amp; Impor CSV • Kredensial tersimpan aman dan terisolasi per workspace
        </span>
        <button
          type="button"
          onClick={() => onSyncAll()}
          disabled={isSyncing || connections.length === 0}
          className="h-7 px-3 rounded-lg bg-[#18181B] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
        >
          {isSyncing ? 'Syncing...' : 'Run Full Sync'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(['youtube', 'instagram', 'tiktok', 'website'] as const).map((plat) => {
          const guide = SOCIAL_PLATFORM_GUIDES[plat];
          const meta = PLATFORM_META[plat];
          const Icon = meta.icon;
          const conn = getConnFor(plat);
          const webProbe = plat === 'website' ? conn?.config?.probe : undefined;
          const webStats = plat === 'website' ? conn?.web_stats : undefined;
          const statusLabel =
            plat === 'website' && conn
              ? conn.status === 'connected'
                ? `Live Online${typeof webProbe?.latency_ms === 'number' ? ` • ${webProbe.latency_ms}ms` : ''}`
                : conn.status === 'error'
                  ? 'Website Down'
                  : 'Pending Check'
              : conn?.status === 'connected'
                ? 'Connected'
                : conn?.status === 'csv_only'
                  ? 'CSV Fallback Active'
                  : conn?.status === 'error'
                    ? 'Needs Attention'
                    : 'Not Connected';
          const statusCls =
            conn?.status === 'connected'
              ? 'bg-[#DCFCE7] text-[#16A34A] dark:bg-emerald-950/50 dark:text-emerald-300'
              : conn?.status === 'csv_only'
                ? 'bg-[#FFEDD5] text-[#EA580C] dark:bg-amber-950/50 dark:text-amber-300'
                : conn?.status === 'error'
                  ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-950/50 dark:text-rose-300'
                  : 'bg-[#F4F5F7] text-[#666D7C] dark:bg-slate-800 dark:text-slate-300';

          return (
            <div
              key={plat}
              className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-9 h-9 rounded-xl ${meta.badgeBg} ${meta.badgeFg} flex items-center justify-center`}>
                      <Icon size={18} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#14151A] dark:text-white">{guide.title}</h3>
                      <span className="text-[11px] font-semibold text-[#7C6AF2]">{guide.costLabel}</span>
                    </div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusCls}`}>
                    {statusLabel}
                  </span>
                </div>

                <p className="text-xs text-[#666D7C] dark:text-slate-400 leading-relaxed">{guide.subtitle}</p>
                {plat === 'website' && conn && webStats && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#14151A] dark:text-slate-200 bg-[#F8F9FB] dark:bg-slate-800/60 border border-[#EAECEF] dark:border-slate-700 rounded-lg px-2.5 py-1.5">
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {webStats.active_visitors} active now
                    </span>
                    <span className="text-[#949BA8]">•</span>
                    <span>{webStats.unique_visitors} visitors (30d)</span>
                    <span className="text-[#949BA8]">•</span>
                    <span>{webStats.total_pageviews} views</span>
                  </div>
                )}
                {conn?.last_error && (
                  <div className="text-[11px] text-[#DC2626] bg-[#FEE2E2]/50 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                    <AlertCircle size={13} className="shrink-0" />
                    <span className="truncate">{conn.last_error}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAECEF] dark:border-slate-800">
                <span className="text-[11px] text-[#949BA8]">
                  {conn
                    ? `${conn.handle || meta.label} • ${formatRelativeTime(conn.last_synced_at)}`
                    : 'Belum dikonfigurasi'}
                </span>
                <div className="flex items-center gap-2">
                  {plat === 'tiktok' && (
                    <button
                      type="button"
                      onClick={() => onOpenCsvImport('tiktok')}
                      className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-xs font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] cursor-pointer"
                    >
                      Import CSV
                    </button>
                  )}
                  {conn?.has_credentials && (
                    <button
                      type="button"
                      onClick={() => onSyncAll(plat)}
                      disabled={isSyncing}
                      className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-xs font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] cursor-pointer disabled:opacity-50"
                    >
                      Sync
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenConnector(plat)}
                    className="h-8 px-3 rounded-lg bg-[#18181B] dark:bg-[#7C6AF2] text-white text-xs font-semibold cursor-pointer"
                  >
                    {conn ? 'Configure' : 'Connect'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Sync Audit Log */}
      <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#14151A] dark:text-white">Sync Schedule &amp; Audit Log</h3>
          <span className="text-[11px] font-semibold text-[#7C6AF2]">
            Auto-sync: Website tiap 5 mnt • Sosmed tiap 30 mnt
          </span>
        </div>
        {logsCount === 0 ? (
          <p className="text-xs text-[#949BA8] py-4">Belum ada riwayat sinkronisasi.</p>
        ) : (
          <div className="space-y-2">
            {displayedLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-lg bg-[#F8F9FB] dark:bg-slate-800/50 px-3 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {log.status === 'success' ? (
                    <CheckCircle2 size={14} className="text-[#16A34A] shrink-0" />
                  ) : (
                    <AlertCircle
                      size={14}
                      className={`shrink-0 ${log.status === 'error' ? 'text-[#DC2626]' : 'text-[#F59E0B]'}`}
                    />
                  )}
                  <span className="font-medium text-[#14151A] dark:text-slate-200 truncate">{log.summary}</span>
                </div>
                <span className="text-[11px] text-[#949BA8] shrink-0">{formatRelativeTime(log.created_at)}</span>
              </div>
            ))}
            <PaginationBar
              totalItems={logsCount}
              currentPage={logsPage}
              pageSize={logsPageSize}
              onPageChange={onLogsPageChange}
              onPageSizeChange={onLogsPageSizeChange}
              pageSizeOptions={[8, 20, 'all']}
              itemLabel="log"
            />
          </div>
        )}
      </div>
    </div>
  );
});
