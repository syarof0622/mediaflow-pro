/**
 * AES-GCM Encryption Service
 * Handles client-side encryption and decryption of chat messages.
 *
 * ARCHITECTURE NOTE:
 * The encryption key is generated per-channel and stored in the channel's metadata
 * column in Supabase. This provides "transport-level" encryption — messages are
 * encrypted in transit and at rest from the perspective of unauthorized DB readers.
 * However, this is NOT true End-to-End Encryption (E2EE) because:
 *   - Channel members with DB access could theoretically read the key from metadata.
 *   - Supabase/DB admins can read the metadata column.
 * True E2EE would require a per-user key exchange protocol (e.g., Signal Protocol)
 * where keys never leave the clients. This is a known architectural trade-off.
 *
 * On non-HTTPS contexts (e.g. LAN dev via HTTP), window.crypto.subtle is blocked
 * by browsers. All functions gracefully fall back to plaintext in that case.
 */

// Generate a new random AES-GCM key (returns base64 string)
export async function generateEncryptionKey(): Promise<string> {
  if (!window.crypto?.subtle) {
    console.warn('Crypto.subtle is not available (non-HTTPS context). Cannot generate encryption key.');
    return '';
  }
  
  const key = await window.crypto.subtle.generateKey(
    {
      name: 'AES-GCM',
      length: 256,
    },
    true,
    ['encrypt', 'decrypt']
  );
  
  const exported = await window.crypto.subtle.exportKey('raw', key);
  const exportedKeyBuffer = new Uint8Array(exported);
  const base64Key = btoa(String.fromCharCode.apply(null, Array.from(exportedKeyBuffer)));
  return base64Key;
}

// Convert base64 key back to CryptoKey
async function importKey(base64Key: string): Promise<CryptoKey | null> {
  if (!window.crypto?.subtle) {
    return null;
  }
  const binaryString = atob(base64Key);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  
  return await window.crypto.subtle.importKey(
    'raw',
    bytes,
    'AES-GCM',
    true,
    ['encrypt', 'decrypt']
  );
}

// Encrypt a string using the base64 key
export async function encryptMessage(text: string, base64Key: string): Promise<string> {
  if (!text || !base64Key) return text;
  
  if (!window.crypto?.subtle) {
    console.warn('Crypto.subtle is not available (non-HTTPS). Falling back to plaintext.');
    return text;
  }
  
  const key = await importKey(base64Key);
  if (!key) return text; // safety: importKey returned null
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  
  // Generate a random initialization vector (IV)
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  
  const encryptedContent = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
    },
    key,
    data
  );
  
  const encryptedBuffer = new Uint8Array(encryptedContent);
  const encryptedBase64 = btoa(String.fromCharCode.apply(null, Array.from(encryptedBuffer)));
  const ivBase64 = btoa(String.fromCharCode.apply(null, Array.from(iv)));
  
  // Format: iv.encryptedData
  return `${ivBase64}.${encryptedBase64}`;
}

// Decrypt a string using the base64 key
export async function decryptMessage(encryptedString: string, base64Key: string): Promise<string> {
  if (!encryptedString || !encryptedString.includes('.') || !base64Key) return encryptedString; // Might be plaintext or legacy
  
  if (!window.crypto?.subtle) {
    console.warn('Crypto.subtle is not available (non-HTTPS). Cannot decrypt message.');
    return encryptedString;
  }
  
  try {
    const [ivBase64, encryptedBase64] = encryptedString.split('.');
    
    const key = await importKey(base64Key);
    if (!key) return encryptedString; // safety: importKey returned null
    
    const ivBinary = atob(ivBase64);
    const iv = new Uint8Array(ivBinary.length);
    for (let i = 0; i < ivBinary.length; i++) {
      iv[i] = ivBinary.charCodeAt(i);
    }
    
    const encryptedBinary = atob(encryptedBase64);
    const encryptedData = new Uint8Array(encryptedBinary.length);
    for (let i = 0; i < encryptedBinary.length; i++) {
      encryptedData[i] = encryptedBinary.charCodeAt(i);
    }
    
    const decryptedContent = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv,
      },
      key,
      encryptedData
    );
    
    const decoder = new TextDecoder();
    return decoder.decode(decryptedContent);
  } catch (error) {
    console.error('Failed to decrypt message:', error);
    return '🔒 [Encrypted Message]';
  }
}
