/**
 * Computes a salted SHA-256 hex digest using the Web Crypto API.
 * Keeps admin password verification free of plaintext storage.
 */
export async function hashWithSalt(value: string, salt: string): Promise<string> {
  const normalized = value.trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${normalized}`);
  const buffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSalt(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function maskPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/\s+/g, '');
  if (cleaned.length <= 4) return '****';
  return `${cleaned.slice(0, 3)}****${cleaned.slice(-3)}`;
}
