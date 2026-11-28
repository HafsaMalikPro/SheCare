'use client';

import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { History, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { AuditHistoryItem, CursorPage } from 'shecare-shared';
import type { z } from 'zod';
import { useInvalidateRecords } from '@/components/layout/quick-log';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Badge, Button, Card, Chip, Field, Input, ScalePicker, Select, Textarea } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useMe } from '@/hooks/use-me';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { undoDelete } from '@/lib/undo-delete';
import { api, ApiError, errorMessage, newIdempotencyKey } from '@/lib/api';
import { clearDraft, draftKey, loadDraft, registerActiveDraft, saveDraft } from '@/lib/drafts';
import { formatInstant, formatLocalDate, pretty, todayLocal } from '@/lib/utils';

export type FieldDef =
  | { name: string; label: string; type: 'date' | 'time' | 'text' | 'textarea'; optional?: boolean; hint?: string; future?: boolean }
  | { name: string; label: string; type: 'number'; optional?: boolean; hint?: string; step?: number; min?: number; max?: number }
  | { name: string; label: string; type: 'select'; options: readonly string[]; optional?: boolean; hint?: string }
  | { name: string; label: string; type: 'chips'; options: readonly string[]; optional?: boolean; hint?: string }
  | { name: string; label: string; type: 'scale'; min?: number; max?: number; optional?: boolean; hint?: string }
  | { name: string; label: string; type: 'checkbox'; hint?: string; optional?: boolean }
  | { name: string; label: string; type: 'list'; optional?: boolean; hint?: string; placeholder?: string }
  | { name: string; label: string; type: 'reference'; source: string; display: (r: Record<string, unknown>) => string; optional?: boolean; hint?: string };

export interface RecordConfig {
  /** API path, e.g. "/mood-logs" or "/pregnancies/{id}/events". */
  path: string;
  queryKey: string;
  noun: string;
  fields: FieldDef[];
  schema: z.ZodType;
  title: (r: Record<string, any>) => string;
  detail?: (r: Record<string, any>) => ReactNode;
  dateField?: string | null;
  emptyBody?: string;
  defaults?: Record<string, unknown>;
  /** Fields that cannot change after creation (not sent on PATCH). */
  immutable?: string[];
}

type Values = Record<string, unknown>;

function initialValues(cfg: RecordConfig, tz: string, row?: Values): Values {
  const v: Values = {};
  for (const f of cfg.fields) {
    const existing = row?.[f.name];
    if (existing !== undefined && existing !== null) v[f.name] = existing;
    else if (f.type === 'date' && !f.optional && !row) v[f.name] = todayLocal(tz);
    else if (f.type === 'chips' || f.type === 'list') v[f.name] = [];
    else if (f.type === 'checkbox') v[f.name] = false;
    else v[f.name] = cfg.defaults?.[f.name] ?? (f.type === 'scale' || f.type === 'number' ? null : '');
  }
  return v;
}

/** Form values → API body. Empty optional strings become null (or are dropped on create). */
function toBody(cfg: RecordConfig, values: Values, editing: boolean): Values {
  const body: Values = {};
  for (const f of cfg.fields) {
    let v = values[f.name];
    if (f.type === 'number') v = v === '' || v === null || v === undefined ? null : Number(v);
    if (typeof v === 'string') v = v.trim();
    if (v === '' || v === null) {
      if (editing) body[f.name] = null;
      continue;
    }
    body[f.name] = v;
  }
  return body;
}

