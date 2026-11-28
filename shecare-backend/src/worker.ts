import 'reflect-metadata';
import { loadLocalEnvFile } from './config/load-env-file';

loadLocalEnvFile();
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { ENV, type Env } from './config/configuration';
import { initErrorReporting } from './infrastructure/error-reporting';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  initErrorReporting(app.get<Env>(ENV), 'worker');
  app.enableShutdownHooks();
  app.get(Logger).log('SheCare worker started');
}
void bootstrap();
