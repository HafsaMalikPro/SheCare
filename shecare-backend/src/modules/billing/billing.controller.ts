import { Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { checkoutSchema, planSchema } from 'shecare-shared';
import type { z } from 'zod';
import { CurrentUser, Public, PublicCacheable, RequirePermission } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { ZBody } from '../../common/zod';
import { BillingService } from './billing.service';

@ApiTags('subscriptions')
@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @PublicCacheable(300)
  @Get('plans')
  plans() {
    return this.billing.plans();
  }

  @Get('subscription')
  subscription(@CurrentUser() user: AuthUser) {
    return this.billing.subscription(user);
  }

  @Post('checkout')
  checkout(@CurrentUser() user: AuthUser, @ZBody(checkoutSchema) body: z.infer<typeof checkoutSchema>) {
    return this.billing.checkout(user, body.planCode);
  }

  @Post('subscription/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser) {
    return this.billing.cancel(user);
  }

  /** Signature-verified, idempotent provider webhooks (CSRF-exempt; raw body). */
  @ApiExcludeEndpoint()
  @Public()
  @Post('webhooks/:provider')
  @HttpCode(200)
  webhook(@Param('provider') provider: string, @Req() req: Request) {
    return this.billing.handleWebhook(provider, req.body as Buffer, req.headers['stripe-signature'] as string | undefined);
  }

  @RequirePermission('subscriptions.manage')
  @Get('admin/plans')
  adminPlans() {
    return this.billing.adminPlans();
  }

  @RequirePermission('subscriptions.manage')
  @Post('admin/plans')
  savePlan(@ZBody(planSchema) body: z.infer<typeof planSchema>) {
    return this.billing.savePlan(body);
  }

  @RequirePermission('subscriptions.manage')
  @Get('admin/subscriptions')
  adminSubscriptions() {
    return this.billing.adminSubscriptions();
  }
}
