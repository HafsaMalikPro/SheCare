import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { HIDEABLE_CONTENT_TOPICS, toLocalDate, type ArticleDetail, type ArticleSummary } from 'shecare-shared';
import type { z } from 'zod';
import type { categorySchema, contentReviewSchema, contentVersionSchema, createArticleSchema, medicalSourceSchema, reviewerProfileSchema } from 'shecare-shared';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService } from '../../infrastructure/prisma.service';
import { decodeCursor, encodeCursor } from '../records/records.service';

const publishedInclude = { category: true, publishedVersion: { include: { sources: { include: { source: true } } } } } as const;
type PublishedArticle = Prisma.ArticleGetPayload<{ include: typeof publishedInclude }>;

/**
 * Education content (FR-CONT-*, §19.2). Workflow: draft → in_review → approved → published → re_review_due → archived.
 * Only a clinical reviewer with recorded credentials can approve, never their own version (separation of duties),
 * and the database rejects published rows without approval data (NN-6). Published versions are immutable.
 */
@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private summary(a: PublishedArticle, bookmarked?: boolean): ArticleSummary {
    const v = a.publishedVersion!;
    return {
      id: a.id,
      slug: a.slug,
      kind: a.kind,
      title: v.title,
      summary: v.summary,
      category: { slug: a.category.slug, name: a.category.name },
      publishedAt: v.publishedAt!.toISOString(),
      reviewedAt: v.approvedAt?.toISOString() ?? null,
      version: v.versionNumber,
      ...(bookmarked !== undefined ? { bookmarked } : {}),
    };
  }

  categories() {
    return this.prisma.articleCategory.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, slug: true, name: true, description: true } });
  }

  async listPublished(q: { category?: string; kind?: string; q?: string; cursor?: string; limit: number }, userId?: string) {
    const c = decodeCursor(q.cursor);
    // A member's hidden topics are left out of browsing and suggestions. Opening a category directly is an explicit
    // choice and still shows it; safety content is never hideable (HIDEABLE_CONTENT_TOPICS excludes it).
    const hidden = userId && !q.category ? ((await this.prisma.userPreference.findUnique({ where: { userId }, select: { hiddenContentTopics: true } }))?.hiddenContentTopics ?? []).filter((t) => (HIDEABLE_CONTENT_TOPICS as readonly string[]).includes(t)) : [];
    const rows = await this.prisma.article.findMany({
      where: {
        status: { in: ['published', 're_review_due'] },
        publishedVersionId: { not: null },
        ...(q.category ? { category: { slug: q.category } } : hidden.length ? { category: { slug: { notIn: hidden } } } : {}),
        ...(q.kind ? { kind: q.kind } : { kind: { not: 'ai_escalation' } }),
        ...(q.q ? { publishedVersion: { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { summary: { contains: q.q, mode: 'insensitive' } }] } } : {}),
        ...(c ? { id: { lt: c.id } } : {}),
      },
      include: publishedInclude,
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    const bookmarks = userId ? new Set((await this.prisma.articleBookmark.findMany({ where: { userId }, select: { articleId: true } })).map((b) => b.articleId)) : null;
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return { data: page.map((a) => this.summary(a, bookmarks ? bookmarks.has(a.id) : undefined)), nextCursor: rows.length > q.limit && last ? encodeCursor({ d: '', id: last.id }) : null };
  }

  async published(slug: string, userId?: string): Promise<ArticleDetail> {
    const a = await this.prisma.article.findFirst({ where: { slug, status: { in: ['published', 're_review_due'] }, publishedVersionId: { not: null } }, include: publishedInclude });
    if (!a || !a.publishedVersion) throw Errors.notFound('Article');
    const v = a.publishedVersion;
    const bookmarked = userId ? Boolean(await this.prisma.articleBookmark.findUnique({ where: { userId_articleId: { userId, articleId: a.id } } })) : undefined;
    return {
      ...this.summary(a, bookmarked),
      body: v.body,
      reviewer: v.reviewerName && v.reviewerCredentials ? { name: v.reviewerName, credentials: v.reviewerCredentials } : null,
      nextReviewDue: v.reviewDueAt?.toISOString() ?? null,
      sources: v.sources.map((s) => ({ id: s.source.id, title: s.source.title, publisher: s.source.publisher, url: s.source.url, publishedOn: s.source.publishedOn ? toLocalDate(s.source.publishedOn) : null })),
    };
  }

  /* bookmarks */

  async bookmarks(userId: string) {
    const rows = await this.prisma.articleBookmark.findMany({ where: { userId, article: { publishedVersionId: { not: null } } }, include: { article: { include: publishedInclude } }, orderBy: { createdAt: 'desc' } });
    return rows.filter((r) => r.article.publishedVersion).map((r) => this.summary(r.article, true));
  }

  async addBookmark(userId: string, articleId: string) {
    const a = await this.prisma.article.findFirst({ where: { id: articleId, publishedVersionId: { not: null } } });
    if (!a) throw Errors.notFound('Article');
    await this.prisma.articleBookmark.upsert({ where: { userId_articleId: { userId, articleId } }, create: { userId, articleId }, update: {} });
    return this.bookmarks(userId);
  }

  async removeBookmark(userId: string, articleId: string) {
    await this.prisma.articleBookmark.deleteMany({ where: { userId, articleId } });
  }

  /* CMS */

  async adminList() {
    const rows = await this.prisma.article.findMany({ include: { category: true, versions: { orderBy: { versionNumber: 'desc' }, take: 1 }, publishedVersion: { select: { versionNumber: true, reviewDueAt: true } } }, orderBy: { updatedAt: 'desc' } });
    return rows.map((a) => ({
      id: a.id,
      slug: a.slug,
      kind: a.kind,
      status: a.status,
      category: a.category.name,
      latestVersion: a.versions[0] ? { id: a.versions[0].id, number: a.versions[0].versionNumber, status: a.versions[0].status, title: a.versions[0].title } : null,
      publishedVersion: a.publishedVersion?.versionNumber ?? null,
      reviewDueAt: a.publishedVersion?.reviewDueAt?.toISOString() ?? null,
      updatedAt: a.updatedAt.toISOString(),
    }));
  }

  async adminGet(id: string) {
    const a = await this.prisma.article.findUnique({ where: { id }, include: { category: true, versions: { orderBy: { versionNumber: 'desc' }, include: { reviews: { orderBy: { reviewedAt: 'desc' } }, sources: { include: { source: true } } } } } });
    if (!a) throw Errors.notFound('Article');
    return a;
  }

  async createArticle(actor: AuthUser, input: z.infer<typeof createArticleSchema>) {
    const cat = await this.prisma.articleCategory.findUnique({ where: { id: input.categoryId } });
    if (!cat) throw Errors.notFound('Category');
    const a = await this.prisma.article.create({ data: { slug: input.slug, kind: input.kind, locale: input.locale, categoryId: input.categoryId, createdById: actor.id } });
    await this.audit.record({ action: 'content.article_created', resourceType: 'article', resourceId: a.id });
    return a;
  }

  private async assertSources(ids: string[]) {
    if (ids.length && (await this.prisma.medicalSource.count({ where: { id: { in: ids } } })) !== ids.length) throw Errors.notFound('Source');
  }

  async createVersion(actor: AuthUser, articleId: string, input: z.infer<typeof contentVersionSchema>) {
    const a = await this.prisma.article.findUnique({ where: { id: articleId }, include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } } });
    if (!a) throw Errors.notFound('Article');
    if (a.versions[0] && ['draft', 'in_review', 'changes_requested', 'approved'].includes(a.versions[0].status)) {
      throw Errors.conflict('OPEN_VERSION_EXISTS', 'This article already has an unpublished version. Edit that version instead.');
    }
    await this.assertSources(input.sourceIds);
    const v = await this.prisma.contentVersion.create({
      data: { articleId, versionNumber: (a.versions[0]?.versionNumber ?? 0) + 1, title: input.title, summary: input.summary, body: input.body, locale: a.locale, authorId: actor.id, reviewIntervalDays: input.reviewIntervalDays, sources: { create: input.sourceIds.map((sourceId) => ({ sourceId })) } },
    });
    await this.prisma.article.update({ where: { id: articleId }, data: { status: a.publishedVersionId ? a.status : 'draft' } });
    await this.audit.record({ action: 'content.version_created', resourceType: 'content_version', resourceId: v.id });
    return v;
  }

  async updateVersion(actor: AuthUser, versionId: string, input: z.infer<typeof contentVersionSchema>) {
    const v = await this.prisma.contentVersion.findUnique({ where: { id: versionId } });
    if (!v) throw Errors.notFound('Version');
    if (!['draft', 'changes_requested'].includes(v.status)) throw Errors.conflict('VERSION_LOCKED', 'Only draft versions can be edited. Published versions are immutable.');
    await this.assertSources(input.sourceIds);
    await this.prisma.$transaction([
      this.prisma.contentVersionSource.deleteMany({ where: { versionId } }),
      this.prisma.contentVersion.update({ where: { id: versionId }, data: { title: input.title, summary: input.summary, body: input.body, reviewIntervalDays: input.reviewIntervalDays, status: 'draft', sources: { create: input.sourceIds.map((sourceId) => ({ sourceId })) } } }),
    ]);
    await this.audit.record({ action: 'content.version_edited', resourceType: 'content_version', resourceId: versionId, meta: { editor: actor.id } });
    return this.prisma.contentVersion.findUnique({ where: { id: versionId } });
  }

  async submit(versionId: string) {
    const v = await this.prisma.contentVersion.findUnique({ where: { id: versionId }, include: { sources: true } });
    if (!v) throw Errors.notFound('Version');
    if (!['draft', 'changes_requested'].includes(v.status)) throw Errors.conflict('INVALID_TRANSITION', 'Only drafts can be submitted for review.');
    if (v.sources.length === 0) throw Errors.invalid('SOURCES_REQUIRED', 'Add at least one source before submitting for clinical review (FR-CONT-02).');
    await this.prisma.contentVersion.update({ where: { id: versionId }, data: { status: 'in_review', submittedAt: new Date() } });
    await this.prisma.article.update({ where: { id: v.articleId }, data: { status: (await this.prisma.article.findUnique({ where: { id: v.articleId } }))!.publishedVersionId ? undefined : 'in_review' } });
    await this.audit.record({ action: 'content.version_submitted', resourceType: 'content_version', resourceId: versionId });
    return this.prisma.contentVersion.findUnique({ where: { id: versionId } });
  }

  async review(reviewer: AuthUser, versionId: string, input: z.infer<typeof contentReviewSchema>) {
    const v = await this.prisma.contentVersion.findUnique({ where: { id: versionId } });
    if (!v) throw Errors.notFound('Version');
    if (v.status !== 'in_review') throw Errors.conflict('INVALID_TRANSITION', 'This version is not awaiting review.');
    if (v.authorId === reviewer.id) throw Errors.forbidden('SEPARATION_OF_DUTIES', 'You cannot review a version you wrote.');
    const profile = await this.prisma.reviewerProfile.findUnique({ where: { userId: reviewer.id } });
    if (!profile) throw Errors.forbidden('REVIEWER_CREDENTIALS_REQUIRED', 'Record your reviewer name and credentials before reviewing.');
    const approved = input.decision === 'approved';
    await this.prisma.$transaction([
      this.prisma.contentReview.create({ data: { versionId, reviewerId: reviewer.id, decision: input.decision, comments: input.comments ?? null, credentials: profile.credentials } }),
      this.prisma.contentVersion.update({
        where: { id: versionId },
        data: approved
          ? { status: 'approved', approvedAt: new Date(), approvedById: reviewer.id, reviewerName: profile.displayName, reviewerCredentials: profile.credentials }
          : { status: 'changes_requested' },
      }),
    ]);
    await this.audit.record({ action: approved ? 'content.version_approved' : 'content.changes_requested', resourceType: 'content_version', resourceId: versionId });
    return this.prisma.contentVersion.findUnique({ where: { id: versionId } });
  }

  async publish(actor: AuthUser, versionId: string) {
    const v = await this.prisma.contentVersion.findUnique({ where: { id: versionId } });
    if (!v) throw Errors.notFound('Version');
    if (v.status !== 'approved' || !v.approvedById) throw Errors.conflict('NOT_APPROVED', 'Only clinically approved versions can be published.');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.contentVersion.updateMany({ where: { articleId: v.articleId, status: 'published' }, data: { status: 'superseded' } });
      await tx.contentVersion.update({ where: { id: versionId }, data: { status: 'published', publishedAt: now, reviewDueAt: new Date(now.getTime() + v.reviewIntervalDays * 86_400_000) } });
      await tx.article.update({ where: { id: v.articleId }, data: { status: 'published', publishedVersionId: versionId } });
      await this.audit.record({ action: 'content.version_published', resourceType: 'content_version', resourceId: versionId, meta: { by: actor.id } }, tx);
    });
    return this.adminGet(v.articleId);
  }

  async archive(articleId: string) {
    const a = await this.prisma.article.findUnique({ where: { id: articleId } });
    if (!a) throw Errors.notFound('Article');
    await this.prisma.article.update({ where: { id: articleId }, data: { status: 'archived' } });
    await this.audit.record({ action: 'content.article_archived', resourceType: 'article', resourceId: articleId });
  }

  /** Scheduled re-review (FR-CONT-03): flag articles whose review interval elapsed. */
  async markReviewDue() {
    const due = await this.prisma.article.findMany({ where: { status: 'published', publishedVersion: { reviewDueAt: { lt: new Date() } } }, select: { id: true } });
    if (due.length) await this.prisma.article.updateMany({ where: { id: { in: due.map((d) => d.id) } }, data: { status: 're_review_due' } });
    return due.length;
  }

  sources() {
    return this.prisma.medicalSource.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async createSource(input: z.infer<typeof medicalSourceSchema>) {
    return this.prisma.medicalSource.upsert({
      where: { url: input.url },
      create: { title: input.title, publisher: input.publisher, url: input.url, publishedOn: input.publishedOn ? new Date(`${input.publishedOn}T00:00:00Z`) : null },
      update: { title: input.title, publisher: input.publisher },
    });
  }

  async createCategory(input: z.infer<typeof categorySchema>) {
    return this.prisma.articleCategory.create({ data: { slug: input.slug, name: input.name, description: input.description ?? null, sortOrder: input.sortOrder } });
  }

  reviewerProfile(userId: string) {
    return this.prisma.reviewerProfile.findUnique({ where: { userId } });
  }

  async setReviewerProfile(userId: string, input: z.infer<typeof reviewerProfileSchema>) {
    const p = await this.prisma.reviewerProfile.upsert({ where: { userId }, create: { userId, ...input }, update: input });
    await this.audit.record({ action: 'content.reviewer_profile_saved', resourceType: 'reviewer_profile', resourceId: userId });
    return p;
  }
}
