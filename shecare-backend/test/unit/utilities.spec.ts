import { HttpException } from '@nestjs/common';
import { FieldCipher } from '../../src/common/crypto';
import { AppError } from '../../src/common/errors';
import { mapError } from '../../src/common/http';
import { changedFieldNames } from '../../src/infrastructure/audit';
import { REDACT_PATHS, redactUrl } from '../../src/infrastructure/logger';
import { detectMime } from '../../src/infrastructure/storage';
import { deviceLabel } from '../../src/modules/auth/sessions.service';
import { csvCell, parseCsv, toCsv } from '../../src/modules/reports/csv';
import { loadEnv } from '../../src/config/configuration';

describe('field encryption (G-11)', () => {
  const key = Buffer.alloc(32, 1).toString('base64');
  it('round-trips and is non-deterministic', () => {
    const c = new FieldCipher(key);
    const a = c.encrypt('private note')!;
    expect(a).toMatch(/^enc:v1:/);
    expect(a).not.toBe(c.encrypt('private note'));
    expect(c.decrypt(a)).toBe('private note');
  });
  it('decrypts with the previous key during rotation', () => {
    const old = new FieldCipher(key);
    const rotated = new FieldCipher(Buffer.alloc(32, 2).toString('base64'), key);
    expect(rotated.decrypt(old.encrypt('x'))).toBe('x');
  });
  it('detects tampering', () => {
    const c = new FieldCipher(key);
    const enc = c.encrypt('secret')!.split(':');
    enc[5] = Buffer.from('tampered').toString('base64url');
    expect(() => c.decrypt(enc.join(':'))).toThrow();
  });
});

describe('error envelope mapping (§16.1)', () => {
  it('keeps domain codes and never leaks internals', () => {
    expect(mapError(new AppError('PERIOD_ENTRY_OVERLAP', 'x', 409))).toMatchObject({ status: 409, code: 'PERIOD_ENTRY_OVERLAP' });
    const internal = mapError(new Error('connection refused at db:5432 password=hunter2'));
    expect(internal).toEqual({ status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' });
    expect(mapError(new HttpException('ThrottlerException: Too Many Requests', 429)).message).not.toMatch(/Throttler/);
    expect(mapError(new Error('violates exclusion constraint "period_entries_no_overlap"')).code).toBe('PERIOD_ENTRY_OVERLAP');
  });
});

describe('logging redaction (§18.1)', () => {
  it('redacts bodies, cookies, tokens and notes', () => {
    expect(REDACT_PATHS).toEqual(expect.arrayContaining(['req.body', 'req.headers.cookie', '*.password', '*.notes', '*.token']));
    expect(redactUrl('/api/v1/files/abc.def?download=1')).toBe('/api/v1/files/[redacted]?download=1');
    expect(redactUrl('/verify?token=secret&x=1')).toBe('/verify?token=[redacted]&x=1');
    expect(redactUrl('/api/v1/timeline?q=bleeding')).toBe('/api/v1/timeline?q=[redacted]');
  });
  it('audit diffs record field names, never values', () => {
    expect(changedFieldNames({ notes: 'old', mood: 3 }, { notes: 'new', mood: 3, version: 2 })).toEqual(['notes']);
  });
});

describe('CSV', () => {
  it('escapes and neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(toCsv(['a'], [['1']])).toBe('﻿a\r\n1\r\n');
  });
  it('parses quoted fields and CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\n3,4')).toEqual([['a', 'b'], ['x, y', 'he said "hi"'], ['3', '4']]);
  });
});

describe('file signatures (FR-DOC-02)', () => {
  it('identifies real types and rejects executables', () => {
    expect(detectMime(Buffer.from('%PDF-1.7\nhello world'))).toBe('application/pdf');
    expect(detectMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('image/png');
    expect(detectMime(Buffer.from('MZ\x90\x00this is a windows exe'))).toBeNull();
  });
});

describe('misc', () => {
  it('device labels are coarse', () => {
    expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15')).toBe('Safari on macOS');
    expect(deviceLabel(null)).toBe('Unknown device');
  });
  it('production configuration refuses unsafe settings', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', DATABASE_URL: 'x', SESSION_SECRET: 'dev-only-0123456789012345678901234567', STORAGE_SIGNING_SECRET: 'dev-only-01234567890123456789012345', DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64') } as NodeJS.ProcessEnv),
    ).toThrow(/SESSION_SECRET|COOKIE_SECURE|MALWARE_SCANNER/);
  });

  describe('production adapters and placeholders', () => {
    const rnd = (n: number) => Buffer.from(Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256)).toString('base64');
    const good = {
      NODE_ENV: 'production', APP_URL: 'https://app.example.org', API_URL: 'https://api.example.org', CORS_ORIGINS: 'https://app.example.org',
      DATABASE_URL: 'postgresql://shecare_app:pw@postgres:5432/shecare', REDIS_URL: 'redis://:secretpw@redis:6379/0',
      SESSION_SECRET: rnd(48), STORAGE_SIGNING_SECRET: rnd(40), DATA_ENCRYPTION_KEY: rnd(32), COOKIE_SECURE: 'true', SWAGGER_ENABLED: 'false',
      STORAGE_DRIVER: 's3', S3_BUCKET: 'b', S3_ENDPOINT: 'https://acct.r2.cloudflarestorage.com', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's',
      MAIL_DRIVER: 'smtp', SMTP_URL: 'smtps://u:p@smtp.example.org:465', MAIL_FROM: 'SheCare <no-reply@example.org>', MALWARE_SCANNER: 'clamav',
    };
    const load = (over: Record<string, string>) => () => loadEnv({ ...good, ...over } as NodeJS.ProcessEnv);

    it('accepts a complete production configuration (an email display name in angle brackets is fine)', () => {
      expect(load({})).not.toThrow();
    });
    it('refuses s3 storage without bucket or credentials', () => {
      expect(load({ S3_BUCKET: '', S3_SECRET_ACCESS_KEY: '' })).toThrow(/S3_BUCKET[\s\S]*S3_SECRET_ACCESS_KEY/);
    });
    it('refuses smtp mail without SMTP_URL', () => {
      expect(load({ SMTP_URL: '' })).toThrow(/SMTP_URL/);
    });
    it('refuses Redis without a password', () => {
      expect(load({ REDIS_URL: 'redis://redis:6379/0' })).toThrow(/REDIS_URL/);
    });
    it('refuses template placeholders left in values', () => {
      expect(load({ APP_URL: 'https://app.<your-domain>', S3_BUCKET: '<bucket>' })).toThrow(/APP_URL[\s\S]*S3_BUCKET|S3_BUCKET[\s\S]*APP_URL/);
    });
    it('treats empty optional values (SENTRY_DSN=, COOKIE_DOMAIN=) as not set', () => {
      expect(load({ SENTRY_DSN: '', COOKIE_DOMAIN: '', DATA_ENCRYPTION_KEY_PREVIOUS: '', STRIPE_SECRET_KEY: '' })).not.toThrow();
    });
    it('refuses an all-zero encryption key', () => {
      expect(load({ DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64') })).toThrow(/DATA_ENCRYPTION_KEY/);
    });
  });
});
