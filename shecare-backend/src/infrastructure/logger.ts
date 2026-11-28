import type { Params } from 'nestjs-pino';

/** Strip one-time tokens and signed file tokens from logged URLs. */
export function redactUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  return url
    .replace(/(\/files\/)[^/?#]+/, '$1[redacted]')
    .replace(/([?&](?:token|code|signature|sig|key|secret|password|q)=)[^&#]*/gi, '$1[redacted]');
}

/** Paths whose values are never logged: credentials, cookies, bodies (health data) and tokens (§18.1). */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  'req.body',
  'body',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.token',
  '*.notes',
  '*.content',
];

/** Pino structured logs with request IDs (NFR-OBS-01). */
export function loggerOptions(): Params {
  const pretty = process.env.NODE_ENV === 'development' && process.env.LOG_PRETTY !== 'false';
  return {
    pinoHttp: {
      level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
      genReqId: (req) => (req as { id?: string }).id ?? '',
      redact: { paths: REDACT_PATHS, censor: '[redacted]' },
      customProps: (req) => ({ requestId: (req as { id?: string }).id }),
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, url: redactUrl(req.url) }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req) => Boolean(req.url?.startsWith('/health')) },
      transport: pretty ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss' } } : undefined,
    },
  };
}
