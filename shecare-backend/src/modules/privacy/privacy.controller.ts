import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { consentChangeSchema, deletionRequestSchema } from 'shecare-shared';
import type { z } from 'zod';
import { AllowUnverified, CurrentUser } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody } from '../../common/zod';
import { PrivacyService } from './privacy.service';

/** Privacy Control Center (§13.4). Reachable before email verification, so anyone can export or delete. */
@ApiTags('privacy')
@AllowUnverified()
@Controller('privacy')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('consents')
  consents(@CurrentUser() user: AuthUser) {
    return this.privacy.consents(user.id);
  }

  @Post('consents')
  @HttpCode(200)
  change(@CurrentUser() user: AuthUser, @ZBody(consentChangeSchema) body: z.infer<typeof consentChangeSchema>) {
    return this.privacy.changeConsents(user, body.changes);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('export')
  @HttpCode(202)
  export(@CurrentUser() user: AuthUser) {
    return this.privacy.requestExport(user);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('delete')
  @HttpCode(202)
  delete(@CurrentUser() user: AuthUser, @ZBody(deletionRequestSchema) body: z.infer<typeof deletionRequestSchema>) {
    return this.privacy.requestDeletion(user, body.password);
  }

  @Post('delete/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser) {
    return this.privacy.cancelDeletion(user);
  }

  @Get('requests')
  requests(@CurrentUser() user: AuthUser) {
    return this.privacy.requests(user.id);
  }

  @Get('requests/:id/download-url')
  download(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.privacy.exportDownloadUrl(user, id);
  }

  @Get('data-map')
  dataMap() {
    return this.privacy.dataMap();
  }

  @Get('access-events')
  accessEvents(@CurrentUser() user: AuthUser) {
    return this.privacy.accessEvents(user.id);
  }
}
