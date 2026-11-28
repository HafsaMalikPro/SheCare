import { Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { contactSchema, supportReplySchema, supportTicketSchema, ticketStatusSchema } from 'shecare-shared';
import { z } from 'zod';
import { AllowUnverified, CurrentUser, Public, RequirePermission } from '../../common/auth-decorators';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody, ZQuery } from '../../common/zod';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService } from '../../infrastructure/prisma.service';
import { EmailJobsService } from '../mailer/email-jobs.service';

/** Support tickets (FR-ADM-04) and the public contact form (FR-WEB-05: honeypot + rate limit). */
@ApiTags('support')
@Controller()
export class SupportController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly emails: EmailJobsService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 3, ttl: 10 * 60_000 } })
  @Post('contact')
  @HttpCode(202)
  async contact(@ZBody(contactSchema) body: z.infer<typeof contactSchema>) {
    // Honeypot filled: pretend success so bots learn nothing.
    if (body.website) return { received: true };
    await this.prisma.supportTicket.create({ data: { source: 'contact_form', contactName: body.name, contactEmail: body.email, category: 'other', subject: body.subject, message: body.message } });
    return { received: true };
  }

  @AllowUnverified()
  @Get('support/tickets')
  async mine(@CurrentUser() user: AuthUser) {
    return this.prisma.supportTicket.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { replies: { orderBy: { createdAt: 'asc' }, select: { id: true, authorType: true, body: true, createdAt: true } } } });
  }

  @AllowUnverified()
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @Post('support/tickets')
  async create(@CurrentUser() user: AuthUser, @ZBody(supportTicketSchema) body: z.infer<typeof supportTicketSchema>) {
    const t = await this.prisma.supportTicket.create({ data: { userId: user.id, contactEmail: user.email, source: 'portal', category: body.category, subject: body.subject, message: body.message } });
    await this.audit.record({ action: 'support.ticket_created', subjectUserId: user.id, resourceType: 'support_ticket', resourceId: t.id });
    return t;
  }

  @AllowUnverified()
  @Post('support/tickets/:id/replies')
  async reply(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(supportReplySchema) body: z.infer<typeof supportReplySchema>) {
    const t = await this.prisma.supportTicket.findFirst({ where: { id, userId: user.id } });
    if (!t) throw Errors.notFound('Ticket');
    await this.prisma.supportTicketReply.create({ data: { ticketId: id, authorId: user.id, authorType: 'user', body: body.body } });
    await this.prisma.supportTicket.update({ where: { id }, data: { status: 'open' } });
    return this.prisma.supportTicket.findUnique({ where: { id }, include: { replies: true } });
  }

  @RequirePermission('support.manage')
  @Get('admin/support/tickets')
  adminList(@ZQuery(z.object({ status: z.enum(['open', 'pending', 'resolved', 'closed']).optional() })) q: { status?: string }) {
    return this.prisma.supportTicket.findMany({ where: q.status ? { status: q.status } : {}, orderBy: { updatedAt: 'desc' }, take: 100, include: { replies: { orderBy: { createdAt: 'asc' } } } });
  }

  @RequirePermission('support.manage')
  @Patch('admin/support/tickets/:id')
  async setStatus(@CurrentUser() actor: AuthUser, @UuidParam('id') id: string, @ZBody(ticketStatusSchema) body: z.infer<typeof ticketStatusSchema>) {
    const t = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!t) throw Errors.notFound('Ticket');
    await this.prisma.supportTicket.update({ where: { id }, data: { status: body.status, assignedToId: t.assignedToId ?? actor.id } });
    await this.audit.record({ action: 'support.ticket_status', actorType: 'admin', subjectUserId: t.userId, resourceType: 'support_ticket', resourceId: id, meta: { status: body.status } });
    return this.prisma.supportTicket.findUnique({ where: { id }, include: { replies: true } });
  }

  @RequirePermission('support.manage')
  @Post('admin/support/tickets/:id/replies')
  async adminReply(@CurrentUser() actor: AuthUser, @UuidParam('id') id: string, @ZBody(supportReplySchema) body: z.infer<typeof supportReplySchema>) {
    const t = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!t) throw Errors.notFound('Ticket');
    await this.prisma.supportTicketReply.create({ data: { ticketId: id, authorId: actor.id, authorType: 'support', body: body.body } });
    await this.prisma.supportTicket.update({ where: { id }, data: { status: 'pending', assignedToId: t.assignedToId ?? actor.id } });
    if (t.userId) await this.emails.dispatch({ kind: 'support_reply', userId: t.userId }, `support_reply:${id}:${Date.now()}`);
    await this.audit.record({ action: 'support.ticket_replied', actorType: 'admin', subjectUserId: t.userId, resourceType: 'support_ticket', resourceId: id });
    return this.prisma.supportTicket.findUnique({ where: { id }, include: { replies: true } });
  }
}
