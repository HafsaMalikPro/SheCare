import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { promises as fs } from 'fs';
import { homedir } from 'os';
import { dirname, join, resolve, sep } from 'path';
import type { Readable } from 'stream';
import { ENV, type Env } from '../config/configuration';
import { hmac, safeEqual } from '../common/crypto';
import { AppError } from '../common/errors';

export interface SignedTokenPayload {
  key: string;
  op: 'get' | 'put';
  exp: number;
  fileName?: string;
  mimeType?: string;
  maxBytes?: number;
}

export interface SignedUrl {
  url: string;
  expiresAt: string;
  method: 'GET' | 'PUT';
  headers: Record<string, string>;
}

/**
 * Private object storage (§17: Cloudflare R2, S3-compatible). Objects are never public: every access is a
 * short-lived signed URL issued after an ownership check (FR-RPT-05, FR-DOC-05).
 * Drivers: `s3` (R2 in staging/production) and `local` (development; files outside the iCloud-synced tree,
 * served by the API through HMAC-signed, expiring URLs).
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly s3?: S3Client;
  private readonly root: string;
  readonly ttlSeconds: number;

  private localBase() {
    return (this.env.STORAGE_LOCAL_URL_BASE ?? this.env.API_URL).replace(/\/+$/, '');
  }

  constructor(@Inject(ENV) private readonly env: Env) {
    this.ttlSeconds = env.STORAGE_SIGNED_URL_TTL_SECONDS;
    this.root = env.STORAGE_LOCAL_ROOT ? resolve(env.STORAGE_LOCAL_ROOT) : join(homedir(), '.shecare', env.NODE_ENV === 'test' ? 'storage-test' : 'storage');
    if (env.STORAGE_DRIVER === 's3') {
      this.s3 = new S3Client({
        region: env.S3_REGION,
        endpoint: env.S3_ENDPOINT,
        forcePathStyle: Boolean(env.S3_ENDPOINT),
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
        credentials: env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } : undefined,
      });
    }
  }

  get driver() {
    return this.env.STORAGE_DRIVER;
  }

  private get bucket() {
    return this.env.S3_BUCKET ?? '';
  }

  async signedUpload(key: string, mimeType: string, maxBytes: number): Promise<SignedUrl> {
    const expiresAt = new Date(Date.now() + this.ttlSeconds * 1000);
    if (this.s3) {
      const url = await getSignedUrl(this.s3, new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: mimeType }), { expiresIn: this.ttlSeconds });
      return { url, method: 'PUT', headers: { 'Content-Type': mimeType }, expiresAt: expiresAt.toISOString() };
    }
    const token = this.sign({ key, op: 'put', exp: expiresAt.getTime(), mimeType, maxBytes });
    return { url: `${this.localBase()}/api/v1/files/${token}`, method: 'PUT', headers: { 'Content-Type': mimeType }, expiresAt: expiresAt.toISOString() };
  }

  /** Downloads are always `attachment` with a sanitised name, so browsers never render uploaded content inline (§18.2). */
  async signedDownload(key: string, fileName: string, mimeType: string): Promise<SignedUrl> {
    const expiresAt = new Date(Date.now() + this.ttlSeconds * 1000);
    const safeName = fileName.replace(/[^\w.\- ]/g, '_').slice(0, 150);
    if (this.s3) {
      const url = await getSignedUrl(
        this.s3,
        new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentDisposition: `attachment; filename="${safeName}"`, ResponseContentType: mimeType }),
        { expiresIn: this.ttlSeconds },
      );
      return { url, method: 'GET', headers: {}, expiresAt: expiresAt.toISOString() };
    }
    const token = this.sign({ key, op: 'get', exp: expiresAt.getTime(), fileName: safeName, mimeType });
    return { url: `${this.localBase()}/api/v1/files/${token}`, method: 'GET', headers: {}, expiresAt: expiresAt.toISOString() };
  }

  async put(key: string, body: Buffer, mimeType: string) {
    if (this.s3) {
      await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: mimeType }));
      return;
    }
    const path = this.localPath(key);
    await fs.mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await fs.writeFile(path, body, { mode: 0o600 });
  }

  async get(key: string): Promise<Buffer> {
    if (this.s3) {
      const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      const chunks: Buffer[] = [];
      for await (const chunk of res.Body as Readable) chunks.push(Buffer.from(chunk));
      return Buffer.concat(chunks);
    }
    return fs.readFile(this.localPath(key));
  }

  async head(key: string): Promise<{ size: number } | null> {
    try {
      if (this.s3) {
        const h = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
        return { size: Number(h.ContentLength ?? 0) };
      }
      const st = await fs.stat(this.localPath(key));
      return { size: st.size };
    } catch {
      return null;
    }
  }

  async delete(key: string) {
    try {
      if (this.s3) await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      else await fs.unlink(this.localPath(key));
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') this.logger.warn(`Failed to delete object: ${(e as Error).message}`);
    }
  }

  localPath(key: string): string {
    const root = resolve(this.root);
    const p = resolve(root, key);
    if (p === root || !p.startsWith(root + sep)) throw new AppError('INVALID_KEY', 'Invalid storage key', 400);
    return p;
  }

  sign(payload: SignedTokenPayload): string {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${body}.${hmac(this.env.STORAGE_SIGNING_SECRET, body)}`;
  }

  verify(token: string, op: 'get' | 'put'): SignedTokenPayload {
    const [body, sig] = token.split('.');
    if (!body || !sig || !safeEqual(sig, hmac(this.env.STORAGE_SIGNING_SECRET, body))) throw new AppError('INVALID_SIGNATURE', 'This link is invalid', 403);
    let payload: SignedTokenPayload;
    try {
      payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as SignedTokenPayload;
    } catch {
      throw new AppError('INVALID_SIGNATURE', 'This link is invalid', 403);
    }
    if (payload.op !== op) throw new AppError('INVALID_SIGNATURE', 'This link is invalid', 403);
    if (Date.now() > payload.exp) throw new AppError('LINK_EXPIRED', 'This link has expired. Request a new one.', 410);
    return payload;
  }
}

/** Magic-byte MIME detection: the declared type must match the actual bytes (FR-DOC-02). */
export function detectMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString('latin1') === 'PNG') return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}
