import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { currentContext } from '../common/request-context';
import { PrismaService, type Tx } from './prisma.service';

export interface AuditEntry {
  action: string;
  actorType?: 'user' | 'admin' | 'system';
  actorId?: string | null;
  subjectUserId?: string | null;
  resourceType?: string;
  resourceId?: string;
  /** Changed field NAMES only for health records (never values); small non-sensitive metadata otherwise. */
  changedFields?: string[];
  meta?: Record<string, string | number | boolean | null>;
}

/**
 * Append-only audit trail (FR-ADM-03, DI-7). The database rejects UPDATE/DELETE on audit_logs.
 * Health values are never written here, only resource IDs and field names (§18.1 logging rules).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx?: Tx): Promise<void> {
    const ctx = currentContext();
    const data: Prisma.AuditLogCreateInput = {
      action: entry.action,
      actorType: entry.actorType ?? (ctx?.user ? (ctx.user.roles.length && entry.subjectUserId !== ctx.user.id ? 'admin' : 'user') : 'system'),
      actorId: entry.actorId !== undefined ? entry.actorId : (ctx?.user?.id ?? null),
      subjectUserId: entry.subjectUserId ?? null,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      diff: entry.changedFields || entry.meta ? ({ fields: entry.changedFields ?? [], ...(entry.meta ? { meta: entry.meta } : {}) } as Prisma.InputJsonValue) : undefined,
      requestId: ctx?.requestId,
      ipHash: ctx?.ipHash,
    };
    try {
      await (tx ?? this.prisma).auditLog.create({ data });
    } catch (e) {
      // Inside a transaction the failure must abort the write; outside, losing an audit row is logged loudly.
      if (tx) throw e;
      this.logger.error(`Audit write failed for ${entry.action}: ${(e as Error).message}`);
    }
  }

  /** User-visible correction history for one record (FR-CYC-04, DI-7). */
  async history(ownerUserId: string, resourceType: string, resourceId: string) {
    const rows = await this.prisma.auditLog.findMany({
      where: { subjectUserId: ownerUserId, resourceType, resourceId },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      actorType: r.actorType,
      changedFields: ((r.diff as { fields?: string[] } | null)?.fields ?? []) as string[],
      createdAt: r.createdAt.toISOString(),
    }));
  }
}

/** Names of fields whose values differ between a stored record and an update. */
export function changedFieldNames(before: Record<string, unknown>, patch: Record<string, unknown>): string[] {
  return Object.keys(patch).filter((k) => k !== 'version' && patch[k] !== undefined && !sameValue(before[k], patch[k]));
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Date && typeof b === 'string') return a.toISOString().slice(0, 10) === b || a.toISOString() === b;
  if (a !== null && typeof a === 'object' && 'toNumber' in (a as object)) return (a as { toNumber(): number }).toNumber() === Number(b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => x === b[i]);
  return (a ?? null) === (b ?? null);
}
