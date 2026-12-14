import React from 'react';
import { Download, FileText, Image, X } from 'lucide-react';
import { FILE_KIND_TILE, getFileKind } from './chatMessageFeatures';

export interface AttachmentBubbleProps {
  metadata: Record<string, any> | null | undefined;
  isOwn: boolean;
  /** Rendered inside a message bubble (WhatsApp style): no outer margin/border, tighter spacing. */
  embedded?: boolean;
}

export function AttachmentBubble({ metadata, isOwn, embedded = false }: AttachmentBubbleProps) {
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
          className={
            embedded
              ? 'mb-1 rounded-md overflow-hidden max-w-[300px] cursor-zoom-in'
              : `mt-2 rounded-2xl overflow-hidden border max-w-xs cursor-zoom-in shadow-sm ${
                  isOwn ? 'border-[#D5CCF8]/60' : 'border-slate-200 dark:border-slate-700'
                }`
          }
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
              {!zoomed && (
                <p className="text-center text-white/60 text-xs mt-3" onClick={(e) => e.stopPropagation()}>
                  Ketuk gambar untuk ukuran penuh
                </p>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  // Documents: one compact square-ish card (icon, name, type and size); the whole card opens/downloads it.
  const { kind, ext } = getFileKind(att.name);
  return (
    <a
      href={att.url}
      target="_blank"
      rel="noopener noreferrer"
      download={att.name}
      title={`Buka / unduh ${att.name || 'dokumen'}`}
      className={`flex items-center gap-3 w-[240px] max-w-full rounded-lg p-2.5 transition-colors ${
        embedded
          ? 'mb-1 bg-black/[0.06] dark:bg-black/25 hover:bg-black/10 text-inherit'
          : `mt-2 border ${
              isOwn
                ? 'bg-[#ECE8FD]/70 dark:bg-indigo-950/60 border-[#E5DEFC] dark:border-indigo-800/50 text-[#14151A] dark:text-indigo-100'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white'
            }`
      }`}
    >
      <div className={`w-11 h-11 rounded-lg border flex flex-col items-center justify-center shrink-0 ${FILE_KIND_TILE[kind]}`}>
        <FileText size={18} />
        <span className="text-[8px] font-bold leading-none mt-0.5">{ext}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold truncate">{att.name || 'Dokumen'}</p>
        <p className="text-[10.5px] opacity-65 mt-0.5">
          {ext}
          {fileSize ? ` · ${fileSize}` : ''}
        </p>
      </div>
      <Download size={16} className="shrink-0 opacity-60" />
    </a>
  );
}
