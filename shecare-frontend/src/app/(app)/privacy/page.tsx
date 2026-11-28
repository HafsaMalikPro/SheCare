'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Laptop, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { RECORD_TYPE_LABELS, type ConsentHistoryItem, type ConsentState, type PrivacyRequest, type RecordType, type SessionInfo } from 'shecare-shared';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Button, Card, CardTitle, Field, Input, Switch } from '@/components/ui/primitives';
import { ErrorState, LoadingState, PageHeader, QueryView } from '@/components/ui/states';
import { Tabs } from '@/components/ui/tabs';
import { Sessions } from '@/features/account/sessions';
import { api, errorMessage } from '@/lib/api';
import { bytes, formatInstant, pretty, relativeTime } from '@/lib/utils';

function Consents() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['consents'], queryFn: () => api.get<{ current: ConsentState[]; history: ConsentHistoryItem[] }>('/privacy/consents') });
  const change = useMutation({ mutationFn: (c: { purpose: string; granted: boolean }) => api.post('/privacy/consents', { changes: [c] }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['consents'] }); toast.success('Your choice was recorded'); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <QueryView query={q}>
      {(d) => (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-3">
            {d.current.map((c) => (
              <Card key={c.purpose} className="flex items-start justify-between gap-4 p-5">
                <div>
                  <p className="font-medium">{c.title} {c.required && <Badge tone="sage">Required</Badge>}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{c.description}</p>
                  <p className="mt-2 text-xs text-muted">Version {c.version}{c.recordedAt ? ` · last changed ${formatInstant(c.recordedAt)}` : ' · not chosen yet'}</p>
                </div>
                <Switch label={c.title} checked={c.granted} disabled={c.required || change.isPending} onCheckedChange={(v) => change.mutate({ purpose: c.purpose, granted: v })} />
              </Card>
            ))}
          </div>
          <Card>
            <CardTitle>Consent history</CardTitle>
            <ol className="space-y-2 text-sm">{d.history.slice(0, 30).map((h) => <li key={h.id} className="flex justify-between gap-3 border-b border-line/60 pb-2"><span>{pretty(h.purpose)} <span className={h.granted ? 'text-sage-700' : 'text-danger'}>{h.granted ? 'granted' : 'withdrawn'}</span> (v{h.version})</span><span className="shrink-0 text-muted">{formatInstant(h.recordedAt, undefined, { dateStyle: 'medium' })}</span></li>)}</ol>
          </Card>
        </div>
      )}
    </QueryView>
  );
}

