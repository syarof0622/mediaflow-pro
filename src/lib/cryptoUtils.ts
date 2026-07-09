/**
 * Cryptographically Secure Pseudo-Random Number Generator (CSPRNG) Utilities
 * Replaces insecure Math.random() usage for sensitive tokens and unique identifiers.
 */

/**
 * Generates a secure random hex string of a given byte length.
 * @param bytes Number of random bytes to generate (default 16 bytes = 32 hex chars)
 */
export function generateSecureToken(bytes: number = 16): string {
  const array = new Uint8Array(bytes);
  window.crypto.getRandomValues(array);
  return Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates a secure random 6-digit numeric string (e.g. for tickets).
 */
export function generateSecureNumericId(length: number = 6): string {
  const array = new Uint32Array(1);
  window.crypto.getRandomValues(array);
  const max = Math.pow(10, length);
  const min = Math.pow(10, length - 1);
  return Math.floor(min + (array[0] % (max - min))).toString();
}

/**
 * Generates a secure file name appending a CSPRNG string.
 */
export function generateSecureFileName(prefix: string, ext: string): string {
  const secureRandom = generateSecureToken(8);
  return `${prefix}-${secureRandom}.${ext}`;
}
