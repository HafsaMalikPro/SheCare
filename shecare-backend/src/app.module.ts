import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard } from './common/throttler.guard';
import { LoggerModule } from 'nestjs-pino';
import { CsrfMiddleware, EnvelopeInterceptor, ErrorEnvelopeFilter, RequestContextMiddleware } from './common/http';
import { IdempotencyInterceptor } from './common/idempotency';
import { OwnerScopeInterceptor } from './common/owner-scope.interceptor';
import { ENV, type Env } from './config/configuration';
import { InfrastructureModule } from './infrastructure/infrastructure.module';
import { loggerOptions } from './infrastructure/logger';
import { RedisService, ResilientThrottlerStorage } from './infrastructure/redis';
import { FeatureModules } from './modules';
import { SessionGuard } from './modules/auth/session.guard';

@Module({
  imports: [
    LoggerModule.forRoot(loggerOptions()),
    InfrastructureModule,
    ThrottlerModule.forRootAsync({
      inject: [RedisService, ENV],
      useFactory: (redis: RedisService, env: Env) => ({
        // Global per-IP ceiling; auth endpoints declare stricter limits (FR-AUTH-08).
        throttlers: [{ name: 'default', ttl: 60_000, limit: env.RATE_LIMIT_PER_MINUTE }],
        storage: new ResilientThrottlerStorage(redis),
      }),
    }),
    ...FeatureModules,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: OwnerScopeInterceptor },
    { provide: APP_FILTER, useClass: ErrorEnvelopeFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware, CsrfMiddleware).forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
