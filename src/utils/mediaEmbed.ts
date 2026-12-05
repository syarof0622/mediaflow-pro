export function detectMediaPlatform(url: string): string {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();

    if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) return 'youtube';
    if (hostname.includes('vimeo.com')) return 'vimeo';
    if (hostname.includes('instagram.com')) return 'instagram';
    if (hostname.includes('tiktok.com')) return 'tiktok';
    if (hostname.includes('facebook.com') || hostname.includes('fb.watch')) return 'facebook';
    if (hostname.includes('twitter.com') || hostname.includes('x.com')) return 'x_twitter';
    if (hostname.includes('drive.google.com')) return 'google_drive';

    return 'generic';
  } catch {
    return 'generic';
  }
}

export function parseYouTubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      return parsed.pathname.slice(1);
    }
    if (parsed.pathname.includes('/shorts/')) {
      return parsed.pathname.split('/shorts/')[1];
    }
    return parsed.searchParams.get('v');
  } catch {
    return null;
  }
}

export function parseVimeoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/(\d+)/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function parseInstagramId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/(?:p|reel|tv)\/([A-Za-z0-9_-]+)/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function parseTikTokId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/video\/(\d+)/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function getEmbedUrl(url: string, platform: string): string | null {
  if (platform === 'youtube') {
    const id = parseYouTubeId(url);
    return id ? `https://www.youtube.com/embed/${id}` : null;
  }
  if (platform === 'vimeo') {
    const id = parseVimeoId(url);
    return id ? `https://player.vimeo.com/video/${id}` : null;
  }
  if (platform === 'google_drive') {
    try {
      const parsed = new URL(url);

      // Check for 'id' query parameter first (common in /open?id= or /uc?id=)
      const idParam = parsed.searchParams.get('id');
      if (idParam) {
        if (parsed.pathname.includes('/folders')) {
          return `https://drive.google.com/embeddedfolderview?id=${idParam}#grid`;
        }
        return `https://drive.google.com/file/d/${idParam}/preview`;
      }

      // Folder ID extraction
      if (parsed.pathname.includes('/folders/')) {
        const parts = parsed.pathname.split('/');
        const id = parts[parts.indexOf('folders') + 1];
        if (id) {
          const rk = parsed.searchParams.get('resourcekey');
          return `https://drive.google.com/embeddedfolderview?id=${id}${rk ? `&resourcekey=${encodeURIComponent(rk)}` : ''}#grid`;
        }
      }

      // File ID extraction
      if (parsed.pathname.includes('/file/d/')) {
        const parts = parsed.pathname.split('/');
        const id = parts[parts.indexOf('d') + 1];
        if (id) {
          return `https://drive.google.com/file/d/${id}/preview`;
        }
      }

      // Document ID extraction
      if (parsed.pathname.includes('/document/d/')) {
        const parts = parsed.pathname.split('/');
        const id = parts[parts.indexOf('d') + 1];
        if (id) {
          return `https://docs.google.com/document/d/${id}/preview`;
        }
      }

      // Spreadsheets
      if (parsed.pathname.includes('/spreadsheets/d/')) {
        const parts = parsed.pathname.split('/');
        const id = parts[parts.indexOf('d') + 1];
        if (id) {
          return `https://docs.google.com/spreadsheets/d/${id}/preview`;
        }
      }

      // Presentations
      if (parsed.pathname.includes('/presentation/d/')) {
        const parts = parsed.pathname.split('/');
        const id = parts[parts.indexOf('d') + 1];
        if (id) {
          return `https://docs.google.com/presentation/d/${id}/preview`;
        }
      }

      // Forms
      if (parsed.pathname.includes('/forms/d/')) {
        const parts = parsed.pathname.split('/');
        const id = parts[parts.indexOf('d') + 1];
        if (id) {
          return `https://docs.google.com/forms/d/${id}/viewform?embedded=true`;
        }
      }

      // Fallbacks
      if (url.includes('/view')) {
         return url.replace('/view', '/preview');
      } else if (url.includes('/edit')) {
         return url.replace('/edit', '/preview');
      }
      
      return url;
    } catch {
      if (url.includes('/view')) return url.replace('/view', '/preview');
      if (url.includes('/edit')) return url.replace('/edit', '/preview');
      return url;
    }
  }
  if (platform === 'instagram') {
    const id = parseInstagramId(url);
    return id ? `https://www.instagram.com/p/${id}/embed` : null;
  }
  if (platform === 'tiktok') {
    const id = parseTikTokId(url);
    return id ? `https://www.tiktok.com/embed/v2/${id}` : null;
  }
  // Generic and unsupported platforms will return the raw URL to attempt iframe
  return url;
}

