import React from 'react';
import { Download, FileText, Image, X } from 'lucide-react';

export interface AttachmentBubbleProps {
  metadata: Record<string, any> | null | undefined;
  isOwn: boolean;
}

export function AttachmentBubble({ metadata, isOwn }: AttachmentBubbleProps) {
  const [lightbox, setLightbox] = React.useState(false);
  const [zoomed, setZoomed] = React.useState(false);
  React.useEffect(() => {
    if (!lightbox) {
      setZoomed(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightbox]);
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
            className="w-full h-auto max-h-96 object-contain bg-slate-100 dark:bg-slate-800 block"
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
            className="fixed inset-0 bg-black/85 z-[200] overflow-auto overscroll-contain"
            onClick={() => (zoomed ? setZoomed(false) : setLightbox(false))}
            role="dialog"
            aria-label={att.name || 'Image preview'}
          >
            <div className="fixed top-3 right-3 z-10 flex gap-2" onClick={(e) => e.stopPropagation()}>
              <a
                href={att.url}
                download={att.name}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 bg-white/20 hover:bg-white/30 text-white rounded-lg backdrop-blur-sm"
                title="Download"
              >
                <Download size={16} />
              </a>
              <button
                type="button"
                onClick={() => setLightbox(false)}
                aria-label="Close preview"
                className="p-2.5 bg-white/20 hover:bg-white/30 text-white rounded-lg backdrop-blur-sm"
              >
                <X size={16} />
              </button>
            </div>
            {/* Default: the whole image fits the screen. Tap/click to view it at full size and scroll. */}
            <div className={`min-h-full flex flex-col items-center justify-center p-4 ${zoomed ? 'justify-start' : ''}`}>
              <img
                src={att.url}
                alt={att.name}
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomed((z) => !z);
                }}
                className={`rounded-xl shadow-2xl ${
                  zoomed
                    ? 'max-w-none w-auto cursor-zoom-out'
                    : 'max-w-[95vw] max-h-[82dvh] w-auto h-auto object-contain cursor-zoom-in'
                }`}
              />
              <p className="text-center text-white/60 text-xs mt-3" onClick={(e) => e.stopPropagation()}>
                {att.name} {fileSize && `· ${fileSize}`}
                {!zoomed && ' · ketuk gambar untuk ukuran penuh'}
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