export function RecordForm({ cfg, row, onSaved, onCancel }: { cfg: RecordConfig; row?: Values & { id: string; version: number }; onSaved: () => void; onCancel?: () => void }) {
  const me = useMe();
  const tz = me.data?.profile.timezone ?? 'UTC';
  const key = draftKey(`${cfg.queryKey}:${row?.id ?? 'new'}`);
  const [values, setValues] = useState<Values>(() => loadDraft<Values>(key) ?? initialValues(cfg, tz, row));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState(false);
  const invalidate = useInvalidateRecords();
  // One idempotency key per form session: a double submit or a retry after a dropped connection replays the same
  // create instead of adding a duplicate record. A new key is issued only after a successful save.
  const [idemKey, renewIdemKey] = useIdempotencyKey();
  useEffect(() => saveDraft(key, values), [key, values]);
  useEffect(() => registerActiveDraft(key, () => values), [key, values]);

  const save = useMutation({
    mutationFn: async () => {
      const body = toBody(cfg, values, Boolean(row));
      const parsed = cfg.schema.safeParse(row ? { ...toBody(cfg, values, false) } : body);
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        for (const i of parsed.error.issues) errs[String(i.path[0] ?? 'form')] ??= i.message;
        setErrors(errs);
        throw new Error('validation');
      }
      setErrors({});
      for (const k of row ? (cfg.immutable ?? []) : []) delete body[k];
      return row ? api.patch(`${cfg.path}/${row.id}`, { ...body, version: row.version }) : api.post(cfg.path, body, { idempotencyKey: idemKey });
    },
    onSuccess: async () => {
      renewIdemKey();
      clearDraft(key);
      toast.success(row ? 'Changes saved' : `${cfg.noun} saved`);
      await invalidate();
      onSaved();
    },
    onError: (e) => {
      if (e instanceof Error && e.message === 'validation') return;
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') return setConflict(true);
      if (e instanceof ApiError && e.fieldErrors.length) {
        setErrors(Object.fromEntries(e.fieldErrors.map((f) => [f.field.split('.')[0], f.issue])));
        return;
      }
      toast.error(errorMessage(e));
    },
  });

  const set = (name: string, v: unknown) => setValues((s) => ({ ...s, [name]: v }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="space-y-4"
      noValidate
    >
      {conflict && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-300/15 p-3 text-sm text-amber-800">
          This record was changed on another device. Close this form and reopen it to see the latest version — your typed changes are kept as a draft.
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {cfg.fields.map((f) => (
          <div key={f.name} className={f.type === 'textarea' || f.type === 'chips' || f.type === 'list' ? 'sm:col-span-2' : undefined}>
            <FieldInput f={f} value={values[f.name]} onChange={(v) => set(f.name, v)} error={errors[f.name]} tz={tz} />
          </div>
        ))}
      </div>
      {errors.form && <p className="text-sm text-danger">{errors.form}</p>}
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        {onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" loading={save.isPending}>{row ? 'Save changes' : `Save ${cfg.noun.toLowerCase()}`}</Button>
      </div>
    </form>
  );
}

function FieldInput({ f, value, onChange, error, tz }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void; error?: string; tz: string }) {
  const refQuery = useQuery({ queryKey: ['records', f.type === 'reference' ? f.source : 'none'], queryFn: () => api.get<Record<string, unknown>[]>(f.type === 'reference' ? f.source : '', { query: f.type === 'reference' && f.source === '/pregnancies' ? {} : { limit: 100 } }), enabled: f.type === 'reference' });
  if (f.type === 'checkbox')
    return (
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5 accent-sage-700" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        {f.label}
      </label>
    );
  return (
    <Field label={f.label} optional={f.optional} hint={f.hint} error={error}>
      {(p) => {
        switch (f.type) {
          case 'textarea':
            return <Textarea {...p} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
          case 'number':
            return <Input {...p} type="number" inputMode="decimal" step={f.step ?? 1} min={f.min} max={f.max} value={value === null || value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value)} />;
          case 'date':
            return <Input {...p} type="date" max={f.future ? undefined : todayLocal(tz)} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
          case 'time':
            return <Input {...p} type="time" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
          case 'select':
            return (
              <Select {...p} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
                {f.optional && <option value="">—</option>}
                {!f.optional && !value && <option value="">Choose…</option>}
                {f.options.map((o) => <option key={o} value={o}>{pretty(o)}</option>)}
              </Select>
            );
          case 'scale':
            return <div id={p.id}><ScalePicker name={f.label} value={(value as number | null) ?? null} onChange={onChange} min={f.min} max={f.max} /></div>;
          case 'chips': {
            const arr = (value as string[]) ?? [];
            return (
              <div id={p.id} className="flex flex-wrap gap-2">
                {f.options.map((o) => <Chip key={o} selected={arr.includes(o)} onClick={() => onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o])}>{pretty(o)}</Chip>)}
              </div>
            );
          }
          case 'list':
            return <Input {...p} placeholder={f.placeholder} value={((value as string[]) ?? []).join(', ')} onChange={(e) => onChange(e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />;
          case 'reference':
            return (
              <Select {...p} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
                <option value="">{f.optional ? '—' : 'Choose…'}</option>
                {(refQuery.data ?? []).map((r) => <option key={String(r.id)} value={String(r.id)}>{f.display(r)}</option>)}
              </Select>
            );
          default:
            return <Input {...p} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
        }
      }}
    </Field>
  );
}