export function timestampToSeconds(label: string): number {
  const parts = label.split(':').map(Number);
  if (parts.some(isNaN)) return 0;

  if (parts.length === 3) {
    // HH:MM:SS
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    // MM:SS
    return parts[0] * 60 + parts[1];
  } else if (parts.length === 1) {
    // SS
    return parts[0];
  }
  return 0;
}

export function secondsToTimestamp(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00';

  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  if (h > 0) {
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export function normalizeTimestampInput(input: string): { seconds: number, label: string } | null {
  const cleaned = input.trim();
  // Match formats: 15, 00:15, 01:10:15
  const timestampRegex = /^(\d{1,2}:)?(\d{1,2}:)?\d{1,2}$/;

  if (!timestampRegex.test(cleaned)) return null;

  const seconds = timestampToSeconds(cleaned);
  const label = secondsToTimestamp(seconds);

  return { seconds, label };
}

export async function fetchUrlTitle(url: string): Promise<string> {
  // 1. Check for specific platforms that support direct oEmbed
  try {
    const isYouTube = url.includes('youtube.com') || url.includes('youtu.be');
    const isTikTok = url.includes('tiktok.com');

    if (isYouTube) {
      const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.title) return data.title;
      }
    } else if (isTikTok) {
      const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.title) return data.title;
      }
    } else {
      // Fallback to noembed for other generic video sites (Vimeo etc.)
      const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(url)}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.title) return data.title;
      }
    }
  } catch (err) {
    console.error('Failed to fetch from primary oEmbed sources', err);
  }

  // 2. Try microlink (Best for Google Drive, Figma, general websites)
  try {
    const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}`);
    if (res.ok) {
      const data = await res.json();
      if (data.status === 'success' && data.data && data.data.title) {
        return data.data.title;
      }
    }
  } catch (err) {
    console.error('Failed to fetch from microlink', err);
  }

  // 3. Ultimate fallback: Fetch raw HTML via AllOrigins CORS proxy and extract <title> (Good for TikTok and stubborn sites)
  try {
    const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.contents) {
        const match = data.contents.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (match && match[1]) {
          // Clean up basic HTML entities
          let title = match[1].trim();
          title = title.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
          return title;
        }
      }
    }
  } catch (err) {
    console.error('Failed to fetch from allorigins', err);
  }

  // 4. If all fails, fallback to smart hostname or URL type
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.replace(/^www\./, '');

    // Smart fallbacks for Google Drive
    if (hostname.includes('drive.google.com') || hostname.includes('docs.google.com')) {
      if (parsed.pathname.includes('/folders/')) return 'Google Drive Folder';
      if (parsed.pathname.includes('/document/')) return 'Google Docs Document';
      if (parsed.pathname.includes('/spreadsheets/')) return 'Google Sheets Spreadsheet';
      if (parsed.pathname.includes('/presentation/')) return 'Google Slides Presentation';
      if (parsed.pathname.includes('/file/')) return 'Google Drive File';
      return 'Google Drive Link';
    }

    return hostname;
  } catch {
    return 'New Media Link';
  }
}
