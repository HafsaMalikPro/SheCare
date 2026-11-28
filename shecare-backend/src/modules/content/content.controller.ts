import { Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  categorySchema, contentReviewSchema, contentVersionSchema, createArticleSchema, medicalSourceSchema, reviewerProfileSchema, uuid,
} from 'shecare-shared';
import { z } from 'zod';
import { CurrentUser, OptionalUser, Public, PublicCacheable, RequirePermission } from '../../common/auth-decorators';
import { Errors } from '../../common/errors';
import { CursorPage } from '../../common/http';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody, ZQuery } from '../../common/zod';
import { ContentService } from './content.service';

const listQuery = z.object({
  category: z.string().max(100).optional(),
  kind: z.enum(['article', 'help', 'urgent_pathway']).optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

@ApiTags('content')
@Controller('content')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Public()
  @PublicCacheable(300)
  @Get()
  async list(@ZQuery(listQuery) q: z.infer<typeof listQuery>, @OptionalUser() user?: AuthUser) {
    const page = await this.content.listPublished(q, user?.id);
    return new CursorPage(page.data, page.nextCursor);
  }

  @Public()
  @PublicCacheable(3600)
  @Get('categories')
  categories() {
    return this.content.categories();
  }

  @Get('bookmarks')
  bookmarks(@CurrentUser() user: AuthUser) {
    return this.content.bookmarks(user.id);
  }

  @Post('bookmarks')
  addBookmark(@CurrentUser() user: AuthUser, @ZBody(z.object({ articleId: uuid })) body: { articleId: string }) {
    return this.content.addBookmark(user.id, body.articleId);
  }

  @Delete('bookmarks/:articleId')
  @HttpCode(204)
  async removeBookmark(@CurrentUser() user: AuthUser, @UuidParam('articleId') articleId: string) {
    await this.content.removeBookmark(user.id, articleId);
  }

  @Public()
  @PublicCacheable(300)
  @Get(':slug')
  get(@Param('slug') slug: string, @OptionalUser() user?: AuthUser) {
    if (!/^[a-z0-9-]{3,100}$/.test(slug)) throw Errors.notFound('Article');
    return this.content.published(slug, user?.id);
  }
}

@ApiTags('admin')
@Controller('admin')
export class AdminContentController {
  constructor(private readonly content: ContentService) {}

  @RequirePermission('content.draft')
  @Get('content')
  list() {
    return this.content.adminList();
  }

  @RequirePermission('content.draft')
  @Post('content')
  create(@CurrentUser() user: AuthUser, @ZBody(createArticleSchema) body: z.infer<typeof createArticleSchema>) {
    return this.content.createArticle(user, body);
  }

  @RequirePermission('content.draft')
  @Get('content/:id')
  get(@UuidParam('id') id: string) {
    return this.content.adminGet(id);
  }

  @RequirePermission('content.draft')
  @Post('content/:id/versions')
  createVersion(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(contentVersionSchema) body: z.infer<typeof contentVersionSchema>) {
    return this.content.createVersion(user, id, body);
  }

  @RequirePermission('content.draft')
  @Put('content/versions/:versionId')
  updateVersion(@CurrentUser() user: AuthUser, @UuidParam('versionId') id: string, @ZBody(contentVersionSchema) body: z.infer<typeof contentVersionSchema>) {
    return this.content.updateVersion(user, id, body);
  }

  @RequirePermission('content.draft')
  @Post('content/versions/:versionId/submit')
  @HttpCode(200)
  submit(@UuidParam('versionId') id: string) {
    return this.content.submit(id);
  }

  @RequirePermission('content.review')
  @Post('content/versions/:versionId/reviews')
  review(@CurrentUser() user: AuthUser, @UuidParam('versionId') id: string, @ZBody(contentReviewSchema) body: z.infer<typeof contentReviewSchema>) {
    return this.content.review(user, id, body);
  }

  @RequirePermission('content.publish')
  @Post('content/versions/:versionId/publish')
  @HttpCode(200)
  publish(@CurrentUser() user: AuthUser, @UuidParam('versionId') id: string) {
    return this.content.publish(user, id);
  }

  @RequirePermission('content.publish')
  @Post('content/:id/archive')
  @HttpCode(204)
  async archive(@UuidParam('id') id: string) {
    await this.content.archive(id);
  }

  @RequirePermission('content.draft')
  @Get('sources')
  sources() {
    return this.content.sources();
  }

  @RequirePermission('content.draft')
  @Post('sources')
  createSource(@ZBody(medicalSourceSchema) body: z.infer<typeof medicalSourceSchema>) {
    return this.content.createSource(body);
  }

  @RequirePermission('content.publish')
  @Post('categories')
  createCategory(@ZBody(categorySchema) body: z.infer<typeof categorySchema>) {
    return this.content.createCategory(body);
  }

  @RequirePermission('content.review')
  @Get('reviewer-profile')
  reviewer(@CurrentUser() user: AuthUser) {
    return this.content.reviewerProfile(user.id);
  }

  @RequirePermission('content.review')
  @Put('reviewer-profile')
  setReviewer(@CurrentUser() user: AuthUser, @ZBody(reviewerProfileSchema) body: z.infer<typeof reviewerProfileSchema>) {
    return this.content.setReviewerProfile(user.id, body);
  }
}