function HistoryDialog({ path, id, open, onOpenChange }: { path: string; id: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useQuery({ queryKey: ['history', path, id], queryFn: () => api.get<AuditHistoryItem[]>(`${path}/${id}/history`), enabled: open });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Correction history" description="Every change to this record. Values are never stored in the history — only which fields changed.">
      {q.isPending ? <LoadingState rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <ol className="space-y-3">
          {q.data.map((h) => (
            <li key={h.id} className="rounded-xl border border-line bg-white p-3 text-sm">
              <p className="font-medium">{pretty(h.action.split('.').pop())}</p>
              <p className="text-muted">{formatInstant(h.createdAt)}{h.changedFields.length ? ` · ${h.changedFields.map(pretty).join(', ')}` : ''}</p>
            </li>
          ))}
        </ol>
      )}
    </Dialog>
  );
}

/** List + create + edit + delete + history for one resource, with every data state (§13.1). */
export function RecordWorkspace({ cfg, intro, addLabel }: { cfg: RecordConfig; intro?: ReactNode; addLabel?: string }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<(Values & { id: string; version: number }) | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const invalidate = useInvalidateRecords();
  const q = useInfiniteQuery({
    queryKey: ['records', cfg.path],
    queryFn: ({ pageParam }) => api.page<Values & { id: string; version: number }>(cfg.path, { query: { limit: 30, cursor: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: CursorPage<unknown>) => last.meta.nextCursor ?? undefined,
  });
  const rows = useMemo(() => q.data?.pages.flatMap((p) => p.data) ?? [], [q.data]);
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`${cfg.path}/${id}`),
    onSuccess: async (_r, id) => {
      setDeleting(null);
      toast.success('Deleted. You can restore it from Recently deleted for 30 days.', {
        action: { label: 'Undo', onClick: () => void undoDelete(id).then(async (ok) => { if (ok) { toast.success('Restored'); await invalidate(); } else toast.error('This entry can no longer be restored.'); }).catch((e) => toast.error(errorMessage(e))) },
      });
      await invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const dateField = cfg.dateField === undefined ? 'localDate' : cfg.dateField;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-[15px] text-muted">{intro}</div>
        <Button onClick={() => setCreating(true)} className="shrink-0">
          <Plus className="h-4 w-4" aria-hidden /> {addLabel ?? `Add ${cfg.noun.toLowerCase()}`}
        </Button>
      </div>
      {q.isPending ? (
        <LoadingState />
      ) : q.isError && !rows.length ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title={`No ${cfg.noun.toLowerCase()} entries yet`} body={cfg.emptyBody ?? 'Add your first entry. You can backdate, edit or delete it at any time.'} action={<Button onClick={() => setCreating(true)}>Add {cfg.noun.toLowerCase()}</Button>} />
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.id}>
              <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{cfg.title(r)}</p>
                    {r.version > 1 && <Badge>Edited</Badge>}
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    {dateField && r[dateField] ? formatLocalDate(String(r[dateField])) : null}
                    {r.time ? ` · ${String(r.time)}` : ''}
                    {cfg.detail ? <> · {cfg.detail(r)}</> : null}
                  </p>
                  {typeof r.notes === 'string' && r.notes && <p className="mt-1.5 line-clamp-2 text-sm text-charcoal/80">{r.notes}</p>}
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="Correction history" onClick={() => setHistory(r.id)}><History className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => setDeleting(r.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="text-center">
          <Button variant="outline" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>Load more</Button>
        </div>
      )}
      <Dialog open={creating} onOpenChange={setCreating} title={`Add ${cfg.noun.toLowerCase()}`} wide>
        {creating && <RecordForm cfg={cfg} onSaved={() => setCreating(false)} onCancel={() => setCreating(false)} />}
      </Dialog>
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} title={`Edit ${cfg.noun.toLowerCase()}`} wide>
        {editing && <RecordForm cfg={cfg} row={editing} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />}
      </Dialog>
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} title="Delete this entry?" body="This removes it from your timeline and reports. The deletion is recorded in your audit history." confirmLabel="Delete" danger loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting)} />
      {history && <HistoryDialog path={cfg.path} id={history} open onOpenChange={(o) => !o && setHistory(null)} />}
    </div>
  );
}
