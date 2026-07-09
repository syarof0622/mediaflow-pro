import React, { useState, useEffect } from 'react';
import { errorLogService, SystemErrorLog } from '../../services/errorLogService';
import { useAuthStore } from '../../store/authStore';
import { AlertTriangle, Copy, CheckCircle2, Clock, Trash2, ChevronDown, ChevronUp } from 'lucide-react';

export function SystemLogsTab() {
  const { workspace } = useAuthStore();
  const [logs, setLogs] = useState<SystemErrorLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const fetchLogs = async () => {
    if (!workspace) return;
    try {
      setLoading(true);
      const data = await errorLogService.getLogs(workspace.id);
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

  // Reset page when logs refresh
  useEffect(() => {
    setCurrentPage(1);
  }, [logs.length]);

  const handleCopyLog = (log: SystemErrorLog) => {
    const textToCopy = `Error: ${log.error_message}
Time: ${new Date(log.created_at || '').toLocaleString()}
URL: ${log.url || 'N/A'}
User ID: ${log.user_id || 'N/A'}
Context: ${JSON.stringify(log.context, null, 2)}
Stack Trace:
${log.stack_trace || 'No stack trace available'}`;

    navigator.clipboard.writeText(textToCopy);
    setCopiedId(log.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleResolve = async (id: string) => {
    try {
      await errorLogService.resolveLog(id);
      setLogs(logs.map(l => l.id === id ? { ...l, resolved: true } : l));
    } catch (err) {
      console.error('Failed to resolve log', err);
    }
  };

  const handleClearLogs = async () => {
    if (!workspace) return;
    
    try {
      await errorLogService.clearLogs(workspace.id);
      setLogs([]);
      setCurrentPage(1);
      setShowConfirm(false);
    } catch (err) {
      console.error('Failed to clear logs', err);
      setError('Failed to clear logs. Please try again.');
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading system logs...</div>;
  }

  if (error) {
    return <div className="p-8 text-center text-rose-500">{error}</div>;
  }

  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center bg-slate-50 dark:bg-slate-800/30 rounded-2xl border border-slate-200 dark:border-slate-800">
        <CheckCircle2 className="w-12 h-12 text-emerald-500 mb-4" />
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">No Errors Found</h3>
        <p className="text-slate-500 dark:text-slate-400 mt-2">Your system is running smoothly with zero recorded errors.</p>
        <button type="button" onClick={fetchLogs} className="mt-6 px-4 py-2 text-sm font-medium text-indigo-600 bg-indigo-50 dark:bg-indigo-500/10 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-500/20">
          Refresh Logs
        </button>
      </div>
    );
  }

  const totalPages = Math.ceil(logs.length / itemsPerPage);
  const paginatedLogs = logs.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Showing <span className="font-bold text-slate-900 dark:text-white">{logs.length}</span> recorded system errors
        </p>
        <div className="flex w-full sm:w-auto items-center gap-3">
          {logs.length > 0 && (
            <button type="button" onClick={() => setShowConfirm(true)} className="flex-1 sm:flex-none justify-center px-4 py-2.5 text-sm font-semibold text-rose-600 bg-rose-50 dark:bg-rose-500/10 dark:text-rose-400 border border-rose-100 dark:border-rose-500/20 rounded-xl shadow-sm hover:bg-rose-100 dark:hover:bg-rose-500/30 transition-colors flex items-center gap-2">
              <Trash2 size={16} /> Clear Logs
            </button>
          )}
          <button type="button" onClick={fetchLogs} className="flex-1 sm:flex-none justify-center px-4 py-2.5 text-sm font-semibold text-indigo-600 bg-indigo-50 dark:bg-indigo-500/10 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-500/20 rounded-xl shadow-sm hover:bg-indigo-100 dark:hover:bg-indigo-500/30 transition-colors flex items-center gap-2">
            <Clock size={16} /> Refresh Logs
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {paginatedLogs.map((log) => (
          <div key={log.id} className={`rounded-xl border overflow-hidden transition-all shadow-sm ${log.resolved ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/30 dark:bg-emerald-900/10' : 'border-rose-200 bg-white dark:border-rose-900/50 dark:bg-slate-900'}`}>
            <div 
              className="flex items-start justify-between p-5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
              onClick={() => setExpandedLog(expandedLog === log.id ? null : log.id)}
            >
              <div className="flex gap-4 items-start w-full pr-4">
                <div className={`mt-0.5 flex-shrink-0 p-2 rounded-lg ${log.resolved ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400'}`}>
                  {log.resolved ? <CheckCircle2 size={20} /> : <AlertTriangle size={20} />}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-base font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">{log.error_message}</h4>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1.5 px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                      <Clock size={12} />
                      {new Date(log.created_at || '').toLocaleString()}
                    </span>
                    {log.url && <span className="truncate max-w-[250px] sm:max-w-xs px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded-md" title={log.url}>URL: {log.url}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button type="button"
                  onClick={(e) => { e.stopPropagation(); handleCopyLog(log); }}
                  className="p-2 text-slate-400 hover:text-indigo-600 bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-500/20 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors shadow-sm"
                  title="Copy Log Data"
                >
                  {copiedId === log.id ? <CheckCircle2 size={16} className="text-emerald-500" /> : <Copy size={16} />}
                </button>
                <div className="p-2 bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-lg text-slate-400">
                  {expandedLog === log.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
              </div>
            </div>

            {expandedLog === log.id && (
              <div className="p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-5 text-sm animate-in slide-in-from-top-2 duration-200">
                {!log.resolved && (
                  <div className="flex justify-between items-center bg-white dark:bg-slate-800 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Status: Unresolved</span>
                    <button type="button" 
                      onClick={() => handleResolve(log.id)}
                      className="px-4 py-2 bg-emerald-500 text-white rounded-lg text-xs font-bold hover:bg-emerald-600 transition-colors shadow-sm flex items-center gap-1.5"
                    >
                      <CheckCircle2 size={14} /> Mark as Resolved
                    </button>
                  </div>
                )}
                
                <div>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Context Details</span>
                  <pre className="p-4 rounded-xl bg-slate-900 text-slate-300 text-xs overflow-x-auto border border-slate-800 shadow-inner">
                    {JSON.stringify(log.context, null, 2)}
                  </pre>
                </div>
                
                {log.stack_trace && (
                  <div>
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Stack Trace</span>
                    <pre className="p-4 rounded-xl bg-rose-950/40 text-rose-300 border border-rose-900/50 text-xs overflow-x-auto whitespace-pre-wrap shadow-inner">
                      {log.stack_trace}
                    </pre>
                  </div>
                )}
                
                {log.user_id && (
                  <div className="text-xs font-medium text-slate-500 flex items-center gap-2">
                    Affected User ID: <code className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-md text-slate-700 dark:text-slate-300">{log.user_id}</code>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-700 pt-6">
          <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Page {currentPage} of {totalPages}
          </div>
          <div className="flex gap-2">
            <button type="button"
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Previous
            </button>
            <button type="button"
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6">
              <div className="w-12 h-12 bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mb-4 mx-auto">
                <AlertTriangle size={24} />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white text-center mb-2">Clear All Logs?</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 text-center">
                Are you sure you want to permanently delete all recorded system errors? This action cannot be undone.
              </p>
            </div>
            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-700 flex gap-3">
              <button type="button"
                onClick={() => setShowConfirm(false)}
                className="flex-1 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button type="button"
                onClick={handleClearLogs}
                className="flex-1 px-4 py-2.5 text-sm font-semibold text-white bg-rose-600 border border-rose-600 rounded-xl hover:bg-rose-700 transition-colors shadow-sm shadow-rose-600/20"
              >
                Yes, Delete All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
