import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, type SubscriptionPlan } from '@prisma/client';
import { createHash, createHmac } from 'crypto';
import { PREMIUM_FEATURES, type PlanDto, type SubscriptionDto } from 'shecare-shared';
import type { z } from 'zod';
import type { planSchema } from 'shecare-shared';
import { ENV, type Env } from '../../config/configuration';
import { safeEqual } from '../../common/crypto';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService } from '../../infrastructure/prisma.service';
import { EntitlementService } from './entitlements.service';

/** Payment provider adapter (FR-BILL-02, NFR-PORT-01). */
export interface PaymentProvider {
  readonly name: string;
  createCheckout(input: { priceId: string; userId: string; email: string; successUrl: string; cancelUrl: string }): Promise<{ url: string }>;
  cancelAtPeriodEnd(subscriptionId: string): Promise<void>;
  verifyWebhook(raw: Buffer, signature: string | undefined): { id: string; type: string; data: { object: Record<string, any> } };
}

/** Stripe over its REST API (no SDK dependency). Webhook signatures: HMAC-SHA256 over `${t}.${body}`, 5-minute tolerance. */
export class StripeProvider implements PaymentProvider {
  readonly name = 'stripe';
  constructor(
    private readonly secretKey: string,
    private readonly webhookSecret: string | undefined,
  ) {}

