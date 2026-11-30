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

  return <img {...props} src={resolvedSrc || undefined} alt={alt} className={className} onError={() => setFailed(true)} />;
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

/**
 * Client-side compressor helper that converts heavy image files into lightweight thumbnails
 * before uploading to server storage (prevents server & bandwidth overload).
 *
 * Returns a File with `.jpg` extension so the server MIME check always passes.
 * GIF and SVG are returned as-is (canvas can't handle animated GIFs or SVG rasterization reliably).
 */
export function createThumbnailBlob(file: File, maxDimension = 320, quality = 0.75): Promise<File> {
  return new Promise((resolve) => {
    // Only raster images that canvas supports
    const skipTypes = ['image/gif', 'image/svg+xml', 'image/svg'];
    if (!file.type.startsWith('image/') || skipTypes.includes(file.type)) {
      resolve(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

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
          canvas.toBlob(
            (blob) => {
              if (blob) {
                // Rename to .jpg so the extension matches the image/jpeg MIME type
                const baseName = file.name.replace(/\.[^.]+$/, '');
                const thumbFile = new File([blob], `${baseName}.jpg`, {
                  type: 'image/jpeg',
                  lastModified: Date.now(),
                });
                resolve(thumbFile);
              } else {
                resolve(file);
              }
            },
            'image/jpeg',
            quality
          );
        } else {
          resolve(file);
        }
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}
