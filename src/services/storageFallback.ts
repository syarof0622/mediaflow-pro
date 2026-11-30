import { supabase } from '../lib/supabase';
import { getRuntimeConfig } from '../lib/runtimeConfig';

export function parseSupabaseFile(url: string | null | undefined): { bucket: string; path: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.origin !== new URL(getRuntimeConfig()?.SUPABASE_URL || '').origin) return null;
    const match = parsed.pathname.match(/^\/storage\/v1\/object\/(?:sign|public|authenticated)\/(private-media|media-assets|avatars|chat-attachments|report-exports)\/(.+)$/);
    return match ? { bucket: match[1], path: decodeURIComponent(match[2]) } : null;
  } catch { return null; }
}

export async function refreshStorageUrl(url: string): Promise<string> {
  const file = parseSupabaseFile(url);
  if (!file || file.bucket === 'avatars') return url;
  const { data, error } = await supabase.storage.from(file.bucket).createSignedUrl(file.path, 3600);
  if (error || !data?.signedUrl) throw error || new Error('File is not accessible');
  return data.signedUrl;
}

export async function uploadStorageFallback(file: File, workspaceId: string, resourcePath: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Please sign in before uploading files');
  const parts = resourcePath.split('/');
  const bucket = parts[0] === 'chat' ? 'chat-attachments'
    : parts[0] === 'exports' ? 'report-exports'
    : ['avatars', 'branding'].includes(parts[0]) ? 'avatars' : 'media-assets';
  const extension = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
  const filename = `${crypto.randomUUID()}.${extension}`;
  const storagePath = bucket === 'chat-attachments' ? `${workspaceId}/${parts[1]}/${user.id}/${filename}`
    : bucket === 'avatars' ? `${user.id}/${workspaceId}/${filename}`
    : bucket === 'report-exports' ? `${workspaceId}/exports/${file.name.replace(/[^a-zA-Z0-9_.-]/g, '_')}`
    : `${workspaceId}/${resourcePath}/${user.id}/${filename}`;

  let targetBucket = bucket;
  let { error } = await supabase.storage.from(targetBucket).upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: false });

  // If media-assets fails because bucket not found, attempt private-media
  if (error && targetBucket === 'media-assets' && error.message?.toLowerCase().includes('not found')) {
    const retry = await supabase.storage.from('private-media').upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (!retry.error) {
      error = null;
      targetBucket = 'private-media';
    }
  }

  if (error) {
    throw new Error(`Supabase fallback storage (${targetBucket}) is not ready: ${error.message}. Create the '${targetBucket}' bucket in Supabase Storage.`);
  }

  let url: string;
  if (targetBucket === 'avatars' || targetBucket === 'media-assets') {
    url = supabase.storage.from(targetBucket).getPublicUrl(storagePath).data.publicUrl;
  } else {
    const { data, error: signError } = await supabase.storage.from(targetBucket).createSignedUrl(storagePath, 3600 * 24);
    if (signError || !data?.signedUrl) {
      url = supabase.storage.from(targetBucket).getPublicUrl(storagePath).data.publicUrl;
    } else {
      url = data.signedUrl;
    }
  }
  return { url, thumbnail_url: url, storagePath, bucket: targetBucket };
}
