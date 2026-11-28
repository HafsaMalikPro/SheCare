import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { assignRequestId } from './common/http';
import { ENV, type Env } from './config/configuration';

/** Shared HTTP hardening for main.ts and the integration-test harness (§14.3, §18.1). */
/**
 * Keep idle connections open longer than any proxy in front of the API (Next.js rewrite, Caddy, Cloudflare ≈ 60 s).
 * Node's default of 5 s lets a proxy reuse a socket the API is just closing → the request fails with ECONNRESET
 * (observed in QA: "Failed to proxy … read ECONNRESET"). headersTimeout must exceed keepAliveTimeout.
 */
export const KEEP_ALIVE_TIMEOUT_MS = 65_000;
export const HEADERS_TIMEOUT_MS = 66_000;

export function setupApp(app: INestApplication) {
  const env = app.get<Env>(ENV);
  const server = app.getHttpServer() as { keepAliveTimeout: number; headersTimeout: number };
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  const http = app.getHttpAdapter().getInstance() as express.Express;
  http.set('trust proxy', env.TRUST_PROXY > 0 ? env.TRUST_PROXY : false);
  http.disable('x-powered-by');
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );
  app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    assignRequestId(req, res);
    next();
  });
  app.use(cookieParser());
  // Signed local uploads need the raw bytes (development storage driver only).
  app.use('/api/v1/files', express.raw({ type: () => true, limit: 16 * 1024 * 1024 }));
  // Webhooks verify signatures over the exact raw body.
  app.use('/api/v1/webhooks', express.raw({ type: () => true, limit: '1mb' }));
  app.use(express.json({ limit: '2.5mb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'Idempotency-Key', 'X-Request-Id', 'X-Client-Type'],
    exposedHeaders: ['X-Request-Id', 'Idempotent-Replay'],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });
  app.setGlobalPrefix('api/v1', { exclude: ['health/live', 'health/ready'] });
  app.enableShutdownHooks();
  if (env.SWAGGER_ENABLED) {
    SwaggerModule.setup('api/docs', app, buildOpenApi(app), { jsonDocumentUrl: 'api/docs-json', swaggerOptions: { tagsSorter: 'alpha' } });
  }
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const doc = new DocumentBuilder()
    .setTitle('SheCare API')
    .setDescription(
      'SheCare REST API (/api/v1). Success: `{ data, meta }`; cursor lists: `{ data, meta: { nextCursor, hasMore } }`; errors: `{ error: { code, message, details, requestId } }`. Cookie sessions require the `X-CSRF-Token` header on state-changing requests. Health data endpoints require a verified email.',
    )
    .setVersion('1.0.0')
    .addCookieAuth('sc_session', { type: 'apiKey', in: 'cookie', name: 'sc_session' }, 'session')
    .addBearerAuth({ type: 'http', scheme: 'bearer', description: 'Same opaque session token, for future native clients' }, 'bearer')
    .addSecurityRequirements('session')
    .build();
  return SwaggerModule.createDocument(app, doc);
}
