import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { InfrastructureModule } from './infrastructure/infrastructure.module';
import { loggerOptions } from './infrastructure/logger';
import { DomainServicesModule } from './modules';
import { Processors } from './workers/processors';

/** Separate worker process (§12.2): same domain services, no HTTP server. */
@Module({
  imports: [LoggerModule.forRoot(loggerOptions()), InfrastructureModule, DomainServicesModule],
  providers: [Processors],
})
export class WorkerModule {}
