import 'reflect-metadata';
import { loadLocalEnvFile } from './config/load-env-file';

loadLocalEnvFile();
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { ENV, type Env } from './config/configuration';
import { initErrorReporting } from './infrastructure/error-reporting';
import { setupApp } from './setup-app';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true, bodyParser: false });
  app.useLogger(app.get(Logger));
  setupApp(app);
  const env = app.get<Env>(ENV);
  initErrorReporting(env, 'api');
  await app.listen(env.PORT);
  app.get(Logger).log(`SheCare API listening on :${env.PORT}${env.SWAGGER_ENABLED ? ' (docs at /api/docs)' : ''}`);
}
void bootstrap();
