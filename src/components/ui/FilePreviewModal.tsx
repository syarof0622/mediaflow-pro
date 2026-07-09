import React, { useState } from 'react';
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
  const [isLoading, setIsLoading] = useState(true);

  if (!isOpen || !file) return null;

  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(file.file_type.toLowerCase());
  const isPdf = file.file_type.toLowerCase() === 'pdf';
  const isVideo = ['mp4', 'webm', 'ogg'].includes(file.file_type.toLowerCase());

  const handleOpenNewTab = () => {
    window.open(file.file_url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm" onClick={onClose}>
      <div 
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-500 flex-shrink-0">
              {isImage ? <ImageIcon size={20} /> : <FileText size={20} />}
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 dark:text-white truncate">{file.file_name}</h3>
              <p className="text-xs text-slate-500 uppercase tracking-wider">{file.file_type}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button type="button" 
              onClick={handleOpenNewTab}
              className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-xl transition-colors flex items-center gap-2"
              title="Open in new tab"
            >
              <ExternalLink size={18} />
              <span className="text-sm font-medium hidden sm:block">Open</span>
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
        <div className="flex-1 overflow-hidden relative bg-slate-100/50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-8">
          {isImage ? (
            <div className="relative w-full h-full flex items-center justify-center">
              {isLoading && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
                </div>
              )}
              <img 
                src={file.file_url} 
                alt={file.file_name} 
                className={`max-w-full max-h-full object-contain rounded-lg shadow-sm transition-opacity duration-300 ${isLoading ? 'opacity-0' : 'opacity-100'}`}
                onLoad={() => setIsLoading(false)}
              />
            </div>
          ) : isPdf ? (
            <div className="w-full h-full rounded-xl overflow-hidden bg-white shadow-sm border border-slate-200 dark:border-slate-800 relative">
              {isLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-50 dark:bg-slate-900 z-10">
                  <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
                </div>
              )}
              <iframe 
                src={`${file.file_url}#toolbar=0`} 
                className="w-full h-full border-none"
                title={file.file_name}
                onLoad={() => setIsLoading(false)}
              />
            </div>
          ) : isVideo ? (
            <div className="w-full h-full rounded-xl overflow-hidden bg-black shadow-sm flex items-center justify-center">
               <video 
                  src={file.file_url} 
                  controls 
                  className="max-w-full max-h-full"
                  onLoadedData={() => setIsLoading(false)}
               />
            </div>
          ) : (
            <div className="text-center max-w-md mx-auto">
              <div className="w-20 h-20 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto mb-6 text-slate-400">
                <FileText size={40} />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
                Preview not available
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-8">
                The file format "{file.file_type.toUpperCase()}" cannot be previewed. Please open the file in a new tab to view its contents.
              </p>
              <button type="button" 
                onClick={handleOpenNewTab}
                className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl font-semibold shadow-sm shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 mx-auto"
              >
                <ExternalLink size={18} />
                Open in a new tab
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
