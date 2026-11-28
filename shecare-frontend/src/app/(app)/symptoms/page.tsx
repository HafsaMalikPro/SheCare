'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Pencil, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { SYMPTOM_CATEGORIES, type SymptomLogDto } from 'shecare-shared';
import { ModuleGate } from '@/components/layout/app-shell';
import { SymptomQuickLog, useInvalidateRecords, useSymptomCatalog } from '@/components/layout/quick-log';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Badge, Button, Card, CardTitle, Chip, Field, Input, ScalePicker, Select, Textarea } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { useMe } from '@/hooks/use-me';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatInstant, formatLocalDate, pretty, todayLocal } from '@/lib/utils';
import { undoDelete } from '@/lib/undo-delete';

function EditSymptom({ s, onDone, tz }: { s: SymptomLogDto; onDone: () => void; tz: string }) {
  const [date, setDate] = useState(s.localDate);
  const [severity, setSeverity] = useState<number | null>(s.severity);
  const [notes, setNotes] = useState(s.notes ?? '');
  const invalidate = useInvalidateRecords();
  const save = useMutation({ mutationFn: () => api.patch(`/symptoms/${s.id}`, { version: s.version, localDate: date, severity, notes: notes || null }), onSuccess: async () => { toast.success('Saved'); await invalidate(); onDone(); }, onError: (e) => toast.error(e instanceof ApiError && e.code === 'VERSION_CONFLICT' ? 'Changed elsewhere — reopen to see the latest version.' : errorMessage(e)) });
  return (
    <div className="space-y-4">
      <Field label="Date">{(p) => <Input {...p} type="date" max={todayLocal(tz)} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      <div><p className="mb-2 text-sm font-medium">Severity</p><ScalePicker name="Severity" value={severity} onChange={setSeverity} /></div>
      <Field label="Notes" optional>{(p) => <Textarea {...p} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      <div className="flex justify-end"><Button onClick={() => save.mutate()} loading={save.isPending}>Save changes</Button></div>
    </div>
  );
}

function History() {
  const me = useMe();
  const q = useInfiniteQuery({ queryKey: ['symptoms'], queryFn: ({ pageParam }) => api.page<SymptomLogDto>('/symptoms', { query: { limit: 30, cursor: pageParam } }), initialPageParam: undefined as string | undefined, getNextPageParam: (l) => l.meta.nextCursor ?? undefined });
  const [editing, setEditing] = useState<SymptomLogDto | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const invalidate = useInvalidateRecords();
  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/symptoms/${id}`),
    onSuccess: async (_r, id) => {
      setDeleting(null);
      toast.success('Deleted. You can restore it from Recently deleted for 30 days.', { action: { label: 'Undo', onClick: () => void undoDelete(id).then(async (ok) => { if (ok) { toast.success('Restored'); await invalidate(); } else toast.error('This entry can no longer be restored.'); }).catch((e) => toast.error(errorMessage(e))) } });
      await invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!rows.length) return <EmptyState title="No symptoms logged yet" body="Use the Log tab — one tap per symptom. Severity and notes are optional." />;
  return (
    <div className="space-y-2.5">
      {rows.map((s) => (
        <Card key={s.id} className="flex items-center justify-between gap-3 p-4">
          <div>
            <div className="flex flex-wrap items-center gap-2"><p className="font-medium">{s.name}</p>{s.severity && <Badge tone="blush">{s.severity}/5</Badge>}{s.version > 1 && <Badge>Edited</Badge>}</div>
            <p className="text-sm text-muted">{formatLocalDate(s.localDate)}{s.occurredAt ? ` · ${formatInstant(s.occurredAt, me.data?.profile.timezone, { timeStyle: 'short' })}` : ''}</p>
            {s.notes && <p className="mt-1 text-sm">{s.notes}</p>}
          </div>
          <div className="flex gap-1">
            <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setEditing(s)}><Pencil className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => setDeleting(s.id)}><Trash2 className="h-4 w-4" /></Button>
          </div>
        </Card>
      ))}
      {q.hasNextPage && <div className="text-center"><Button variant="outline" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>Load more</Button></div>}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} title={editing?.name ?? 'Edit'}>{editing && <EditSymptom s={editing} tz={me.data?.profile.timezone ?? 'UTC'} onDone={() => setEditing(null)} />}</Dialog>
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} title="Delete this entry?" body="It will be removed from your timeline and reports." confirmLabel="Delete" danger loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting)} />
    </div>
  );
}

function Manage() {
  const qc = useQueryClient();
  const { defs, custom, favs } = useSymptomCatalog();
  const templates = useQuery({ queryKey: ['symptom-templates'], queryFn: () => api.get<{ id: string; name: string; items: { name: string }[] }[]>('/symptom-templates') });
  const [name, setName] = useState('');
  const [category, setCategory] = useState('other');
  const [tplName, setTplName] = useState('');
  const [tplPicks, setTplPicks] = useState<string[]>([]);
  const refresh = () => ['custom-symptoms', 'symptom-favourites', 'symptom-templates'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const add = useMutation({ mutationFn: () => api.post('/custom-symptoms', { name, category }), onSuccess: () => { setName(''); refresh(); toast.success('Custom symptom added'); }, onError: (e) => toast.error(errorMessage(e)) });
  const archive = useMutation({ mutationFn: (id: string) => api.delete<{ archived: boolean }>(`/custom-symptoms/${id}`), onSuccess: (r) => { refresh(); toast.success(r.archived ? 'Archived — past entries are kept' : 'Removed'); } });
  const fav = useMutation({ mutationFn: (b: { symptomDefinitionId?: string; customSymptomId?: string }) => api.post('/symptom-favourites', b), onSuccess: refresh });
  const unfav = useMutation({ mutationFn: (id: string) => api.delete(`/symptom-favourites/${id}`), onSuccess: refresh });
  const tpl = useMutation({ mutationFn: () => api.post('/symptom-templates', { name: tplName, items: tplPicks.map((k) => (k.startsWith('c:') ? { customSymptomId: k.slice(2) } : { symptomDefinitionId: k })) }), onSuccess: () => { setTplName(''); setTplPicks([]); refresh(); toast.success('Template saved'); }, onError: (e) => toast.error(errorMessage(e)) });
  const delTpl = useMutation({ mutationFn: (id: string) => api.delete(`/symptom-templates/${id}`), onSuccess: refresh });
  const favKey = new Map((favs.data ?? []).map((f) => [f.symptomDefinitionId ?? `c:${f.customSymptomId}`, f.id]));
  const options = [...(custom.data ?? []).filter((c) => !c.archivedAt).map((c) => ({ key: `c:${c.id}`, name: c.name })), ...(defs.data ?? []).map((d) => ({ key: d.id, name: d.name }))];
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardTitle>Your own symptoms</CardTitle>
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
          <Input aria-label="Symptom name" placeholder="e.g. Jaw tension" value={name} onChange={(e) => setName(e.target.value)} />
          <Select aria-label="Category" className="sm:w-44" value={category} onChange={(e) => setCategory(e.target.value)}>{SYMPTOM_CATEGORIES.map((c) => <option key={c} value={c}>{pretty(c)}</option>)}</Select>
          <Button type="submit" loading={add.isPending}>Add</Button>
        </form>
        <ul className="mt-4 space-y-1.5">
          {(custom.data ?? []).map((c) => (
            <li key={c.id} className="flex items-center justify-between rounded-xl bg-sand/60 px-3 py-2 text-sm">
              <span>{c.name} {c.archivedAt && <Badge>Archived</Badge>}</span>
              {!c.archivedAt && <Button variant="ghost" size="sm" onClick={() => archive.mutate(c.id)}><Archive className="h-4 w-4" /> Remove</Button>}
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardTitle>Favourites</CardTitle>
        <p className="mb-3 text-sm text-muted">Favourites appear first in Quick log.</p>
        <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto">
          {options.map((o) => {
            const id = favKey.get(o.key);
            return <Chip key={o.key} selected={Boolean(id)} onClick={() => (id ? unfav.mutate(id) : fav.mutate(o.key.startsWith('c:') ? { customSymptomId: o.key.slice(2) } : { symptomDefinitionId: o.key }))}>{id && <Star className="h-3.5 w-3.5" aria-hidden />}{o.name}</Chip>;
          })}
        </div>
      </Card>
      <Card className="lg:col-span-2">
        <CardTitle>Templates</CardTitle>
        <p className="mb-3 text-sm text-muted">A template is a set of symptoms you often log together.</p>
        <div className="space-y-3">
          <Input aria-label="Template name" placeholder="Template name, e.g. Period day 1" value={tplName} onChange={(e) => setTplName(e.target.value)} />
          <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">{options.map((o) => <Chip key={o.key} selected={tplPicks.includes(o.key)} onClick={() => setTplPicks((s) => (s.includes(o.key) ? s.filter((x) => x !== o.key) : [...s, o.key]))}>{o.name}</Chip>)}</div>
          <Button disabled={!tplName.trim() || !tplPicks.length} onClick={() => tpl.mutate()} loading={tpl.isPending}>Save template</Button>
        </div>
        <ul className="mt-5 space-y-2">{(templates.data ?? []).map((t) => <li key={t.id} className="flex items-center justify-between rounded-xl border border-line p-3 text-sm"><span><strong>{t.name}</strong> — {t.items.map((i) => i.name).join(', ')}</span><Button variant="ghost" size="icon" aria-label={`Delete ${t.name}`} onClick={() => delTpl.mutate(t.id)}><Trash2 className="h-4 w-4" /></Button></li>)}</ul>
      </Card>
    </div>
  );
}

function TemplateLog({ tz }: { tz: string }) {
  const templates = useQuery({ queryKey: ['symptom-templates'], queryFn: () => api.get<{ id: string; name: string; items: { symptomDefinitionId: string | null; customSymptomId: string | null; name: string }[] }[]>('/symptom-templates') });
  const invalidate = useInvalidateRecords();
  const use = useMutation({ mutationFn: (t: { items: { symptomDefinitionId: string | null; customSymptomId: string | null }[] }) => api.post('/symptoms/batch', { localDate: todayLocal(tz), items: t.items.map((i) => ({ symptomDefinitionId: i.symptomDefinitionId, customSymptomId: i.customSymptomId })) }), onSuccess: async () => { toast.success('Logged from template'); await invalidate(); }, onError: (e) => toast.error(errorMessage(e)) });
  if (!templates.data?.length) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted">Log a template for today:</span>
      {templates.data.map((t) => <Button key={t.id} size="sm" variant="secondary" onClick={() => use.mutate(t)} loading={use.isPending}>{t.name}</Button>)}
    </div>
  );
}

export default function SymptomsPage() {
  const me = useMe();
  const tz = me.data?.profile.timezone ?? 'UTC';
  return (
    <ModuleGate module="symptoms" label="Symptoms">
      <PageHeader title="Symptoms" description="Only the date and the symptom are required. Log several a day, backdate, and add your own symptoms." />
      <Tabs urlParam="tab" tabs={[
        { value: 'log', label: 'Log', content: <Card className="max-w-3xl"><TemplateLog tz={tz} /><SymptomQuickLog tz={tz} /></Card> },
        { value: 'history', label: 'History', content: <History /> },
        { value: 'manage', label: 'Custom & favourites', content: <Manage /> },
      ]} />
    </ModuleGate>
  );
}
