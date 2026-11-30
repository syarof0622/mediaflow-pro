import { useStorageUrl } from '../../hooks/useStorageUrl';
import React, { useState } from 'react';
import { X, ExternalLink, Download, FileText, Image as ImageIcon, Loader2, RefreshCw } from 'lucide-react';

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
  const [isLoading, setIsLoading] = useState(true);
  const [pdfEngine, setPdfEngine] = useState<'google' | 'native'>('native');

  const resolvedUrl = useStorageUrl(isOpen ? file?.file_url : undefined);
  React.useEffect(() => { setIsLoading(true); }, [file?.file_url, isOpen]);
  if (!isOpen || !file) return null;

  const ext = file.file_type.toLowerCase();
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico'].includes(ext);
  const isPdf = ext === 'pdf';
  const isVideo = ['mp4', 'webm', 'ogg', 'mov', 'mkv', 'avi'].includes(ext);
  const isDoc = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'txt', 'rtf'].includes(ext);

  const handleOpenNewTab = () => {
    window.open(resolvedUrl || file.file_url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-sm" onClick={onClose}>
      <div 
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-500 flex-shrink-0">
              {isImage ? <ImageIcon size={20} /> : <FileText size={20} />}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">{file.file_name}</h3>
              <p className="text-[10px] sm:text-xs text-slate-500 uppercase tracking-wider">{file.file_type}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <button type="button" 
              onClick={handleOpenNewTab}
              className="px-3 py-2 text-slate-600 dark:text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-xl transition-colors flex items-center gap-1.5 border border-slate-200 dark:border-slate-700"
              title="Open in new tab"
            >
              <ExternalLink size={16} />
              <span className="text-xs font-bold hidden sm:inline">Buka di Tab Baru</span>
            </button>
            <button type="button" 
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-xl transition-colors"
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
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
                </div>
              )}
              <img 
                src={resolvedUrl || undefined} 
                alt={file.file_name} 
                className={`max-w-full max-h-full object-contain rounded-lg shadow-sm transition-opacity duration-300 ${isLoading ? 'opacity-0' : 'opacity-100'}`}
                onLoad={() => setIsLoading(false)}
                onError={() => setIsLoading(false)}
              />
            </div>
          ) : (isPdf || isDoc) ? (
            <div className="w-full h-full rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col relative">
              {/* PDF & Document Engine Selector Header */}
              <div className="bg-slate-100 dark:bg-slate-800 px-3 sm:px-4 py-2 flex items-center justify-between border-b border-slate-200 dark:border-slate-700 text-xs shrink-0">
                <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2 truncate">
                  <FileText size={14} className="text-indigo-500" />
                  Pratinjau Dokumen ({file.file_type.toUpperCase()})
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => { setIsLoading(true); setPdfEngine('google'); }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${pdfEngine === 'google' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'}`}
                  >
                    Google Viewer
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsLoading(true); setPdfEngine('native'); }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${pdfEngine === 'native' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'}`}
                  >
                    Direct View
                  </button>
                </div>
              </div>
              <div className="flex-1 relative overflow-hidden">
                {isLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 z-10 gap-2">
                    <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
                    <span className="text-xs text-slate-500 font-medium">Memuat dokumen...</span>
                  </div>
                )}
                {pdfEngine === 'google' ? (
                  <iframe 
                    src={`https://docs.google.com/gview?url=${encodeURIComponent(resolvedUrl || file.file_url)}&embedded=true`} 
                    className="w-full h-full border-none"
                    title={file.file_name}
                    onLoad={() => setIsLoading(false)}
                onError={() => setIsLoading(false)}
                  />
                ) : (
                  <object
                    data={`${file.file_url}#toolbar=1`}
                    type="application/pdf"
                    className="w-full h-full border-none"
                    onLoad={() => setIsLoading(false)}
                onError={() => setIsLoading(false)}
                  >
                    <div className="p-8 text-center flex flex-col items-center justify-center h-full gap-4">
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                        Browser atau server menolak tampilan iframe langsung.
                      </p>
                      <div className="flex gap-3">
                        <button
                          type="button"
                          onClick={() => setPdfEngine('google')}
                          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold shadow-md"
                        >
                          Gunakan Google Viewer
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenNewTab}
                          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
                        >
                          Buka di Tab Baru
                        </button>
                      </div>
                    </div>
                  </object>
                )}
              </div>
            </div>
          ) : isVideo ? (
            <div className="w-full h-full rounded-xl overflow-hidden bg-black shadow-sm flex items-center justify-center">
               <video 
                  src={resolvedUrl || undefined} 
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
                Format Berkas "{file.file_type.toUpperCase()}"
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
                Format ini dapat dibuka langsung di tab baru atau menggunakan Google Viewer Engine.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <button type="button" 
                  onClick={handleOpenNewTab}
                  className="w-full sm:w-auto px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold shadow-sm shadow-indigo-600/20 transition-all flex items-center justify-center gap-2"
                >
                  <ExternalLink size={18} />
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
