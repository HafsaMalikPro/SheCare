import { Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { assistantFeedbackSchema, assistantMessageSchema, promptVersionSchema } from 'shecare-shared';
import { z } from 'zod';
import { CurrentUser, RequirePermission } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody } from '../../common/zod';
import { AssistantService } from './assistant.service';

@ApiTags('assistant')
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('status')
  status(@CurrentUser() user: AuthUser) {
    return this.assistant.status(user);
  }

  @Get('conversations')
  list(@CurrentUser() user: AuthUser) {
    return this.assistant.conversations(user);
  }

  @Post('conversations')
  create(@CurrentUser() user: AuthUser, @ZBody(z.object({ title: z.string().trim().max(80).nullish() })) body: { title?: string | null }) {
    return this.assistant.createConversation(user, body.title);
  }

  @Get('conversations/:id')
  get(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.assistant.conversation(user, id);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.assistant.deleteConversation(user, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('conversations/:id/messages')
  send(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(assistantMessageSchema) body: z.infer<typeof assistantMessageSchema>) {
    return this.assistant.send(user, id, body.content, body.includeMyRecords);
  }

  @Post('messages/:id/feedback')
  feedback(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(assistantFeedbackSchema) body: z.infer<typeof assistantFeedbackSchema>) {
    return this.assistant.feedback(user, id, body.rating, body.comment);
  }
}

@ApiTags('admin')
@RequirePermission('ai.prompts')
@Controller('admin/ai')
export class AdminAssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('readiness')
  readiness() {
    return this.assistant.readiness();
  }

  @Get('prompts')
  prompts() {
    return this.assistant.prompts();
  }

  @Post('prompts')
  create(@CurrentUser() user: AuthUser, @ZBody(promptVersionSchema) body: z.infer<typeof promptVersionSchema>) {
    return this.assistant.createPrompt(user, body.systemPrompt, body.notes);
  }

  @Post('prompts/:id/activate')
  @HttpCode(200)
  activate(@UuidParam('id') id: string) {
    return this.assistant.activatePrompt(id);
  }
}
