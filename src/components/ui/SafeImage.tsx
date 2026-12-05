import { useStorageUrl } from '../../hooks/useStorageUrl';
import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackText?: string;
}

export function SafeImage({ src, alt, className, fallbackText = 'Image unavailable', ...props }: SafeImageProps) {
  const resolvedSrc = useStorageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className || ''} flex flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500`}
        role="img"
        aria-label={alt || fallbackText}
      >
        <ImageOff size={20} />
        <span className="px-2 text-center text-[10px] font-medium leading-tight">{fallbackText}</span>
      </div>
    );
  }

  return <img {...props} loading={props.loading || 'lazy'} decoding={props.decoding || 'async'} src={resolvedSrc || undefined} alt={alt} className={className} onError={() => setFailed(true)} />;
}

interface SafePreviewImageProps extends SafeImageProps {
  fallbackSrc?: string;
  isVisible?: boolean;
}

/**
 * Displays a compressed preview image (`src`, e.g. `.webp`) and automatically falls back
 * to `fallbackSrc` if the compressed variant fails to load before showing the broken-image state.
 * Unmounts the `<img>` element when `isVisible` is false to release offscreen GPU/RAM bitmaps.
 */
export function SafePreviewImage({
  src,
  fallbackSrc,
  isVisible = true,
  alt,
  className,
  fallbackText,
  ...props
}: SafePreviewImageProps) {
  const [useFallback, setUseFallback] = useState(false);
  const primaryResolved = useStorageUrl(isVisible ? src : undefined);

  useEffect(() => {
    setUseFallback(false);
  }, [src, fallbackSrc]);

  if (!isVisible) {
    return (
      <div
        className={`${className || ''} bg-black/[0.04] dark:bg-white/[0.04]`}
        aria-hidden="true"
      />
    );
  }

  if (!useFallback && fallbackSrc && fallbackSrc !== src && src) {
    return (
      <img
        {...props}
        loading={props.loading || 'lazy'}
        decoding={props.decoding || 'async'}
        src={primaryResolved || undefined}
        alt={alt}
        className={className}
        onError={() => setUseFallback(true)}
      />
    );
  }

  return <SafeImage {...props} src={useFallback ? fallbackSrc : src} alt={alt} className={className} fallbackText={fallbackText} />;
}

interface SafeThumbnailImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  maxDimension?: number;
  fallbackText?: string;
}

/**
 * Renders a lightweight, downscaled HTML5 Canvas thumbnail for high-res images.
 * Prevents memory bloat and browser lag when rendering attachment galleries.
 */
export function SafeThumbnailImage({ maxDimension: _maxDimension = 320, ...props }: SafeThumbnailImageProps) {
  // Server thumbnails already exist. Avoid downloading and decoding the original
  // again into a canvas for every card, and avoid requiring CORS for display.
  return <SafeImage {...props} loading="lazy" decoding="async" />;
}

function compressImageFile(
  file: File,
  maxDimension: number,
  quality: number,
  mimeType: 'image/jpeg' | 'image/webp',
  extension: 'jpg' | 'webp'
): Promise<File> {
  return new Promise((resolve) => {
    // Only raster images that canvas supports
    const skipTypes = ['image/gif', 'image/svg+xml', 'image/svg'];
    if (!file.type.startsWith('image/') || skipTypes.includes(file.type)) {
      resolve(file);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    const cleanupUrl = () => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore revoke failures
      }
    };

    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      canvas.width = Math.max(width, 1);
      canvas.height = Math.max(height, 1);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        cleanupUrl();
        canvas.toBlob(
          (blob) => {
            canvas.width = 0;
            canvas.height = 0;
            if (blob) {
              const baseName = file.name.replace(/\.[^.]+$/, '');
              const actualExt = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : extension;
              const thumbFile = new File([blob], `${baseName}.${actualExt}`, {
                type: blob.type || mimeType,
                lastModified: Date.now(),
              });
              resolve(thumbFile);
            } else {
              resolve(file);
            }
          },
          mimeType,
          quality
        );
      } else {
        cleanupUrl();
        canvas.width = 0;
        canvas.height = 0;
        resolve(file);
      }
    };
    img.onerror = () => {
      cleanupUrl();
      resolve(file);
    };
    img.src = objectUrl;
  });
}

/**
 * Client-side compressor helper that converts heavy image files into lightweight thumbnails
 * before uploading to server storage (prevents server & bandwidth overload).
 *
 * Returns a File with `.jpg` extension so the server MIME check always passes.
 * GIF and SVG are returned as-is (canvas can't handle animated GIFs or SVG rasterization reliably).
 */
export function createThumbnailBlob(file: File, maxDimension = 320, quality = 0.75): Promise<File> {
  return compressImageFile(file, maxDimension, quality, 'image/jpeg', 'jpg');
}

/**
 * Compresses an image file into a lightweight `.webp` preview file suitable for low-RAM canvas display.
 */
export function createWebpThumbnailBlob(file: File, maxDimension = 400, quality = 0.72): Promise<File> {
  return compressImageFile(file, maxDimension, quality, 'image/webp', 'webp');
}
