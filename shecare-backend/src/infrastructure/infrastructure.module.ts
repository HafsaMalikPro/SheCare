import { Global, Module } from '@nestjs/common';
import { FieldCipher } from '../common/crypto';
import { ENV, loadEnv, type Env } from '../config/configuration';
import { AuditService } from './audit';
import { FeatureFlagService } from './feature-flags';
import { MailService } from './mail';
import { MalwareScanner } from './malware-scanner';
import { PrismaService } from './prisma.service';
import { QueueService } from './queue';
import { RedisService } from './redis';
import { StorageService } from './storage';

@Global()
@Module({
  providers: [
    { provide: ENV, useFactory: () => loadEnv() },
    { provide: FieldCipher, inject: [ENV], useFactory: (env: Env) => new FieldCipher(env.DATA_ENCRYPTION_KEY, env.DATA_ENCRYPTION_KEY_PREVIOUS) },
    PrismaService,
    RedisService,
    QueueService,
    StorageService,
    MailService,
    AuditService,
    MalwareScanner,
    FeatureFlagService,
  ],
  exports: [ENV, FieldCipher, PrismaService, RedisService, QueueService, StorageService, MailService, AuditService, MalwareScanner, FeatureFlagService],
})
export class InfrastructureModule {}
