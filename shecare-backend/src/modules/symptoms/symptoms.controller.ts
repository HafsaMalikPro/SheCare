import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  batchSymptomLogSchema, createSymptomLogSchema, customSymptomSchema, symptomFavouriteSchema, symptomTemplateSchema, updateCustomSymptomSchema, updateSymptomLogSchema,
  type BatchSymptomLogInput, listQuerySchema } from 'shecare-shared';
import { z } from 'zod';
import { CurrentUser, Public, PublicCacheable } from '../../common/auth-decorators';
import { CursorPage } from '../../common/http';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody, ZodValidationPipe, ZQuery } from '../../common/zod';
import { SymptomsService } from './symptoms.service';

// Validated dates: an invalid `from`/`to` is a 400, never a 500.
const listQuery = listQuerySchema;

@ApiTags('symptoms')
@Controller()
export class SymptomsController {
  constructor(private readonly symptoms: SymptomsService) {}

  @Public()
  @PublicCacheable(3600)
  @Get('symptom-definitions')
  definitions() {
    return this.symptoms.definitions();
  }

  /** Symptom logs. Path name per blueprint (G-06): `/symptoms` holds logs; the catalog is `/symptom-definitions`. */
  @Get('symptoms')
  async list(@CurrentUser() user: AuthUser, @ZQuery(listQuery) q: z.infer<typeof listQuery>) {
    const page = await this.symptoms.list(user, q);
    return new CursorPage(page.data, page.nextCursor);
  }

  @Post('symptoms')
  create(@CurrentUser() user: AuthUser, @ZBody(createSymptomLogSchema) body: z.infer<typeof createSymptomLogSchema>) {
    return this.symptoms.create(user, body);
  }

  @Post('symptoms/batch')
  batch(@CurrentUser() user: AuthUser, @ZBody(batchSymptomLogSchema) body: BatchSymptomLogInput) {
    return this.symptoms.batch(user, body);
  }

  @Get('symptoms/:id/history')
  history(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.symptoms.history(user, id);
  }

  @Patch('symptoms/:id')
  update(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @Body() raw: unknown) {
    const body = new ZodValidationPipe(updateSymptomLogSchema).transform(raw);
    return this.symptoms.update(user, id, body, new Set(Object.keys((raw ?? {}) as object)));
  }

  @Delete('symptoms/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.symptoms.remove(user, id);
  }

  @Get('custom-symptoms')
  custom(@CurrentUser() user: AuthUser) {
    return this.symptoms.listCustom(user);
  }

  @Post('custom-symptoms')
  createCustom(@CurrentUser() user: AuthUser, @ZBody(customSymptomSchema) body: z.infer<typeof customSymptomSchema>) {
    return this.symptoms.createCustom(user, body);
  }

  @Patch('custom-symptoms/:id')
  updateCustom(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(updateCustomSymptomSchema) body: z.infer<typeof updateCustomSymptomSchema>) {
    return this.symptoms.updateCustom(user, id, body);
  }

  @Delete('custom-symptoms/:id')
  removeCustom(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    return this.symptoms.removeCustom(user, id);
  }

  @Get('symptom-templates')
  templates(@CurrentUser() user: AuthUser) {
    return this.symptoms.templates(user);
  }

  @Post('symptom-templates')
  createTemplate(@CurrentUser() user: AuthUser, @ZBody(symptomTemplateSchema) body: z.infer<typeof symptomTemplateSchema>) {
    return this.symptoms.createTemplate(user, body);
  }

  @Put('symptom-templates/:id')
  updateTemplate(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(symptomTemplateSchema) body: z.infer<typeof symptomTemplateSchema>) {
    return this.symptoms.updateTemplate(user, id, body);
  }

  @Delete('symptom-templates/:id')
  @HttpCode(204)
  async removeTemplate(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.symptoms.removeTemplate(user, id);
  }

  @Get('symptom-favourites')
  favourites(@CurrentUser() user: AuthUser) {
    return this.symptoms.favourites(user);
  }

  @Post('symptom-favourites')
  addFavourite(@CurrentUser() user: AuthUser, @ZBody(symptomFavouriteSchema) body: z.infer<typeof symptomFavouriteSchema>) {
    return this.symptoms.addFavourite(user, body);
  }

  @Delete('symptom-favourites/:id')
  @HttpCode(204)
  async removeFavourite(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.symptoms.removeFavourite(user, id);
  }
}
