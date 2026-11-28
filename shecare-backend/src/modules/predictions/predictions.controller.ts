import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { UuidParam } from '../../common/zod';
import { PredictionsService } from './predictions.service';

@ApiTags('predictions')
@Controller('predictions')
export class PredictionsController {
  constructor(private readonly predictions: PredictionsService) {}

  /** Latest estimate or abstention, with range, confidence, last-calculated time and disclaimer (FR-PRED-03). */
  @Get('period')
  period(@CurrentUser() user: AuthUser) {
    return this.predictions.latest(user);
  }

  /** Inputs used, exclusions, statistics, missing data and caveats (FR-PRED-04). */
  @Get(':id/explanation')
  explanation(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.predictions.explanation(user, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('recalculate')
  @HttpCode(200)
  async recalculate(@CurrentUser() user: AuthUser) {
    await this.predictions.recalculate(user.id, 'manual');
    return this.predictions.latest(user);
  }
}
