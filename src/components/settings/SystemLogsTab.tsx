import React, { useState, useEffect, useMemo } from 'react';
import { errorLogService } from '../../services/errorLogService';
import { systemLogService, type SystemTimelineEntry } from '../../services/systemLogService';
import { useAuthStore } from '../../store/authStore';
import { AlertTriangle, Copy, CheckCircle2, Clock, Trash2, ChevronDown, ChevronUp, Activity, RefreshCw, ShieldAlert, Search } from 'lucide-react';

export function SystemLogsTab() {
  const { workspace } = useAuthStore();
  const [logs, setLogs] = useState<SystemTimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [kindFilter, setKindFilter] = useState<'all' | 'activity' | 'error' | 'unresolved'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const fetchLogs = async () => {
    if (!workspace) return;
    try {
      setLoading(true);
      const data = await systemLogService.getTimeline(workspace.id, 200);
      setLogs(data);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load system logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [workspace]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter(log => {
      if (kindFilter === 'activity' && log.kind !== 'activity') return false;
      if (kindFilter === 'error' && log.kind !== 'error') return false;
      if (kindFilter === 'unresolved' && !(log.kind === 'error' && !log.resolved)) return false;
      if (!q) return true;
      return (
        (log.title || '').toLowerCase().includes(q) ||
        (log.description || '').toLowerCase().includes(q) ||
        (log.actor_name || '').toLowerCase().includes(q) ||
        (log.actor_email || '').toLowerCase().includes(q) ||
        (log.action || '').toLowerCase().includes(q) ||
        (log.url || '').toLowerCase().includes(q)
      );
    });
  }, [logs, kindFilter, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [logs.length, kindFilter, searchQuery]);

  const handleCopyLog = (log: SystemTimelineEntry) => {
    const textToCopy = log.kind === 'error'
      ? `Error: ${log.title}
Time: ${new Date(log.created_at || '').toLocaleString()}
URL: ${log.url || 'N/A'}
User ID: ${log.user_id || 'N/A'}
Context: ${JSON.stringify(log.metadata || {}, null, 2)}
Stack Trace:
${log.description || 'No stack trace available'}`
      : `Event: ${log.title}
Time: ${new Date(log.created_at || '').toLocaleString()}
Actor: ${log.actor_name || log.actor_email || log.user_id || 'N/A'}
Action: ${log.action || 'event'}
Metadata: ${JSON.stringify(log.metadata || {}, null, 2)}`;

    navigator.clipboard.writeText(textToCopy);
    setCopiedId(log.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleResolve = async (id: string) => {
    try {
      const errorId = id.replace(/^error:/, '');
      await errorLogService.resolveLog(errorId);
      setLogs(logs.map(l => l.id === id ? { ...l, resolved: true } : l));
    } catch (err) {
      console.error('Failed to resolve log', err);
    }
  };

  const handleClearLogs = async () => {
    if (!workspace) return;

    try {
      await errorLogService.clearLogs(workspace.id);
      setLogs(logs.filter(log => log.kind !== 'error'));
      setCurrentPage(1);
      setShowConfirm(false);
    } catch (err) {
      console.error('Failed to clear logs', err);
      setError('Failed to clear logs. Please try again.');
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-[13px] text-[#666D7C]">Loading system logs...</div>;
  }

  if (error) {
    return <div className="p-8 text-center text-[13px] text-[#DC2626]">{error}</div>;
  }

  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center bg-white dark:bg-slate-900 rounded-xl border border-[#EAECEF] dark:border-slate-800">
        <CheckCircle2 className="w-10 h-10 text-[#16A34A] mb-3" />
        <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white">No Events Recorded</h3>
        <p className="text-[12.5px] text-[#666D7C] dark:text-slate-400 mt-1">Your system has not captured any errors or activity events yet.</p>
        <button type="button" onClick={fetchLogs} className="mt-5 px-4 py-2 text-[12px] font-semibold text-[#4338CA] bg-[#EEF2FF] rounded-lg hover:bg-[#E0E7FF] transition-colors cursor-pointer">
          Refresh Timeline
        </button>
      </div>
    );
  }

  const totalPages = Math.ceil(filteredLogs.length / itemsPerPage);
  const paginatedLogs = filteredLogs.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const errorCount = logs.filter(log => log.kind === 'error').length;
  const unresolvedCount = logs.filter(log => log.kind === 'error' && !log.resolved).length;
  const activityCount = logs.filter(log => log.kind === 'activity').length;

  return (
    <div className="space-y-4">
      {/* KPI Summary Row matching Pendev gcvWr */}
      <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-3">
        <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <p className="text-[12px] font-semibold text-[#666D7C]">Total Recorded Events</p>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[20px] font-bold text-[#14151A] dark:text-white tabular-nums">{logs.length}</span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#F4F5F7] text-[#14151A] text-[10.5px] font-semibold">Live</span>
          </div>
          <p className="text-[11px] text-[#949BA8]">Workspace audit timeline active</p>
        </div>

        <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <p className="text-[12px] font-semibold text-[#666D7C]">Errors Tracked</p>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[20px] font-bold text-[#14151A] dark:text-white tabular-nums">{errorCount} Errors</span>
            <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold ${unresolvedCount > 0 ? 'bg-[#FEE2E2] text-[#DC2626]' : 'bg-[#DCFCE7] text-[#15803D]'}`}>
              {unresolvedCount > 0 ? `${unresolvedCount} Open` : 'Healthy'}
            </span>
          </div>
          <p className="text-[11px] text-[#949BA8]">{logs.filter(l => l.resolved).length} resolved errors logged</p>
        </div>

        <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <p className="text-[12px] font-semibold text-[#666D7C]">Activity Events</p>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[20px] font-bold text-[#14151A] dark:text-white tabular-nums">{activityCount} Events</span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#EEF2FF] text-[#4338CA] text-[10.5px] font-semibold">Live</span>
          </div>
          <p className="text-[11px] text-[#949BA8]">Navigation &amp; mutation audit trail</p>
        </div>
      </div>

      {/* System Debug Logs Stream Card */}
      <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3.5">
        {/* Filter Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `All Events (${logs.length})`, activeCls: 'bg-[#18181B] text-white', idleCls: 'bg-[#F4F5F7] text-[#666D7C]' },
              { id: 'activity', label: `Activity (${activityCount})`, activeCls: 'bg-[#18181B] text-white', idleCls: 'bg-[#F4F5F7] text-[#666D7C]' },
              { id: 'unresolved', label: `Unresolved (${unresolvedCount})`, activeCls: 'bg-[#EA580C] text-white', idleCls: 'bg-[#FFEDD5] text-[#EA580C]' },
              { id: 'error', label: `Errors (${errorCount})`, activeCls: 'bg-[#DC2626] text-white', idleCls: 'bg-[#FEE2E2] text-[#DC2626]' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id as any)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  kindFilter === tab.id ? tab.activeCls : tab.idleCls
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#949BA8]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter event or actor..."
                className="h-9 w-full sm:w-52 pl-8 pr-3 rounded-[9px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[12px] text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2]"
              />
            </div>
            {errorCount > 0 && (
              <button
                type="button"
                onClick={() => setShowConfirm(true)}
                className="h-9 px-3 text-[11.5px] font-semibold text-[#DC2626] bg-white border border-[#EAECEF] rounded-[9px] hover:bg-[#FEF2F2] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 size={13} /> Clear Errors
              </button>
            )}
            <button
              type="button"
              onClick={fetchLogs}
              className="h-9 px-3 text-[11.5px] font-semibold text-white bg-[#18181B] hover:bg-[#27272A] rounded-[9px] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
        </div>

        {/* Desktop Table Column Header */}
        <div className="hidden lg:grid grid-cols-[128px_175px_86px_150px_minmax(0,1fr)_68px] gap-3 bg-[#F8F9FB] dark:bg-slate-800/50 rounded-lg px-3.5 py-2 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#949BA8]">
          <div>Timestamp</div>
          <div>Event Code</div>
          <div>Severity</div>
          <div>Actor</div>
          <div>Trace Details</div>
          <div className="text-right">Actions</div>
        </div>

        <div className="space-y-2">
          {paginatedLogs.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-[#666D7C]">
              No matching log entries for current filter.
            </div>
          ) : paginatedLogs.map((log) => {
            const eventCode = (log.action || log.title || log.kind).toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 24);
            const sevLabel = log.kind === 'error' ? (log.resolved ? 'FIXED' : 'ERROR') : 'INFO';
            const sevClass =
              log.kind === 'error'
                ? log.resolved
                  ? 'bg-[#DCFCE7] text-[#15803D]'
                  : 'bg-[#FEE2E2] text-[#DC2626]'
                : 'bg-[#EEF2FF] text-[#4338CA]';

            return (
              <div key={log.id} className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition-colors">
                <div
                  className="px-3.5 py-3 cursor-pointer hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40"
                  onClick={() => setExpandedLog(expandedLog === log.id ? null : log.id)}
                >
                  {/* Desktop Grid Row */}
                  <div className="hidden lg:grid grid-cols-[128px_175px_86px_150px_minmax(0,1fr)_68px] gap-3 items-center">
                    <div className="text-[11.5px] font-medium text-[#666D7C] tabular-nums truncate">
                      {new Date(log.created_at || '').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </div>
                    <div className="text-[11.5px] font-bold text-[#14151A] dark:text-white truncate">
                      {eventCode}
                    </div>
                    <div>
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${sevClass}`}>
                        {sevLabel}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[#666D7C] truncate">
                      {log.actor_name || log.actor_email || 'system'}
                    </div>
                    <div className="text-[12px] text-[#14151A] dark:text-slate-200 truncate">
                      {log.title}
                    </div>
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); handleCopyLog(log); }}
                        className="p-1.5 text-[#949BA8] hover:text-[#7C6AF2] rounded-lg transition-colors cursor-pointer"
                        title="Copy Log Data"
                      >
                        {copiedId === log.id ? <CheckCircle2 size={14} className="text-[#16A34A]" /> : <Copy size={14} />}
                      </button>
                      <span className="p-1.5 text-[#949BA8]">
                        {expandedLog === log.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </span>
                    </div>
                  </div>

                  {/* Mobile / Tablet Stacked Row */}
                  <div className="lg:hidden flex items-start justify-between gap-3">
                    <div className="flex gap-3 items-start min-w-0 flex-1">
                      <div className={`mt-0.5 shrink-0 p-1.5 rounded-lg ${log.kind === 'error' ? (log.resolved ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#DC2626]') : 'bg-[#EEF2FF] text-[#4338CA]'}`}>
                        {log.kind === 'error' ? (log.resolved ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />) : <Activity size={16} />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-[13px] font-bold text-[#14151A] dark:text-white line-clamp-2">{log.title}</h4>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${sevClass}`}>{sevLabel}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-[#666D7C]">
                          <span className="inline-flex items-center gap-1"><Clock size={11} /> {new Date(log.created_at || '').toLocaleString()}</span>
                          {log.actor_name && <span>• {log.actor_name}</span>}
                        </div>
                      </div>
                    </div>
                    <span className="p-1 text-[#949BA8] shrink-0">
                      {expandedLog === log.id ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </span>
                  </div>
                </div>

                {expandedLog === log.id && (
                  <div className="p-4 border-t border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-900/50 space-y-4 text-xs">
                    {log.kind === 'error' && !log.resolved && (
                      <div className="flex justify-between items-center bg-white dark:bg-slate-800 p-3 rounded-lg border border-[#EAECEF] dark:border-slate-700">
                        <span className="text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider">Status: Unresolved</span>
                        <button
                          type="button"
                          onClick={() => handleResolve(log.id)}
                          className="px-3.5 py-1.5 bg-[#16A34A] text-white rounded-lg text-[11.5px] font-semibold hover:bg-[#15803D] transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 size={13} /> Mark as Resolved
                        </button>
                      </div>
                    )}

                    <div>
                      <span className="text-[10.5px] font-bold text-[#666D7C] uppercase tracking-wider mb-1.5 block">Context Details</span>
                      <pre className="p-3 rounded-xl bg-[#14151A] text-slate-300 text-[11.5px] overflow-x-auto">
                        {JSON.stringify(log.metadata || {}, null, 2)}
                      </pre>
                    </div>

                    {log.kind === 'error' && log.description && (
                      <div>
                        <span className="text-[10.5px] font-bold text-[#666D7C] uppercase tracking-wider mb-1.5 block">Stack Trace</span>
                        <pre className="p-3 rounded-xl bg-rose-950/90 text-rose-200 text-[11.5px] overflow-x-auto whitespace-pre-wrap">
                          {log.description}
                        </pre>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-3 text-[11.5px] text-[#666D7C]">
                      {log.url && <span className="break-all">URL: <code className="bg-white dark:bg-slate-800 border border-[#EAECEF] px-2 py-0.5 rounded break-all">{log.url}</code></span>}
                      {log.user_id && <span className="break-all">User ID: <code className="bg-white dark:bg-slate-800 border border-[#EAECEF] px-2 py-0.5 rounded break-all">{log.user_id}</code></span>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[#EAECEF] dark:border-slate-800 pt-4">
            <div className="text-[12px] font-medium text-[#666D7C]">
              Page {currentPage} of {totalPages}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3.5 py-1.5 text-[12px] font-semibold rounded-lg border border-[#EAECEF] bg-white text-[#14151A] hover:bg-[#F4F5F7] disabled:opacity-45 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3.5 py-1.5 text-[12px] font-semibold rounded-lg border border-[#EAECEF] bg-white text-[#14151A] hover:bg-[#F4F5F7] disabled:opacity-45 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-[#EAECEF] dark:border-slate-700 w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6">
              <div className="w-11 h-11 bg-[#FEE2E2] text-[#DC2626] rounded-full flex items-center justify-center mb-4 mx-auto">
                <ShieldAlert size={22} />
              </div>
              <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white text-center mb-2">Clear Error Logs?</h3>
              <p className="text-[12.5px] text-[#666D7C] dark:text-slate-400 text-center">
                This will permanently delete only error logs for this workspace. Activity events remain in the audit timeline.
              </p>
            </div>
            <div className="p-4 bg-[#F8F9FB] dark:bg-slate-800/50 border-t border-[#EAECEF] dark:border-slate-700 flex gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="flex-1 px-4 py-2 text-[12.5px] font-semibold text-[#14151A] bg-white border border-[#EAECEF] rounded-xl hover:bg-[#F4F5F7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearLogs}
                className="flex-1 px-4 py-2 text-[12.5px] font-semibold text-white bg-[#DC2626] rounded-xl hover:bg-[#B91C1C] cursor-pointer"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