  private async call(path: string, params: Record<string, string>) {
    const res = await fetch(`https://api.stripe.com/v1/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json()) as Record<string, any>;
    if (!res.ok) throw Errors.unavailable('PAYMENT_PROVIDER_ERROR', 'The payment provider could not process this request. Please try again later.');
    return body;
  }

  async createCheckout(i: { priceId: string; userId: string; email: string; successUrl: string; cancelUrl: string }) {
    const s = await this.call('checkout/sessions', {
      mode: 'subscription',
      'line_items[0][price]': i.priceId,
      'line_items[0][quantity]': '1',
      client_reference_id: i.userId,
      customer_email: i.email,
      success_url: i.successUrl,
      cancel_url: i.cancelUrl,
      'subscription_data[metadata][userId]': i.userId,
      allow_promotion_codes: 'false',
    });
    return { url: s.url as string };
  }

  async cancelAtPeriodEnd(subscriptionId: string) {
    await this.call(`subscriptions/${encodeURIComponent(subscriptionId)}`, { cancel_at_period_end: 'true' });
  }

  verifyWebhook(raw: Buffer, signature: string | undefined) {
    if (!this.webhookSecret || !signature) throw Errors.badRequest('INVALID_SIGNATURE', 'Invalid webhook signature');
    const parts = Object.fromEntries(signature.split(',').map((kv) => kv.split('=') as [string, string]));
    const t = Number(parts.t);
    if (!t || Math.abs(Date.now() / 1000 - t) > 300) throw Errors.badRequest('INVALID_SIGNATURE', 'Webhook timestamp outside tolerance');
    const expected = createHmac('sha256', this.webhookSecret).update(`${t}.${raw.toString('utf8')}`).digest('hex');
    const provided = signature.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
    if (!provided.some((v) => safeEqual(v, expected))) throw Errors.badRequest('INVALID_SIGNATURE', 'Invalid webhook signature');
    return JSON.parse(raw.toString('utf8'));
  }
}

/**
 * Subscriptions (Phase 5, FR-BILL-*). Idempotent webhooks (unique provider + event ID), an entitlement ledger and
 * no data ever hidden or deleted on cancellation or expiry (FR-BILL-05).
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  readonly provider: PaymentProvider | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementService,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.provider = env.STRIPE_SECRET_KEY ? new StripeProvider(env.STRIPE_SECRET_KEY, env.STRIPE_WEBHOOK_SECRET) : null;
  }

  private plan(p: SubscriptionPlan): PlanDto {
    return { code: p.code, name: p.name, description: p.description, priceCents: p.priceCents, currency: p.currency, interval: p.interval as 'week' | 'month' | 'year', features: p.features, purchasable: Boolean(this.provider && p.providerPriceId && p.active) };
  }

  async plans() {
    const rows = await this.prisma.subscriptionPlan.findMany({ where: { active: true }, orderBy: { priceCents: 'asc' } });
    return rows.map((p) => this.plan(p));
  }

  async subscription(user: AuthUser): Promise<SubscriptionDto> {
    const s = await this.prisma.subscription.findFirst({ where: { userId: user.id }, include: { plan: true }, orderBy: { createdAt: 'desc' } });
    const ent = await this.entitlements.active(user.id);
    if (!s) return { status: 'none', plan: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, entitlements: ent };
    return { status: s.status as SubscriptionDto['status'], plan: this.plan(s.plan), currentPeriodEnd: s.currentPeriodEnd?.toISOString() ?? null, cancelAtPeriodEnd: s.cancelAtPeriodEnd, entitlements: ent };
  }

  async checkout(user: AuthUser, planCode: string) {
    if (!this.provider) throw Errors.unavailable('PAYMENTS_NOT_CONFIGURED', 'Premium is not available yet. Everything you need to keep and export your records is free.');
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { code: planCode, active: true } });
    if (!plan?.providerPriceId) throw Errors.notFound('Plan');
    const active = await this.prisma.subscription.findFirst({ where: { userId: user.id, status: { in: ['active', 'trialing'] } } });
    // Paid users are never asked to pay again (§5.3).
    if (active) throw Errors.conflict('ALREADY_SUBSCRIBED', 'You already have an active subscription.');
    const app = this.env.APP_URL.replace(/\/+$/, '');
    const session = await this.provider.createCheckout({ priceId: plan.providerPriceId, userId: user.id, email: user.email, successUrl: `${app}/settings/subscription?checkout=success`, cancelUrl: `${app}/settings/subscription?checkout=cancelled` });
    await this.audit.record({ action: 'billing.checkout_started', subjectUserId: user.id, resourceType: 'plan', resourceId: plan.id });
    return session;
  }

  async cancel(user: AuthUser) {
    const s = await this.prisma.subscription.findFirst({ where: { userId: user.id, status: { in: ['active', 'trialing', 'past_due'] } } });
    if (!s) throw Errors.notFound('Subscription');
    if (this.provider && s.providerSubscriptionId) await this.provider.cancelAtPeriodEnd(s.providerSubscriptionId);
    await this.prisma.subscription.update({ where: { id: s.id }, data: { cancelAtPeriodEnd: true } });
    await this.audit.record({ action: 'billing.cancel_requested', subjectUserId: user.id, resourceType: 'subscription', resourceId: s.id });
    return this.subscription(user);
  }

  /** Webhook entry point. Duplicate deliveries are acknowledged without reprocessing (FR-BILL-03). */
  async handleWebhook(provider: string, raw: Buffer, signature: string | undefined) {
    if (provider !== 'stripe' || !this.provider) throw Errors.notFound();
    const event = this.provider.verifyWebhook(raw, signature);
    try {
      await this.prisma.webhookEvent.create({ data: { provider, eventId: event.id, type: event.type, payloadHash: createHash('sha256').update(raw).digest('hex') } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existing = await this.prisma.webhookEvent.findUnique({ where: { provider_eventId: { provider, eventId: event.id } } });
        if (existing?.status === 'processed') return { received: true, duplicate: true };
      } else throw e;
    }
    try {
      await this.apply(event);
      await this.prisma.webhookEvent.update({ where: { provider_eventId: { provider, eventId: event.id } }, data: { status: 'processed', processedAt: new Date(), error: null } });
    } catch (e) {
      await this.prisma.webhookEvent.update({ where: { provider_eventId: { provider, eventId: event.id } }, data: { status: 'failed', error: (e as Error).message.slice(0, 300) } });
      throw e;
    }
    return { received: true };
  }

  async apply(event: { type: string; data: { object: Record<string, any> } }) {
    const o = event.data.object;
    if (event.type === 'checkout.session.completed' && o.mode === 'subscription') {
      const userId = o.client_reference_id as string;
      if (!userId || !(await this.prisma.user.findUnique({ where: { id: userId } }))) return;
      const plan = await this.prisma.subscriptionPlan.findFirst({ where: { active: true, providerPriceId: { not: null } }, orderBy: { priceCents: 'asc' } });
      if (!plan) return;
      await this.upsertSubscription(userId, plan.id, o.subscription as string, o.customer as string, 'active', null, false);
      return;
    }
    if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      const existing = await this.prisma.subscription.findUnique({ where: { providerSubscriptionId: o.id } });
      const userId = existing?.userId ?? (o.metadata?.userId as string | undefined);
      if (!userId) return;
      const priceId = o.items?.data?.[0]?.price?.id as string | undefined;
      const plan = (priceId && (await this.prisma.subscriptionPlan.findFirst({ where: { providerPriceId: priceId } }))) || (existing ? await this.prisma.subscriptionPlan.findUnique({ where: { id: existing.planId } }) : null);
      if (!plan) return;
      const status = event.type === 'customer.subscription.deleted' ? 'expired' : mapStatus(o.status);
      await this.upsertSubscription(userId, plan.id, o.id, o.customer, status, o.current_period_end ? new Date(o.current_period_end * 1000) : null, Boolean(o.cancel_at_period_end));
      return;
    }
    if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
      const sub = o.subscription ? await this.prisma.subscription.findUnique({ where: { providerSubscriptionId: o.subscription } }) : null;
      if (!sub) return;
      await this.prisma.paymentTransaction.upsert({
        where: { provider_providerRef: { provider: 'stripe', providerRef: o.id } },
        create: { userId: sub.userId, provider: 'stripe', providerRef: o.id, amountCents: o.amount_paid ?? o.amount_due ?? 0, currency: String(o.currency ?? 'usd').toUpperCase(), status: event.type === 'invoice.paid' ? 'paid' : 'failed', occurredAt: new Date((o.created ?? Date.now() / 1000) * 1000) },
        update: { status: event.type === 'invoice.paid' ? 'paid' : 'failed' },
      });
    }
  }

  /** Sets subscription state and reconciles the entitlement ledger (grant on active/trialing, revoke otherwise). */
  async upsertSubscription(userId: string, planId: string, providerSubscriptionId: string, customerId: string | null, status: string, periodEnd: Date | null, cancelAtPeriodEnd: boolean) {
    await this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.upsert({
        where: { providerSubscriptionId },
        create: { userId, planId, provider: 'stripe', providerSubscriptionId, providerCustomerId: customerId, status, currentPeriodEnd: periodEnd, cancelAtPeriodEnd },
        update: { planId, status, currentPeriodEnd: periodEnd ?? undefined, cancelAtPeriodEnd },
      });
      const plan = await tx.subscriptionPlan.findUniqueOrThrow({ where: { id: planId } });
      const features = plan.features.filter((f) => (PREMIUM_FEATURES as readonly string[]).includes(f));
      const active = status === 'active' || status === 'trialing';
      const current = await tx.entitlement.findMany({ where: { userId, subscriptionId: sub.id, revokedAt: null } });
      if (active) {
        for (const f of features) if (!current.some((c) => c.feature === f)) await tx.entitlement.create({ data: { userId, feature: f, subscriptionId: sub.id, reason: `subscription_${status}` } });
      } else if (current.length) {
        await tx.entitlement.updateMany({ where: { id: { in: current.map((c) => c.id) } }, data: { revokedAt: new Date() } });
      }
      await this.audit.record({ action: 'billing.subscription_synced', actorType: 'system', actorId: null, subjectUserId: userId, resourceType: 'subscription', resourceId: sub.id, meta: { status } }, tx);
    });
  }

  /* admin */

  async adminPlans() {
    return this.prisma.subscriptionPlan.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async savePlan(input: z.infer<typeof planSchema>) {
    const bad = input.features.filter((f) => !(PREMIUM_FEATURES as readonly string[]).includes(f));
    if (bad.length) throw Errors.invalid('UNKNOWN_FEATURE', `Unknown premium features: ${bad.join(', ')}`);
    const p = await this.prisma.subscriptionPlan.upsert({ where: { code: input.code }, create: { ...input, description: input.description ?? null, providerPriceId: input.providerPriceId ?? null }, update: { ...input, description: input.description ?? null, providerPriceId: input.providerPriceId ?? null } });
    await this.audit.record({ action: 'billing.plan_saved', resourceType: 'plan', resourceId: p.id });
    return p;
  }

  async adminSubscriptions() {
    const rows = await this.prisma.subscription.findMany({ include: { plan: { select: { code: true } } }, orderBy: { updatedAt: 'desc' }, take: 200 });
    return rows.map((s) => ({ id: s.id, userId: s.userId, plan: s.plan.code, status: s.status, currentPeriodEnd: s.currentPeriodEnd, cancelAtPeriodEnd: s.cancelAtPeriodEnd, updatedAt: s.updatedAt }));
  }
}

function mapStatus(s: string) {
  return ({ active: 'active', trialing: 'trialing', past_due: 'past_due', unpaid: 'past_due', canceled: 'cancelled', incomplete_expired: 'expired', incomplete: 'past_due' } as Record<string, string>)[s] ?? 'past_due';
}
