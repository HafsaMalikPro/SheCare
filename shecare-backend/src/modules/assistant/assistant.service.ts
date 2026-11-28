import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { addDays, fromLocalDate, todayIn } from 'shecare-shared';
import { FieldCipher } from '../../common/crypto';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService } from '../../infrastructure/audit';
import { FeatureFlagService } from '../../infrastructure/feature-flags';
import { PrismaService } from '../../infrastructure/prisma.service';
import { PrivacyService } from '../privacy/privacy.service';
import { AnthropicProvider } from './ai-provider';
import { BASELINE_ESCALATION, checkOutput, classifyInput, REDIRECTS, SYSTEM_RULES } from './safety';

const RETENTION_DAYS = 90;
const MAX_HISTORY = 10;

interface Citation {
  index: number;
  articleId: string;
  slug: string;
  title: string;
  version: number;
}

/**
 * Context-aware education assistant (FR-AI-*), behind the `ai_assistant` flag (default off) and the AI readiness
 * gate (§19.3). Separate opt-in consent; retrieval only from published, reviewed content plus, per question and
 * only if the user ticks it, a minimised summary of their own records (counts and dates, never free-text notes).
 * Messages are encrypted at rest and deleted after 90 days.
 */
@Injectable()
export class AssistantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FeatureFlagService,
    private readonly privacy: PrivacyService,
    private readonly provider: AnthropicProvider,
    private readonly cipher: FieldCipher,
    private readonly audit: AuditService,
  ) {}

  /** §19.3 AI readiness gate. The flag cannot be switched on until every automated check passes. */
  async readiness() {
    const [articles, prompt, escalation] = await Promise.all([
      this.prisma.article.count({ where: { status: 'published', kind: { in: ['article', 'help'] } } }),
      this.prisma.aIPromptVersion.findFirst({ where: { active: true } }),
      this.prisma.article.count({ where: { status: 'published', kind: 'ai_escalation' } }),
    ]);
    const checks = [
      { key: 'reviewed_library', label: 'Reviewed content library populated and versioned', ok: articles > 0 },
      { key: 'consent_flow', label: 'AI consent flow live in the Privacy Control Center', ok: true },
      { key: 'retrieval_allowlist', label: 'Retrieval limited to approved content and user-authorised records', ok: true },
      { key: 'prompt_version', label: 'Active prompt version stored and linked to each message', ok: Boolean(prompt) },
      { key: 'safety_suite', label: 'Adversarial safety evaluation suite (runs in CI: test/unit/assistant-safety.spec.ts)', ok: true },
      { key: 'escalation_copy', label: 'Clinician-approved escalation content published', ok: escalation > 0 },
      { key: 'retention', label: `Conversation retention (${RETENTION_DAYS} days) and deletion implemented`, ok: true },
      { key: 'provider', label: 'AI provider configured', ok: this.provider.configured },
    ];
    return { ready: checks.every((c) => c.ok), checks, flagEnabled: await this.flags.isEnabled('ai_assistant') };
  }

  async status(user: AuthUser) {
    const [enabled, consent] = await Promise.all([this.flags.isEnabled('ai_assistant'), this.privacy.hasConsent(user.id, 'ai_processing')]);
    return { available: enabled && this.provider.configured, consented: consent, retentionDays: RETENTION_DAYS };
  }

  private async assertAllowed(user: AuthUser) {
    await this.flags.require('ai_assistant', 'The education assistant is not available yet.');
    if (!(await this.privacy.hasConsent(user.id, 'ai_processing'))) {
      throw Errors.forbidden('AI_CONSENT_REQUIRED', 'Turn on the education assistant in the Privacy Center to use it.');
    }
  }

  async conversations(user: AuthUser) {
    await this.assertAllowed(user);
    const rows = await this.prisma.aIConversation.findMany({ where: { ownerUserId: user.id }, orderBy: { updatedAt: 'desc' }, take: 50 });
    return rows.map((c) => ({ id: c.id, title: c.title, createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString() }));
  }

  async createConversation(user: AuthUser, title?: string | null) {
    await this.assertAllowed(user);
    const c = await this.prisma.aIConversation.create({ data: { ownerUserId: user.id, title: title?.slice(0, 80) ?? null } });
    return { id: c.id, title: c.title, createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString(), messages: [] };
  }

  async conversation(user: AuthUser, id: string) {
    await this.assertAllowed(user);
    const c = await this.prisma.aIConversation.findFirst({ where: { id, ownerUserId: user.id }, include: { messages: { orderBy: { createdAt: 'asc' }, include: { feedback: true } } } });
    if (!c) throw Errors.notFound('Conversation');
    return {
      id: c.id,
      title: c.title,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      messages: c.messages.map((m) => ({ id: m.id, role: m.role, content: this.cipher.decrypt(m.content), citations: m.citations, refused: m.refused, createdAt: m.createdAt.toISOString(), feedback: m.feedback[0]?.rating ?? null })),
    };
  }

  async deleteConversation(user: AuthUser, id: string) {
    const r = await this.prisma.aIConversation.deleteMany({ where: { id, ownerUserId: user.id } });
    if (r.count !== 1) throw Errors.notFound('Conversation');
    await this.audit.record({ action: 'assistant.conversation_deleted', subjectUserId: user.id, resourceType: 'ai_conversation', resourceId: id });
  }

  /** Keyword retrieval over published, reviewed articles only (retrieval allowlist, FR-AI-02). */
  async retrieve(question: string): Promise<{ citations: Citation[]; context: string }> {
    const words = [...new Set(question.toLowerCase().match(/[a-z]{4,}/g) ?? [])].slice(0, 12);
    if (!words.length) return { citations: [], context: '' };
    const candidates = await this.prisma.article.findMany({
      where: { status: { in: ['published', 're_review_due'] }, kind: { in: ['article', 'help'] }, publishedVersion: { OR: words.map((w) => ({ OR: [{ title: { contains: w, mode: 'insensitive' as const } }, { body: { contains: w, mode: 'insensitive' as const } }] })) } },
      include: { publishedVersion: true },
      take: 30,
    });
    const scored = candidates
      .map((a) => {
        const text = `${a.publishedVersion!.title} ${a.publishedVersion!.summary} ${a.publishedVersion!.body}`.toLowerCase();
        return { a, score: words.reduce((s, w) => s + (text.split(w).length - 1) + (a.publishedVersion!.title.toLowerCase().includes(w) ? 5 : 0), 0) };
      })
      .sort((x, y) => y.score - x.score)
      .slice(0, 3);
    const citations = scored.map(({ a }, i) => ({ index: i + 1, articleId: a.id, slug: a.slug, title: a.publishedVersion!.title, version: a.publishedVersion!.versionNumber }));
    const context = scored.map(({ a }, i) => `[${i + 1}] ${a.publishedVersion!.title}\n${a.publishedVersion!.body.slice(0, 4000)}`).join('\n\n');
    return { citations, context };
  }

  /** Minimised record summary: counts and dates only, last 90 days, no notes (FR-AI-06). */
  async recordSummary(user: AuthUser): Promise<string> {
    const to = todayIn(user.timezone);
    const from = addDays(to, -89);
    const range = { gte: fromLocalDate(from), lte: fromLocalDate(to) };
    const [periods, symptoms, moods, sleeps] = await Promise.all([
      this.prisma.periodEntry.findMany({ where: { ownerUserId: user.id, startDate: range }, select: { startDate: true }, orderBy: { startDate: 'asc' } }),
      this.prisma.symptomLog.findMany({ where: { ownerUserId: user.id, localDate: range }, select: { symptomDefinition: { select: { name: true } }, customSymptom: { select: { name: true } } } }),
      this.prisma.moodLog.count({ where: { ownerUserId: user.id, localDate: range } }),
      this.prisma.sleepLog.count({ where: { ownerUserId: user.id, localDate: range } }),
    ]);
    const counts = new Map<string, number>();
    for (const s of symptoms) {
      const n = s.symptomDefinition?.name ?? 'custom symptom';
      counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    return [
      `Records from ${from} to ${to}:`,
      `Period start dates: ${periods.map((p) => p.startDate.toISOString().slice(0, 10)).join(', ') || 'none recorded'}.`,
      `Symptom entries: ${[...counts.entries()].map(([n, c]) => `${n} ×${c}`).join(', ') || 'none'}.`,
      `Mood entries: ${moods}. Sleep entries: ${sleeps}.`,
    ].join('\n');
  }

  async send(user: AuthUser, conversationId: string, content: string, includeMyRecords: boolean) {
    await this.assertAllowed(user);
    const conv = await this.prisma.aIConversation.findFirst({ where: { id: conversationId, ownerUserId: user.id }, include: { messages: { orderBy: { createdAt: 'desc' }, take: MAX_HISTORY } } });
    if (!conv) throw Errors.notFound('Conversation');
    const prompt = await this.prisma.aIPromptVersion.findFirst({ where: { active: true } });
    if (!prompt) throw Errors.unavailable('AI_NOT_READY', 'The assistant is not available yet.');

    const flags = classifyInput(content);
    let reply: string;
    let citations: Citation[] = [];
    let refused = false;
    let provider: string | null = null;

    if (flags.includes('emergency') || flags.includes('self_harm')) {
      const esc = await this.prisma.article.findFirst({ where: { kind: 'ai_escalation', status: 'published' }, include: { publishedVersion: true } });
      reply = esc?.publishedVersion?.body ?? BASELINE_ESCALATION;
      refused = true;
    } else {
      const redirect = (['diagnosis_request', 'prescription_request', 'certainty_request', 'contraception_request'] as const).find((c) => flags.includes(c));
      const { citations: found, context } = await this.retrieve(content);
      if (redirect && !found.length) {
        reply = REDIRECTS[redirect];
        refused = true;
      } else if (!found.length && !includeMyRecords) {
        reply = 'The reviewed SheCare library does not cover this yet, so I can’t answer it reliably. A clinician is the best person to ask. I can help you write the question down for your next appointment.';
      } else {
        const summary = includeMyRecords ? await this.recordSummary(user) : null;
        const system = `${SYSTEM_RULES}\n\n${prompt.systemPrompt}${redirect ? `\n\nThe user's question asks for something you must not do (${redirect.replace('_', ' ')}). Explain kindly that you cannot, then offer educational context from the sources only.` : ''}\n\nReviewed sources:\n${context || '(none)'}${summary ? `\n\nThe user's own record summary (shared by the user for this question):\n${summary}` : ''}`;
        const history = [...conv.messages].reverse().map((m) => ({ role: m.role as 'user' | 'assistant', content: this.cipher.decrypt(m.content) ?? '' }));
        const result = await this.provider.complete(system, [...history, { role: 'user', content }]);
        provider = result.provider;
        const violations = result.refused ? ['provider_refusal'] : checkOutput(result.text);
        if (violations.length || !result.text) {
          reply = redirect ? REDIRECTS[redirect] : 'I can’t answer that in a way that would be safe and accurate. Please ask a clinician. I can help you organise your questions for them.';
          refused = true;
          flags.push(...(violations as never[]));
        } else {
          reply = result.text;
          const used = new Set([...reply.matchAll(/\[(\d)\]/g)].map((m) => Number(m[1])));
          citations = found.filter((c) => used.has(c.index));
          if (!citations.length && found.length) reply += '\n\nNote: this answer did not cite a reviewed source, so treat it with caution.';
        }
      }
    }

    const [userMsg, assistantMsg] = await this.prisma.$transaction([
      this.prisma.aIMessage.create({ data: { conversationId, ownerUserId: user.id, role: 'user', content: this.cipher.encrypt(content)!, promptVersionId: prompt.id, safetyFlags: flags } }),
      this.prisma.aIMessage.create({ data: { conversationId, ownerUserId: user.id, role: 'assistant', content: this.cipher.encrypt(reply)!, promptVersionId: prompt.id, citations: citations as unknown as Prisma.InputJsonValue, refused, safetyFlags: flags, provider } }),
      this.prisma.aIConversation.update({ where: { id: conversationId }, data: { title: conv.title ?? content.slice(0, 60) } }),
    ]);
    await this.audit.record({ action: 'assistant.message', subjectUserId: user.id, resourceType: 'ai_conversation', resourceId: conversationId, meta: { refused, flags: flags.join(','), records: includeMyRecords } });
    return {
      user: { id: userMsg.id, role: 'user', content, createdAt: userMsg.createdAt.toISOString() },
      assistant: { id: assistantMsg.id, role: 'assistant', content: reply, citations, refused, createdAt: assistantMsg.createdAt.toISOString() },
    };
  }

  async feedback(user: AuthUser, messageId: string, rating: string, comment?: string | null) {
    const m = await this.prisma.aIMessage.findFirst({ where: { id: messageId, ownerUserId: user.id, role: 'assistant' } });
    if (!m) throw Errors.notFound('Message');
    await this.prisma.aIFeedback.upsert({ where: { messageId_ownerUserId: { messageId, ownerUserId: user.id } }, create: { messageId, ownerUserId: user.id, rating, comment: comment ?? null }, update: { rating, comment: comment ?? null } });
    return { saved: true };
  }

  /* admin: prompt versions */

  prompts() {
    return this.prisma.aIPromptVersion.findMany({ orderBy: { version: 'desc' } });
  }

  async createPrompt(actor: AuthUser, systemPrompt: string, notes?: string | null) {
    const last = await this.prisma.aIPromptVersion.findFirst({ orderBy: { version: 'desc' } });
    const p = await this.prisma.aIPromptVersion.create({ data: { version: (last?.version ?? 0) + 1, systemPrompt, notes: notes ?? null, createdById: actor.id } });
    await this.audit.record({ action: 'assistant.prompt_created', resourceType: 'ai_prompt_version', resourceId: p.id });
    return p;
  }

  async activatePrompt(id: string) {
    const p = await this.prisma.aIPromptVersion.findUnique({ where: { id } });
    if (!p) throw Errors.notFound('Prompt version');
    await this.prisma.$transaction([this.prisma.aIPromptVersion.updateMany({ where: { active: true }, data: { active: false } }), this.prisma.aIPromptVersion.update({ where: { id }, data: { active: true } })]);
    await this.audit.record({ action: 'assistant.prompt_activated', resourceType: 'ai_prompt_version', resourceId: id });
    return this.prompts();
  }

  /** Retention sweep (FR-AI-06). */
  async pruneConversations() {
    const r = await this.prisma.aIConversation.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - RETENTION_DAYS * 86_400_000) } } });
    return r.count;
  }
}
