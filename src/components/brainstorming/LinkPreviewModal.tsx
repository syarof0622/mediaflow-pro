import React, { useState } from 'react';
import { X, ExternalLink, Loader2 } from 'lucide-react';
import { detectMediaPlatform, getEmbedUrl } from '../../utils/mediaEmbed';

interface LinkPreviewModalProps {
  url: string;
  onClose: () => void;
}

export function LinkPreviewModal({ url, onClose }: LinkPreviewModalProps) {
  const [isLoading, setIsLoading] = useState(true);
  
  const fullUrl = url.startsWith('http') ? url : `https://${url}`;
  const platform = detectMediaPlatform(fullUrl);
  const embedUrl = getEmbedUrl(fullUrl, platform);

  const isPortrait = platform === 'tiktok' || platform === 'instagram' || fullUrl.includes('/shorts/');
  const modalMaxWidth = isPortrait ? 'max-w-[380px]' : 'max-w-4xl';
  const iframeClasses = isPortrait 
    ? 'w-full h-[650px] border-0 mx-auto' 
    : 'w-full aspect-video border-0';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
      <div 
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
        onClick={onClose}
      />
      
      <div className={`relative bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full ${modalMaxWidth} max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-200`}>
        
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 shrink-0">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex items-center justify-center w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 shrink-0">
              <ExternalLink size={16} />
            </div>
            <div className="truncate">
              <h3 className="font-semibold text-slate-900 dark:text-white truncate">Link Preview</h3>
              <a 
                href={fullUrl} 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline truncate block"
              >
                {fullUrl}
              </a>
            </div>
          </div>
          <button type="button" 
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className={`relative flex-1 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden ${isPortrait ? '' : 'min-h-[30vh] sm:min-h-[500px]'}`}>
          {isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 size={32} className="animate-spin text-indigo-500" />
              <p className="text-sm font-medium">Loading preview...</p>
            </div>
          )}
          
          {embedUrl ? (
            <iframe
              src={embedUrl}
              className={`${iframeClasses} transition-opacity duration-300 ${isLoading ? 'opacity-0' : 'opacity-100'}`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              onLoad={() => setIsLoading(false)}
            />
          ) : (
            <div className="text-center p-6">
              <div className="w-16 h-16 bg-slate-200 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
                <ExternalLink size={24} />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">Preview Not Available</h3>
              <p className="text-slate-500 dark:text-slate-400 max-w-sm mx-auto mb-6">
                This link cannot be previewed directly inside the application due to security restrictions of the target website.
              </p>
              <a 
                href={fullUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-colors"
              >
                Open in New Tab <ExternalLink size={16} />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
