import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

/** 256-bit URL-safe random token. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hmac(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Keyed hash of an IP address: lets us rate-limit and show "same network" without storing raw IPs. */
export function ipHash(secret: string, ip: string | undefined | null): string | null {
  if (!ip) return null;
  return hmac(secret, `ip:${ip}`).slice(0, 32);
}

/**
 * Application-level field encryption (AES-256-GCM) for selected high-risk fields (G-11):
 * self-reported condition notes, birth-record notes and AI conversation content.
 * Format: `enc:v1:<keyId>:<iv>:<tag>:<ciphertext>` (base64url). The previous key decrypts during rotation.
 */
export class FieldCipher {
  private readonly keys = new Map<string, Buffer>();
  private readonly currentId: string;

  constructor(currentKeyB64: string, previousKeyB64?: string) {
    const current = Buffer.from(currentKeyB64, 'base64');
    if (current.length !== 32) throw new Error('Encryption key must be 32 bytes');
    this.currentId = sha256(current).slice(0, 8);
    this.keys.set(this.currentId, current);
    if (previousKeyB64) {
      const prev = Buffer.from(previousKeyB64, 'base64');
      if (prev.length === 32) this.keys.set(sha256(prev).slice(0, 8), prev);
    }
  }

  encrypt(plain: string | null | undefined): string | null {
    if (plain === null || plain === undefined || plain === '') return plain ?? null;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.keys.get(this.currentId)!, iv);
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['enc', 'v1', this.currentId, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ct.toString('base64url')].join(':');
  }

  decrypt(value: string | null | undefined): string | null {
    if (!value) return value ?? null;
    if (!value.startsWith('enc:v1:')) return value;
    const [, , keyId, iv, tag, ct] = value.split(':');
    const key = this.keys.get(keyId);
    if (!key) throw new Error('Unknown encryption key');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
  }
}
