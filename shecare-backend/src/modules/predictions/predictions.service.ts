import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { fromLocalDate, PREDICTION_DISCLAIMER, todayIn, toLocalDate, type PredictionDto, type PredictionExplanation } from 'shecare-shared';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { PrismaService, type Tx } from '../../infrastructure/prisma.service';
import { inputsHash, METHOD_VERSION, predictNextPeriod, type PeriodInput } from './engine';

/**
 * Prediction service. Reads confirmed periods (read-only) and writes ONLY PredictionRun / PredictionRunInput /
 * CyclePrediction, inside a transaction where the database itself blocks writes to confirmed-record tables
 * (FR-PRED-07, NN-2). It never creates or modifies a PeriodEntry; "my period started" is a separate user action.
 */
@Injectable()
export class PredictionsService {
  constructor(private readonly prisma: PrismaService) {}

  private async inputs(tx: Tx | PrismaService, userId: string): Promise<{ periods: PeriodInput[]; typicalCycleLength: number | null; showEstimates: boolean }> {
    const [rows, pref] = await Promise.all([
      tx.periodEntry.findMany({ where: { ownerUserId: userId }, select: { id: true, startDate: true, endDate: true }, orderBy: { startDate: 'asc' } }),
      tx.userPreference.findUnique({ where: { userId }, select: { typicalCycleLength: true, showEstimates: true } }),
    ]);
    return {
      periods: rows.map((r) => ({ id: r.id, startDate: toLocalDate(r.startDate), endDate: r.endDate ? toLocalDate(r.endDate) : null })),
      typicalCycleLength: pref?.typicalCycleLength ?? null,
      showEstimates: pref?.showEstimates ?? true,
    };
  }

  /** Idempotent recalculation keyed by (user, method version, inputs hash) — §14.5. */
  async recalculate(userId: string, trigger: string) {
    try {
      return await this.runRecalculation(userId, trigger);
    } catch (e) {
      // A concurrent run with the same inputs won the unique (owner, method, hash) race: reuse it.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return this.runRecalculation(userId, trigger);
      throw e;
    }
  }

  private runRecalculation(userId: string, trigger: string) {
    return this.prisma.asPredictionEngine(async (tx) => {
      const { periods, typicalCycleLength } = await this.inputs(tx, userId);
      const result = predictNextPeriod(periods, { typicalCycleLength });
      const existing = await tx.predictionRun.findUnique({
        where: { ownerUserId_methodVersion_inputsHash: { ownerUserId: userId, methodVersion: METHOD_VERSION, inputsHash: result.inputsHash } },
        include: { predictions: true },
      });
      if (existing) return existing;
      return tx.predictionRun.create({
        data: {
          ownerUserId: userId,
          methodVersion: result.methodVersion,
          inputsHash: result.inputsHash,
          sufficiency: result.sufficiency,
          trigger,
          uncertaintyMeta: { ...result.uncertainty, abstainReason: result.abstainReason } as Prisma.InputJsonValue,
          explanation: result.explanation as unknown as Prisma.InputJsonValue,
          inputs: { create: periods.map((p) => ({ periodEntryId: p.id, startDate: fromLocalDate(p.startDate) })) },
          predictions: result.prediction
            ? {
                create: {
                  ownerUserId: userId,
                  kind: 'next_period',
                  rangeStart: fromLocalDate(result.prediction.rangeStart),
                  rangeEnd: fromLocalDate(result.prediction.rangeEnd),
                  mostLikely: fromLocalDate(result.prediction.mostLikely),
                  confidence: result.prediction.confidence,
                },
              }
            : undefined,
        },
        include: { predictions: true },
      });
    });
  }

