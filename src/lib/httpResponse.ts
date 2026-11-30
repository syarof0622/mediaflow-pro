export class HttpResponseError extends Error {
  constructor(message: string, public status: number, public transportFailure = false) {
    super(message);
    this.name = 'HttpResponseError';
  }
}

export function parseJsonResponse(text: string, contentType: string | null, status: number, service = 'Server'): any {
  if (/^\s*</.test(text) || (contentType && !/\bjson\b/i.test(contentType))) {
    throw new HttpResponseError(`${service} mengembalikan halaman HTML/non-JSON (HTTP ${status}). Periksa proteksi bot pada endpoint API atau konfigurasi server.`, status, true);
  }
  let data: any;
  try { data = JSON.parse(text); } catch {
    throw new HttpResponseError(`${service} mengembalikan respons kosong atau JSON tidak valid (HTTP ${status}).`, status, true);
  }
  if (status < 200 || status >= 300) {
    const detail = typeof data?.error === 'string' ? data.error : data?.error?.message;
    throw new HttpResponseError(detail || `${service} failed (HTTP ${status}).`, status, status >= 500);
  }
  if (!data || typeof data !== 'object') throw new HttpResponseError(`${service} mengembalikan respons kosong.`, status, true);
  return data;
}

export async function readJsonResponse(response: Response, service?: string) {
  return parseJsonResponse(await response.text(), response.headers.get('content-type'), response.status, service);
}

// Fail over on network errors, transport errors, or server/WAF bot challenges
export function canFailOver(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (error instanceof HttpResponseError) {
    if (error.transportFailure) return true;
    // Status 403 with HTML/WAF bot challenge or server errors (500, 502, 503, 504)
    if ([0, 403, 500, 502, 503, 504].includes(error.status)) {
      const msg = error.message.toLowerCase();
      if (msg.includes('html') || msg.includes('bot') || msg.includes('server') || msg.includes('network') || msg.includes('timeout') || msg.includes('failed') || msg.includes('gagal')) {
        return true;
      }
    }
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('bot') || msg.includes('html') || msg.includes('timeout')) {
      return true;
    }
  }
  return false;
}