function Requests() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['privacy-requests'], queryFn: () => api.get<PrivacyRequest[]>('/privacy/requests'), refetchInterval: (query) => ((query.state.data ?? []).some((r) => r.status === 'requested' || r.status === 'processing') ? 4000 : false) });
  const exp = useMutation({ mutationFn: () => api.post('/privacy/export'), onSuccess: () => { toast.success('Export requested. We’ll email you when it’s ready.'); qc.invalidateQueries({ queryKey: ['privacy-requests'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const download = useMutation({ mutationFn: (id: string) => api.get<{ url: string }>(`/privacy/requests/${id}/download-url`), onSuccess: (r) => { window.location.assign(r.url); qc.invalidateQueries({ queryKey: ['privacy-requests'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const [delOpen, setDelOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const del = useMutation({ mutationFn: () => api.post('/privacy/delete', { password: pw, confirmText: confirm }), onSuccess: () => { setDelOpen(false); setPw(''); setConfirm(''); qc.invalidateQueries(); toast.success('Deletion scheduled. You can cancel during the grace period.'); }, onError: (e) => toast.error(errorMessage(e)) });
  const cancel = useMutation({ mutationFn: () => api.post('/privacy/delete/cancel'), onSuccess: () => { qc.invalidateQueries(); toast.success('Deletion cancelled'); }, onError: (e) => toast.error(errorMessage(e)) });
  const tone = (s: string) => (s === 'ready' || s === 'completed' ? 'sage' : s === 'failed' ? 'danger' : s === 'expired' || s === 'cancelled' ? 'neutral' : 'amber');
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardTitle>Export everything</CardTitle>
        <p className="text-sm leading-relaxed text-muted">A zip with all your data as JSON, your timeline as CSV, your documents and a plain-language summary. Free, always. The download link works for 7 days.</p>
        <Button className="mt-4" onClick={() => exp.mutate()} loading={exp.isPending}><Download className="h-4 w-4" /> Request my data</Button>
      </Card>
      <Card className="border-red-200">
        <CardTitle>Delete my account</CardTitle>
        <p className="text-sm leading-relaxed text-muted">Permanently deletes your account, every record, document and session after a short grace period, during which you can cancel. A de-identified completion record is kept to prove it was done.</p>
        <Button variant="danger" className="mt-4" onClick={() => setDelOpen(true)}><Trash2 className="h-4 w-4" /> Delete account</Button>
      </Card>
      <Card className="lg:col-span-2">
        <CardTitle>Request status</CardTitle>
        {q.isPending ? <LoadingState rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data.length === 0 ? <p className="text-sm text-muted">No requests yet.</p> : (
          <ul className="divide-y divide-line/70">
            {q.data.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{r.type === 'export' ? 'Data export' : 'Account deletion'} <Badge tone={tone(r.status) as never}>{pretty(r.status)}</Badge></p>
                  <p className="text-sm text-muted">Requested {formatInstant(r.requestedAt)}{r.sizeBytes ? ` · ${bytes(r.sizeBytes)}` : ''}{r.expiresAt && r.status !== 'expired' ? ` · available until ${formatInstant(r.expiresAt, undefined, { dateStyle: 'medium' })}` : ''}{r.scheduledPurgeAt && r.status === 'confirmed' ? ` · deletes on ${formatInstant(r.scheduledPurgeAt, undefined, { dateStyle: 'medium' })}` : ''}</p>
                </div>
                {r.type === 'export' && (r.status === 'ready' || r.status === 'downloaded') && <Button size="sm" onClick={() => download.mutate(r.id)} loading={download.isPending}><Download className="h-4 w-4" /> Download</Button>}
                {r.type === 'deletion' && r.status === 'confirmed' && <Button size="sm" variant="outline" onClick={() => cancel.mutate()} loading={cancel.isPending}>Cancel deletion</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Dialog open={delOpen} onOpenChange={setDelOpen} title="Delete your account?" description="Consider exporting your data first." footer={<><Button variant="outline" onClick={() => setDelOpen(false)}>Keep my account</Button><Button variant="danger" disabled={!pw || confirm !== 'DELETE'} loading={del.isPending} onClick={() => del.mutate()}>Schedule deletion</Button></>}>
        <div className="space-y-4">
          <Field label="Your password">{(p) => <Input {...p} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />}</Field>
          <Field label="Type DELETE to confirm">{(p) => <Input {...p} value={confirm} onChange={(e) => setConfirm(e.target.value)} />}</Field>
        </div>
      </Dialog>
    </div>
  );
}

function DataMap() {
  const q = useQuery({ queryKey: ['data-map'], queryFn: () => api.get<{ categories: { name: string; examples: string; purpose: string; storage: string; retention: string }[]; neverDone: string[]; subprocessors: { name: string; purpose: string; region: string }[]; deletion: { graceDays: number; note: string } }>('/privacy/data-map') });
  const access = useQuery({ queryKey: ['access-events'], queryFn: () => api.get<{ id: string; actorRole: string; reason: string; resourceType: string; createdAt: string }[]>('/privacy/access-events') });
  return (
    <QueryView query={q}>
      {(d) => (
        <div className="space-y-6">
          <Card>
            <CardTitle>What we never do</CardTitle>
            <ul className="list-disc space-y-1 ps-5 text-[15px]">{d.neverDone.map((n) => <li key={n}>{n}</li>)}</ul>
          </Card>
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <caption className="sr-only">What SheCare stores and why</caption>
              <thead className="bg-sand/70"><tr>{['Data', 'Examples', 'Why', 'Where', 'How long'].map((h) => <th key={h} scope="col" className="p-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody>{d.categories.map((c) => <tr key={c.name} className="border-t border-line/70 align-top"><th scope="row" className="p-3 font-medium">{c.name}</th><td className="p-3 text-muted">{c.examples}</td><td className="p-3">{c.purpose}</td><td className="p-3 text-muted">{c.storage}</td><td className="p-3 text-muted">{c.retention}</td></tr>)}</tbody>
            </table>
          </div>
          <Card>
            <CardTitle>Subprocessors</CardTitle>
            <ul className="space-y-2 text-sm">{d.subprocessors.map((s) => <li key={s.name}><strong>{s.name}</strong> — {s.purpose} <span className="text-muted">({s.region})</span></li>)}</ul>
          </Card>
          <Card>
            <CardTitle>Staff access to your account</CardTitle>
            {access.data?.length ? <ul className="space-y-2 text-sm">{access.data.map((a) => <li key={a.id}>{formatInstant(a.createdAt)} — {pretty(a.actorRole)}: “{a.reason}” ({pretty(a.resourceType)})</li>)}</ul> : <p className="text-sm text-muted">No staff member has accessed your account data. Any access within a privacy request would be listed here.</p>}
          </Card>
        </div>
      )}
    </QueryView>
  );
}

interface TrashItem { id: string; resourceType: string; resourceId: string; label: string; deletedAt: string; expiresAt: string }

/** Recently deleted (UC-03): nothing you delete disappears silently — restore within 30 days or remove it now. */
function RecentlyDeleted() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['trash'], queryFn: () => api.get<TrashItem[]>('/trash') });
  const after = () => ['trash', 'timeline', 'records', 'period-entries', 'symptoms', 'calendar', 'prediction', 'insights', 'cycles'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const restore = useMutation({ mutationFn: (id: string) => api.post(`/trash/${id}/restore`), onSuccess: () => { toast.success('Restored to your records'); after(); }, onError: (e) => toast.error(errorMessage(e)) });
  const purge = useMutation({ mutationFn: (id: string) => api.delete(`/trash/${id}`), onSuccess: () => { toast.success('Permanently deleted'); after(); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <Card>
      <CardTitle>Recently deleted</CardTitle>
      <p className="mb-4 text-sm text-muted">Entries you delete are kept here for 30 days so a mistake never costs you your history. After that they are removed permanently. Deleting your account removes these too.</p>
      <QueryView query={q} empty={(d) => (d.length ? null : <p className="text-sm text-muted">Nothing deleted in the last 30 days.</p>)}>
        {(items) => (
          <ul className="divide-y divide-line/70">
            {items.map((i) => (
              <li key={i.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{i.label}</p>
                  <p className="text-sm text-muted">{RECORD_TYPE_LABELS[i.resourceType as RecordType] ?? pretty(i.resourceType)} · deleted {formatInstant(i.deletedAt, undefined, { dateStyle: 'medium' })} · restorable until {formatInstant(i.expiresAt, undefined, { dateStyle: 'medium' })}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => restore.mutate(i.id)} loading={restore.isPending && restore.variables === i.id}>Restore</Button>
                  <Button size="sm" variant="ghost" onClick={() => purge.mutate(i.id)} loading={purge.isPending && purge.variables === i.id}>Delete now</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </Card>
  );
}

export default function PrivacyPage() {
  return (
    <>
      <PageHeader eyebrow="Privacy Control Center" title="Your data, your choices" description="Consent, sessions, export and deletion in one place. None of this is ever behind a subscription." />
      <Tabs urlParam="tab" tabs={[
        { value: 'consent', label: 'Consent', content: <Consents /> },
        { value: 'requests', label: 'Export & deletion', content: <Requests /> },
        { value: 'deleted', label: 'Recently deleted', content: <RecentlyDeleted /> },
        { value: 'sessions', label: 'Devices', content: <Sessions /> },
        { value: 'map', label: 'Data map', content: <DataMap /> },
      ]} />
    </>
  );
}
