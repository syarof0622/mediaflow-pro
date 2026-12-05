import React, { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { useStorageUrl } from '../../hooks/useStorageUrl';
import { SafeThumbnailImage } from './SafeImage';
import { renderPdfUrlThumbnailDataUrl } from '../../utils/pdfThumbnail';

interface PdfThumbnailProps {
  fileUrl?: string | null;
  thumbnailUrl?: string | null;
  fileName: string;
  compact?: boolean;
}

function getSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const base = window.location.origin && window.location.origin !== 'null' ? window.location.origin : window.location.href;
    const parsed = new URL(raw, base);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function isLikelyMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

function PdfFallbackIcon({ compact = true, loading = false }: { compact?: boolean; loading?: boolean }) {
  return (
    <div className={`w-full h-full flex flex-col items-center justify-center p-2 relative overflow-hidden bg-rose-50/60 dark:bg-rose-950/20 ${loading ? 'animate-pulse' : ''}`}>
      <div
        className={`${compact ? 'w-10 h-13 rounded-lg p-1.5' : 'w-14 h-18 rounded-xl shadow-md p-2'} bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 flex flex-col items-center justify-center group-hover:scale-105 transition-transform duration-300`}
      >
        <FileText size={compact ? 18 : 24} className="text-[#DC2626] dark:text-rose-400 mb-1" />
        <div className={`${compact ? 'w-6' : 'w-9'} h-0.5 bg-[#EAECEF] dark:bg-slate-700 rounded-full mb-0.5`} />
        <div className={`${compact ? 'w-4' : 'w-6'} h-0.5 bg-[#F4F5F7] dark:bg-slate-700/60 rounded-full`} />
      </div>
    </div>
  );
}

export function PdfThumbnail({ fileUrl, thumbnailUrl, fileName, compact = true }: PdfThumbnailProps) {
  const hasImageThumb = Boolean(thumbnailUrl && !thumbnailUrl.toLowerCase().split('?')[0].endsWith('.pdf'));
  const resolvedPdfUrl = useStorageUrl(!hasImageThumb ? fileUrl : undefined);
  const [renderedDataUrl, setRenderedDataUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'iframe' | 'fallback'>(
    hasImageThumb ? 'ready' : 'loading'
  );
  const [iframeLoaded, setIframeLoaded] = useState(false);

  useEffect(() => {
    if (hasImageThumb) {
      setStatus('ready');
      setRenderedDataUrl(null);
      return;
    }

    if (!resolvedPdfUrl) {
      setStatus(fileUrl ? 'loading' : 'fallback');
      return;
    }

    let cancelled = false;
    setStatus('loading');
    setRenderedDataUrl(null);
    setIframeLoaded(false);

    renderPdfUrlThumbnailDataUrl(resolvedPdfUrl, compact ? 380 : 480).then((dataUrl) => {
      if (cancelled) return;
      if (dataUrl) {
        setRenderedDataUrl(dataUrl);
        setStatus('ready');
        return;
      }

      const safeUrl = getSafeHttpUrl(resolvedPdfUrl);
      if (safeUrl && !isLikelyMobileBrowser()) {
        setStatus('iframe');
      } else {
        setStatus('fallback');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [hasImageThumb, resolvedPdfUrl, fileUrl, compact]);

  const badge = (
    <span
      className={`absolute ${compact ? 'top-1.5 right-1.5 px-1.5 py-0.5 text-[8px]' : 'top-2.5 right-2.5 px-2 py-0.5 text-[9px] shadow-xs'} font-black tracking-wider bg-rose-600 text-white rounded-md z-10 uppercase pointer-events-none`}
    >
      PDF
    </span>
  );

  if (hasImageThumb && thumbnailUrl) {
    return (
      <>
        <SafeThumbnailImage
          src={thumbnailUrl}
          alt={fileName}
          maxDimension={320}
          className="w-full h-full object-cover object-top bg-white group-hover:scale-105 transition-transform duration-300"
          fallbackText="PDF"
        />
        {badge}
      </>
    );
  }

  if (status === 'ready' && renderedDataUrl) {
    return (
      <>
        <img
          src={renderedDataUrl}
          alt={fileName}
          className="w-full h-full object-cover object-top bg-white group-hover:scale-105 transition-transform duration-300"
        />
        {badge}
      </>
    );
  }

  if (status === 'iframe') {
    const safeUrl = getSafeHttpUrl(resolvedPdfUrl);
    if (safeUrl) {
      return (
        <div className="w-full h-full relative overflow-hidden bg-white">
          {!iframeLoaded && <PdfFallbackIcon compact={compact} loading />}
          <iframe
            src={`${safeUrl}#page=1&toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
            title={fileName}
            tabIndex={-1}
            aria-hidden="true"
            loading="lazy"
            onLoad={() => setIframeLoaded(true)}
            onError={() => setStatus('fallback')}
            className={`border-0 pointer-events-none select-none bg-white transition-opacity duration-200 ${iframeLoaded ? 'opacity-100' : 'opacity-0'}`}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '250%',
              height: '250%',
              transform: 'scale(0.4)',
              transformOrigin: 'top left',
            }}
          />
          {badge}
        </div>
      );
    }
  }

  return (
    <>
      <PdfFallbackIcon compact={compact} loading={status === 'loading'} />
      {badge}
    </>
  );
}
