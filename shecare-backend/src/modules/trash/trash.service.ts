import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { RecordType } from 'shecare-shared';
import { FieldCipher } from '../../common/crypto';
import { AppError, Errors } from '../../common/errors';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService, type Tx } from '../../infrastructure/prisma.service';
import { DomainEvents } from '../events/domain-events';
import { resourceByType } from '../records/registry';

/** Deleted records stay restorable for this long, then the hourly retention job removes them permanently. */
export const TRASH_RETENTION_DAYS = 30;

/** Children deleted by FK cascade with their parent: captured so a restore brings them back too. */
const CASCADE_CHILDREN: Record<string, { relation: string; model: string }[]> = {
  periodEntry: [{ relation: 'flows', model: 'flowObservation' }],
  medication: [{ relation: 'logs', model: 'medicationLog' }],
};
/** Columns stored as calendar dates or instants: JSON turns them into ISO strings; Prisma accepts those back. */

export interface TrashItemDto {
  id: string;
  resourceType: RecordType;
  resourceId: string;
  label: string;
  deletedAt: string;
  expiresAt: string;
}

type Row = Record<string, unknown>;

/**
 * A snapshot taken before a schema change may no longer fit the table. Compare it with the current Prisma model:
 * unknown columns, or a required column (no default) that the snapshot lacks, mean it cannot be restored safely.
 * Returns the problem columns; empty when compatible.
 */
export function snapshotMismatch(model: string, row: Row, ignore: string[] = []): string[] {
  const name = model.charAt(0).toUpperCase() + model.slice(1);
  const dm = Prisma.dmmf.datamodel.models.find((m) => m.name === name);
  if (!dm) return [`model ${model}`];
  const scalars = dm.fields.filter((f) => f.kind === 'scalar' || f.kind === 'enum');
  const known = new Set(scalars.map((f) => f.name));
  const unknown = Object.keys(row).filter((k) => !ignore.includes(k) && !known.has(k));
  const missing = scalars.filter((f) => f.isRequired && !f.hasDefaultValue && !f.isUpdatedAt && !(f.name in row)).map((f) => f.name);
  return [...unknown, ...missing];
}

/**
 * "Recently deleted" (docs/USER_ISSUES_AND_SOLUTIONS.md, UC-03): a user's history never silently disappears. Every
 * user deletion stores an encrypted snapshot (AES-256-GCM, FieldCipher) of the row and its cascaded children in the
 * same transaction as the delete. The user can restore it for 30 days or remove it permanently now. Snapshots are
 * owner-scoped (RLS), cascade away with the account, and are never included in analytics.
 */
@Injectable()
export class TrashService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
  ) {}

  private delegate(tx: Tx | PrismaService, model: string): any {
    return (tx as unknown as Record<string, unknown>)[model];
  }

  /** Call inside the delete transaction, before deleting. Returns false when the row does not exist for this owner. */
  async snapshot(tx: Tx, ownerUserId: string, resourceType: RecordType, model: string, id: string, label: string): Promise<boolean> {
    const include = Object.fromEntries((CASCADE_CHILDREN[model] ?? []).map((c) => [c.relation, true]));
    const row = (await this.delegate(tx, model).findFirst({ where: { id, ownerUserId }, ...(Object.keys(include).length ? { include } : {}) })) as Row | null;
    if (!row) return false;
    const now = new Date();
    await tx.deletedRecord.create({
      data: {
        ownerUserId,
        resourceType,
        resourceId: id,
        model,
        label: this.cipher.encrypt(label)!,
        payload: this.cipher.encrypt(JSON.stringify(row))!,
        deletedAt: now,
        expiresAt: new Date(now.getTime() + TRASH_RETENTION_DAYS * 86_400_000),
      },
    });
    return true;
  }

  async list(userId: string): Promise<TrashItemDto[]> {
    const rows = await this.prisma.deletedRecord.findMany({ where: { ownerUserId: userId, expiresAt: { gt: new Date() } }, orderBy: { deletedAt: 'desc' }, take: 200 });
    return rows.map((r) => ({ id: r.id, resourceType: r.resourceType as RecordType, resourceId: r.resourceId, label: this.cipher.decrypt(r.label) ?? '', deletedAt: r.deletedAt.toISOString(), expiresAt: r.expiresAt.toISOString() }));
  }

  /** Re-creates the record (same id) and its cascaded children. Integrity rules apply (overlap → 409, missing parent → 409). */
  async restore(userId: string, trashId: string) {
    const item = await this.prisma.deletedRecord.findFirst({ where: { id: trashId, ownerUserId: userId, expiresAt: { gt: new Date() } } });
    if (!item) throw Errors.notFound('Deleted item');
    const row = JSON.parse(this.cipher.decrypt(item.payload)!) as Row;
    const children = CASCADE_CHILDREN[item.model] ?? [];
    const mismatch = [
      ...snapshotMismatch(item.model, row, children.map((c) => c.relation)),
      ...children.flatMap((c) => ((row[c.relation] as Row[] | undefined) ?? []).flatMap((child) => snapshotMismatch(c.model, child))),
    ];
    if (mismatch.length) {
      // Never half-restore or guess: keep the item (still restorable later or exportable) and say why.
      throw new AppError('TRASH_SNAPSHOT_INCOMPATIBLE', 'This entry was deleted before an app update changed how it is stored, so it can’t be restored automatically. It stays in Recently deleted until it expires; contact support if you need it.', 409);
    }
    // Parent from its own columns (same id), then children with their original foreign keys.
    const data: Row = { ...row, version: Number(row.version ?? 1) + 1 };
    for (const c of children) delete data[c.relation];
    delete data.updatedAt;
    await this.prisma.$transaction(async (tx) => {
      await this.delegate(tx, item.model).create({ data });
      for (const c of children) {
        const list = ((row[c.relation] as Row[] | undefined) ?? []).map(({ updatedAt: _u, ...rest }) => rest);
        if (list.length) await this.delegate(tx, c.model).createMany({ data: list });
      }
      await tx.deletedRecord.delete({ where: { id: item.id } });
      await this.audit.record({ action: `${item.resourceType}.restored`, subjectUserId: userId, resourceType: item.resourceType, resourceId: item.resourceId }, tx);
    });
    if (item.model === 'periodEntry') this.events.periodEntriesChanged(userId);
    else this.events.recordChanged(userId, item.resourceType as RecordType);
    return { resourceType: item.resourceType, resourceId: item.resourceId };
  }

  async purge(userId: string, trashId: string) {
    const res = await this.prisma.deletedRecord.deleteMany({ where: { id: trashId, ownerUserId: userId } });
    if (res.count !== 1) throw Errors.notFound('Deleted item');
    await this.audit.record({ action: 'trash.purged', subjectUserId: userId, resourceType: 'deleted_record', resourceId: trashId });
  }

  /** Retention: permanently remove snapshots older than the restore window. */
  async purgeExpired(now = new Date()) {
    return (await this.prisma.deletedRecord.deleteMany({ where: { expiresAt: { lte: now } } })).count;
  }

  /** Label shown in "Recently deleted": the record's title as the timeline would show it, plus its date. */
  static labelFor(resourceType: RecordType, row: Row, fallback: string) {
    const def = resourceByType(resourceType);
    const date = row.localDate ?? row.startDate ?? row.startedOn;
    const when = date instanceof Date ? date.toISOString().slice(0, 10) : typeof date === 'string' ? date.slice(0, 10) : null;
    const title = def ? def.title(row) : fallback;
    return when ? `${title} · ${when}` : title;
  }
}
