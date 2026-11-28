import { Injectable } from '@nestjs/common';
import { FEATURE_FLAGS, type FeatureFlagKey } from 'shecare-shared';
import { Errors } from '../common/errors';
import { PrismaService } from './prisma.service';

/** Feature flags gate modules by readiness (FR-ADM-05). Defaults come from shecare-shared; rows override them. */
@Injectable()
export class FeatureFlagService {
  private cache: { at: number; values: Record<string, boolean> } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async all(): Promise<Record<FeatureFlagKey, boolean>> {
    if (this.cache && Date.now() - this.cache.at < 5000) return this.cache.values as Record<FeatureFlagKey, boolean>;
    const rows = await this.prisma.featureFlag.findMany();
    const values = Object.fromEntries(Object.entries(FEATURE_FLAGS).map(([k, v]) => [k, v.default])) as Record<string, boolean>;
    for (const r of rows) if (r.key in FEATURE_FLAGS) values[r.key] = r.enabled;
    this.cache = { at: Date.now(), values };
    return values as Record<FeatureFlagKey, boolean>;
  }

  async isEnabled(key: FeatureFlagKey): Promise<boolean> {
    return (await this.all())[key];
  }

  async require(key: FeatureFlagKey, message = 'This feature is not available yet') {
    if (!(await this.isEnabled(key))) throw Errors.forbidden('FEATURE_DISABLED', message);
  }

  invalidate() {
    this.cache = null;
  }
}
