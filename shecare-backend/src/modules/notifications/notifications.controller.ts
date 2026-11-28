import { Controller, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notificationPreferencesSchema, type NotificationPreferencesInput } from 'shecare-shared';
import { z } from 'zod';
import { AllowUnverified, CurrentUser } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody, ZQuery } from '../../common/zod';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@AllowUnverified()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('preferences')
  preferences(@CurrentUser() user: AuthUser) {
    return this.notifications.preferences(user.id);
  }

  @Put('preferences')
  setPreferences(@CurrentUser() user: AuthUser, @ZBody(notificationPreferencesSchema) body: NotificationPreferencesInput) {
    return this.notifications.setPreferences(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @ZQuery(z.object({ unread: z.enum(['true', 'false']).optional() })) q: { unread?: string }) {
    return this.notifications.list(user.id, q.unread === 'true');
  }

  @Patch(':id/read')
  @HttpCode(204)
  async read(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.notifications.markRead(user.id, id);
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentUser() user: AuthUser) {
    await this.notifications.markAllRead(user.id);
  }
}