  /** Latest estimate. If confirmed history changed since the last run, recalculate inline (cheap and deterministic). */
  async latest(user: AuthUser): Promise<PredictionDto> {
    const { periods, typicalCycleLength, showEstimates } = await this.inputs(this.prisma, user.id);
    // The user's choice wins everywhere: card, calendar, explanation link and estimate reminders.
    if (!showEstimates) {
      return { id: null, status: 'off', methodVersion: METHOD_VERSION, calculatedAt: null, sufficiency: 'insufficient', rangeStart: null, rangeEnd: null, mostLikely: null, confidence: null, reason: 'You switched period estimates off. Your recorded history is unaffected.', disclaimer: PREDICTION_DISCLAIMER, stale: false };
    }
    // A pregnancy the member recorded as ongoing (never inferred, NN-9): a period estimate would be wrong and could
    // hurt, so estimates pause until she marks it ended. Cycles after pregnancy and while breastfeeding are often
    // irregular, so the engine then abstains on its own until new cycles are recorded (docs/USER_ISSUES_AND_SOLUTIONS.md UC-08).
    if (await this.prisma.pregnancy.count({ where: { ownerUserId: user.id, status: 'active' } })) {
      return { id: null, status: 'paused', methodVersion: METHOD_VERSION, calculatedAt: null, sufficiency: 'insufficient', rangeStart: null, rangeEnd: null, mostLikely: null, confidence: null, reason: 'Period estimates are paused while you are tracking a pregnancy. They resume when you mark the pregnancy as ended.', disclaimer: PREDICTION_DISCLAIMER, stale: false };
    }
    const hash = inputsHash(periods, { typicalCycleLength });
    let run = await this.prisma.predictionRun.findUnique({
      where: { ownerUserId_methodVersion_inputsHash: { ownerUserId: user.id, methodVersion: METHOD_VERSION, inputsHash: hash } },
      include: { predictions: true },
    });
    if (!run) run = await this.recalculate(user.id, 'read_recalculation');
    return this.toDto(run, todayIn(user.timezone));
  }

  toDto(run: Prisma.PredictionRunGetPayload<{ include: { predictions: true } }>, today: string): PredictionDto {
    const meta = run.uncertaintyMeta as { abstainReason?: string | null };
    const p = run.predictions.find((x) => x.kind === 'next_period');
    const explanation = run.explanation as { summary?: string };
    const base = { id: run.id, methodVersion: run.methodVersion, calculatedAt: run.calculatedAt.toISOString(), sufficiency: run.sufficiency, disclaimer: PREDICTION_DISCLAIMER, stale: false };
    if (!p) return { ...base, status: 'abstained', rangeStart: null, rangeEnd: null, mostLikely: null, confidence: null, reason: explanation.summary ?? reasonText(meta.abstainReason) };
    const rangeEnd = toLocalDate(p.rangeEnd);
    if (rangeEnd < today) {
      // NN-4: never keep showing a window that has passed. The user records the period when it starts.
      return { ...base, status: 'abstained', rangeStart: null, rangeEnd: null, mostLikely: null, confidence: null, reason: 'Your estimated window has passed without a recorded period. Cycles vary — record your period when it starts and the estimate will update.' };
    }
    return {
      ...base,
      status: 'estimate',
      rangeStart: toLocalDate(p.rangeStart),
      rangeEnd,
      mostLikely: p.mostLikely ? toLocalDate(p.mostLikely) : null,
      confidence: p.confidence as 'low' | 'moderate' | 'high',
      reason: explanation.summary ?? '',
    };
  }

  async explanation(user: AuthUser, runId: string): Promise<PredictionExplanation> {
    const run = await this.prisma.predictionRun.findFirst({ where: { id: runId, ownerUserId: user.id } });
    if (!run) throw Errors.notFound('Estimate');
    const e = run.explanation as unknown as Omit<PredictionExplanation, 'predictionRunId' | 'methodVersion' | 'calculatedAt' | 'sufficiency' | 'disclaimer'>;
    return { predictionRunId: run.id, methodVersion: run.methodVersion, calculatedAt: run.calculatedAt.toISOString(), sufficiency: run.sufficiency, disclaimer: PREDICTION_DISCLAIMER, ...e };
  }

  /** Estimated days for the calendar (typed and never merged with confirmed items). */
  async estimatedDays(user: AuthUser, from: string, to: string) {
    const pref = await this.prisma.userPreference.findUnique({ where: { userId: user.id }, select: { showEstimates: true } });
    if (pref && !pref.showEstimates) return [];
    const dto = await this.latest(user);
    if (dto.status !== 'estimate' || !dto.rangeStart || !dto.rangeEnd) return [];
    const out: { date: string; predictionId: string; confidence: string }[] = [];
    for (let d = dto.rangeStart; d <= dto.rangeEnd; d = nextDay(d)) if (d >= from && d <= to) out.push({ date: d, predictionId: dto.id!, confidence: dto.confidence! });
    return out;
  }
}

function nextDay(d: string) {
  const dt = fromLocalDate(d);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return toLocalDate(dt);
}

function reasonText(r: string | null | undefined) {
  if (r === 'no_periods') return 'Not enough data yet. Record a period to start your history.';
  if (r === 'highly_irregular') return 'Your recorded cycles vary a lot, so a single estimated date would not be reliable.';
  return 'Not enough data yet for an estimate.';
}
