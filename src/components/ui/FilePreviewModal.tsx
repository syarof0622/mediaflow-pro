import { useStorageUrl } from '../../hooks/useStorageUrl';
import React, { useState, useEffect } from 'react';
import { X, ExternalLink, Download, FileText, Image as ImageIcon, Loader2 } from 'lucide-react';

interface FilePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  file: {
    file_name: string;
    file_url: string;
    file_type: string;
    file_size?: number;
  } | null;
}

export function FilePreviewModal({ isOpen, onClose, file }: FilePreviewModalProps) {
  const ext = (file?.file_type || file?.file_name?.split('.').pop() || '').toLowerCase();
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico'].includes(ext);
  const isPdf = ext === 'pdf';
  const isVideo = ['mp4', 'webm', 'ogg', 'mov', 'mkv', 'avi'].includes(ext);
  const isDoc = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'txt', 'rtf'].includes(ext);

  const [isLoading, setIsLoading] = useState(true);
  const [pdfEngine, setPdfEngine] = useState<'google' | 'native'>(isPdf ? 'native' : 'google');

  const resolvedUrl = useStorageUrl(isOpen ? file?.file_url : undefined);
  const activeUrl = resolvedUrl || file?.file_url || '';

  useEffect(() => {
    if (!isOpen || !file) return;
    setPdfEngine(isPdf ? 'native' : 'google');
    setIsLoading(true);
  }, [file?.file_url, isOpen, isPdf]);

  // Safety fallback: PDF iframes in WKWebView/Safari sometimes render without firing React's onLoad
  useEffect(() => {
    if (!isOpen || !isLoading || !(isPdf || isDoc)) return;
    const timeoutMs = pdfEngine === 'native' ? 1400 : 4500;
    const timer = window.setTimeout(() => setIsLoading(false), timeoutMs);
    return () => window.clearTimeout(timer);
  }, [isOpen, isLoading, isPdf, isDoc, pdfEngine, activeUrl]);

  if (!isOpen || !file) return null;

  const isSafeHttpUrl = (raw?: string | null): string | null => {
    if (!raw) return null;
    try {
      const base =
        window.location.origin && window.location.origin !== 'null'
          ? window.location.origin
          : window.location.href;
      const parsed = new URL(raw, base);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    } catch {
      return null;
    }
    return null;
  };

  const safeActiveUrl = isSafeHttpUrl(activeUrl);

  const handleOpenNewTab = () => {
    if (!safeActiveUrl) return;
    window.open(safeActiveUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDownload = () => {
    if (!safeActiveUrl) return;
    const a = document.createElement('a');
    a.href = safeActiveUrl;
    a.download = file.file_name;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const iframeSrc =
    pdfEngine === 'google'
      ? `https://docs.google.com/gview?url=${encodeURIComponent(safeActiveUrl || activeUrl)}&embedded=true`
      : `${safeActiveUrl || activeUrl}#toolbar=1&navpanes=0`;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-5xl h-[88dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F4F1FE] dark:bg-indigo-900/30 flex items-center justify-center text-[#7C6AF2] flex-shrink-0">
              {isImage ? <ImageIcon size={20} /> : <FileText size={20} />}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                {file.file_name}
              </h3>
              <p className="text-[10px] sm:text-xs text-slate-500 uppercase tracking-wider">
                {ext || file.file_type}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              className="px-3 py-2 text-slate-600 dark:text-slate-300 hover:text-[#7C6AF2] hover:bg-[#F4F1FE] dark:hover:bg-indigo-900/30 rounded-xl transition-colors flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 cursor-pointer"
              title="Download file"
            >
              <Download size={15} />
              <span className="text-xs font-bold hidden sm:inline">Download</span>
            </button>
            <button
              type="button"
              onClick={handleOpenNewTab}
              className="px-3 py-2 text-slate-600 dark:text-slate-300 hover:text-[#7C6AF2] hover:bg-[#F4F1FE] dark:hover:bg-indigo-900/30 rounded-xl transition-colors flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 cursor-pointer"
              title="Buka di browser"
            >
              <ExternalLink size={15} />
              <span className="text-xs font-bold hidden sm:inline">Buka di Tab Baru</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-xl transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-hidden relative bg-slate-100/50 dark:bg-slate-950 flex items-center justify-center p-2 sm:p-6">
          {isImage ? (
            <div className="relative w-full h-full flex items-center justify-center">
              {isLoading && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-[#7C6AF2]" />
                </div>
              )}
              <img
                src={activeUrl || undefined}
                alt={file.file_name}
                className={`max-w-full max-h-full object-contain rounded-lg shadow-sm transition-opacity duration-300 ${
                  isLoading ? 'opacity-0' : 'opacity-100'
                }`}
                onLoad={() => setIsLoading(false)}
                onError={() => setIsLoading(false)}
              />
            </div>
          ) : isPdf || isDoc ? (
            <div className="w-full h-full rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col relative">
              {/* PDF & Document Engine Selector Header */}
              <div className="bg-slate-100 dark:bg-slate-800 px-3 sm:px-4 py-2 flex items-center justify-between border-b border-slate-200 dark:border-slate-700 text-xs shrink-0">
                <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2 truncate">
                  <FileText size={14} className="text-[#7C6AF2]" />
                  Pratinjau Dokumen ({(ext || file.file_type).toUpperCase()})
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsLoading(true);
                      setPdfEngine('native');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      pdfEngine === 'native'
                        ? 'bg-[#7C6AF2] text-white shadow-sm'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Direct View
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsLoading(true);
                      setPdfEngine('google');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      pdfEngine === 'google'
                        ? 'bg-[#7C6AF2] text-white shadow-sm'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Google Viewer
                  </button>
                </div>
              </div>
              <div className="flex-1 relative overflow-hidden bg-white dark:bg-slate-900">
                {isLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50/90 dark:bg-slate-900/90 z-10 gap-2 pointer-events-none">
                    <Loader2 className="w-7 h-7 animate-spin text-[#7C6AF2]" />
                    <span className="text-xs text-slate-500 font-medium">Memuat dokumen...</span>
                  </div>
                )}
                {safeActiveUrl ? (
                  <iframe
                    key={`${pdfEngine}-${safeActiveUrl}`}
                    src={iframeSrc}
                    className="w-full h-full border-none bg-white"
                    title={file.file_name}
                    onLoad={() => setIsLoading(false)}
                    onError={() => setIsLoading(false)}
                  />
                ) : (
                  <div className="p-8 text-center flex flex-col items-center justify-center h-full gap-3">
                    <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                      URL dokumen tidak valid atau sedang diproses.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : isVideo ? (
            <div className="w-full h-full rounded-xl overflow-hidden bg-black shadow-sm flex items-center justify-center">
              <video
                src={activeUrl || undefined}
                controls
                className="max-w-full max-h-full"
                onLoadedData={() => setIsLoading(false)}
              />
            </div>
          ) : (
            <div className="text-center max-w-md mx-auto p-6">
              <div className="w-20 h-20 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto mb-6 text-slate-400">
                <FileText size={40} />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
                Format Berkas "{(ext || file.file_type).toUpperCase()}"
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
                Format ini dapat dibuka langsung di browser atau diunduh ke Mac Anda.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="w-full sm:w-auto px-5 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download size={16} />
                  Download
                </button>
                <button
                  type="button"
                  onClick={handleOpenNewTab}
                  className="w-full sm:w-auto px-6 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ExternalLink size={16} />
                  Buka di Tab Baru
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
