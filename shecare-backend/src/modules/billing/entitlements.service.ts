import { Injectable } from '@nestjs/common';
import { PREMIUM_FEATURES, type PremiumFeature } from 'shecare-shared';
import { Errors } from '../../common/errors';
import { FeatureFlagService } from '../../infrastructure/feature-flags';
import { PrismaService } from '../../infrastructure/prisma.service';

/**
 * The single central entitlement check (§20.2). It is only ever consulted for premium-candidate conveniences.
 * Owned history, corrections, core logging, export, deletion and safety content never call it (NN-3, FR-BILL-04).
 * While `premium_gating` is off (pricing not approved, G-13), every feature is available to everyone.
 */
@Injectable()
export class EntitlementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FeatureFlagService,
  ) {}

  async active(userId: string): Promise<PremiumFeature[]> {
    const rows = await this.prisma.entitlement.findMany({ where: { userId, revokedAt: null }, select: { feature: true } });
    return [...new Set(rows.map((r) => r.feature))].filter((f): f is PremiumFeature => (PREMIUM_FEATURES as readonly string[]).includes(f));
  }

  async allows(userId: string, feature: PremiumFeature): Promise<boolean> {
    if (!(await this.flags.isEnabled('premium_gating'))) return true;
    return (await this.active(userId)).includes(feature);
  }

  async require(userId: string, feature: PremiumFeature) {
    if (!(await this.allows(userId, feature))) {
      throw Errors.forbidden('PREMIUM_REQUIRED', 'This optional feature is part of SheCare Premium. Your records, basic reports and exports stay free.');
    }
  }
}
