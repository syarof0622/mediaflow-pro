import React from 'react';
import { Download, FileText, Image, X } from 'lucide-react';

export interface AttachmentBubbleProps {
  metadata: Record<string, any> | null | undefined;
  isOwn: boolean;
}

export function AttachmentBubble({ metadata, isOwn }: AttachmentBubbleProps) {
  const [lightbox, setLightbox] = React.useState(false);
  const att = metadata?.attachment;
  if (!att) return null;

  const isImage = att.attachmentType === 'image' || att.mimeType?.startsWith('image/');
  const fileSize = att.size ? `${(att.size / 1024).toFixed(0)} KB` : '';

  if (isImage) {
    return (
      <>
        <div
          className={`mt-2 rounded-2xl overflow-hidden border max-w-xs cursor-zoom-in shadow-sm ${
            isOwn ? 'border-[#D5CCF8]/60' : 'border-slate-200 dark:border-slate-700'
          }`}
          onClick={() => setLightbox(true)}
          title="Click to expand"
        >
          <img
            src={att.url}
            alt={att.name || 'Image'}
            className="w-full max-h-56 object-cover block"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
          <div
            className={`px-3 py-1.5 flex items-center gap-1.5 text-[10px] font-medium ${
              isOwn
                ? 'bg-[#ECE8FD]/70 dark:bg-indigo-950/60 text-[#14151A] dark:text-slate-200'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-500'
            }`}
          >
            <Image size={10} />
            <span className="truncate max-w-[180px]">{att.name}</span>
            {fileSize && <span className="shrink-0 opacity-70">· {fileSize}</span>}
          </div>
        </div>
        {lightbox && (
          <div
            className="fixed inset-0 bg-black/80 z-[200] flex items-center justify-center p-4 cursor-zoom-out"
            onClick={() => setLightbox(false)}
          >
            <div className="relative max-w-4xl max-h-[90dvh] w-full" onClick={(e) => e.stopPropagation()}>
              <img src={att.url} alt={att.name} className="w-full h-full object-contain rounded-xl shadow-2xl" />
              <div className="absolute top-3 right-3 flex gap-2">
                <a
                  href={att.url}
                  download={att.name}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 bg-white/20 hover:bg-white/30 text-white rounded-lg backdrop-blur-sm"
                  title="Download"
                >
                  <Download size={16} />
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(false)}
                  className="p-2 bg-white/20 hover:bg-white/30 text-white rounded-lg backdrop-blur-sm"
                >
                  <X size={16} />
                </button>
              </div>
              <p className="text-center text-white/60 text-xs mt-2">
                {att.name} {fileSize && `· ${fileSize}`}
              </p>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div
      className={`mt-2 rounded-2xl overflow-hidden border max-w-xs ${
        isOwn
          ? 'bg-[#ECE8FD]/70 dark:bg-indigo-950/60 border-[#E5DEFC] dark:border-indigo-800/50 text-[#14151A] dark:text-indigo-100'
          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white'
      }`}
    >
      <div className="px-4 py-3 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/40 flex items-center justify-center shrink-0">
          <FileText size={18} className="text-rose-500" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold truncate max-w-[160px]">{att.name || 'Document'}</p>
          <p className="text-[10px] opacity-60 mt-0.5">{fileSize} · PDF</p>
        </div>
      </div>
      <div
        className={`px-4 py-2 border-t ${
          isOwn ? 'border-[#E5DEFC] dark:border-indigo-800/50' : 'border-slate-100 dark:border-slate-700'
        }`}
      >
        <a
          href={att.url}
          target="_blank"
          rel="noopener noreferrer"
          download={att.name}
          className="flex items-center gap-1.5 text-[11px] font-bold transition-colors text-[#7C6AF2] dark:text-indigo-300 hover:underline"
        >
          <Download size={12} /> Download / Open
        </a>
      </div>
    </div>
  );
}
