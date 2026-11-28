'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { use, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { toast } from 'sonner';
import { Badge, Button, Card, CardTitle, Chip, Field, Input, Textarea } from '@/components/ui/primitives';
import { ErrorState, LoadingState, Notice, PageHeader } from '@/components/ui/states';
import { useMe } from '@/hooks/use-me';
import { useSyncedState } from '@/hooks/use-synced-state';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, pretty } from '@/lib/utils';

interface Source { id: string; title: string; publisher: string; url: string }
interface Version { id: string; versionNumber: number; title: string; summary: string; body: string; status: string; authorId: string; reviewIntervalDays: number; approvedAt: string | null; reviewerName: string | null; reviewerCredentials: string | null; publishedAt: string | null; reviews: { id: string; decision: string; comments: string | null; credentials: string; reviewedAt: string }[]; sources: { source: Source }[] }
interface Article { id: string; slug: string; kind: string; status: string; category: { name: string }; versions: Version[] }

function SourcesPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin-sources'], queryFn: () => api.get<Source[]>('/admin/sources') });
  const [v, setV] = useState({ title: '', publisher: '', url: '' });
  const add = useMutation({ mutationFn: () => api.post<Source>('/admin/sources', v), onSuccess: (s) => { qc.invalidateQueries({ queryKey: ['admin-sources'] }); onChange([...selected, s.id]); setV({ title: '', publisher: '', url: '' }); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <div className="space-y-3">
      <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">{(q.data ?? []).map((s) => <Chip key={s.id} selected={selected.includes(s.id)} onClick={() => onChange(selected.includes(s.id) ? selected.filter((x) => x !== s.id) : [...selected, s.id])}>{s.publisher}: {s.title}</Chip>)}</div>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]"><Input aria-label="Source title" placeholder="Title" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /><Input aria-label="Publisher" placeholder="Publisher" value={v.publisher} onChange={(e) => setV({ ...v, publisher: e.target.value })} /><Input aria-label="HTTPS URL" placeholder="https://…" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} /><Button variant="outline" onClick={() => add.mutate()} disabled={!v.title || !v.publisher || !v.url}>Add source</Button></div>
    </div>
  );
}

export default function ArticleEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();
  const me = useMe();
  const perms = new Set(me.data?.permissions ?? []);
  const q = useQuery({ queryKey: ['admin-article', id], queryFn: () => api.get<Article>(`/admin/content/${id}`) });
  const reviewer = useQuery({ queryKey: ['reviewer-profile'], queryFn: () => api.get<{ displayName: string; credentials: string } | null>('/admin/reviewer-profile'), enabled: perms.has('content.review') });
  const latest = q.data?.versions[0];
  const editable = latest && ['draft', 'changes_requested'].includes(latest.status);
  const [form, setForm] = useSyncedState(editable ? latest : null, (l) => (l ? { title: l.title, summary: l.summary, body: l.body, sourceIds: l.sources.map((s) => s.source.id), reviewIntervalDays: l.reviewIntervalDays } : { title: '', summary: '', body: '', sourceIds: [] as string[], reviewIntervalDays: 365 }));
  const [comments, setComments] = useState('');
  const [rp, setRp] = useSyncedState(reviewer.data, (r) => r ?? { displayName: '', credentials: '' });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['admin-article', id] }); qc.invalidateQueries({ queryKey: ['admin-content'] }); };
  const act = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: () => { refresh(); toast.success('Done'); }, onError: (e) => toast.error(errorMessage(e)) });
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const a = q.data;
  const isAuthor = latest?.authorId === me.data?.id;
  return (
    <>
      <Link href="/admin/content" className="text-sm text-sage-700 underline">← All content</Link>
      <div className="mt-3"><PageHeader title={latest?.title ?? a.slug} description={<>/{a.slug} · {a.category.name} · {pretty(a.kind)} · <Badge>{pretty(a.status)}</Badge></>} actions={perms.has('content.publish') && a.status !== 'archived' ? <Button variant="ghost" onClick={() => act.mutate(() => api.post(`/admin/content/${id}/archive`))}>Archive</Button> : undefined} /></div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {(!latest || !editable) && perms.has('content.draft') && !(latest && ['in_review', 'approved'].includes(latest.status)) && (
            <Button onClick={() => act.mutate(() => api.post(`/admin/content/${id}/versions`, { title: latest?.title ?? 'Untitled', summary: latest?.summary ?? 'Summary', body: latest?.body ?? 'Write the article here.', sourceIds: latest?.sources.map((s) => s.source.id) ?? [] }))}>{latest ? 'Start a new version' : 'Create first draft'}</Button>
          )}
          {editable && (
            <Card>
              <CardTitle>Edit v{latest.versionNumber} <Badge>{pretty(latest.status)}</Badge></CardTitle>
              <div className="space-y-4">
                <Field label="Title">{(p) => <Input {...p} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />}</Field>
                <Field label="Summary">{(p) => <Textarea {...p} rows={2} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />}</Field>
                <Field label="Body (Markdown, no raw HTML)">{(p) => <Textarea {...p} rows={14} className="font-mono text-sm" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />}</Field>
                <Field label="Re-review interval (days)">{(p) => <Input {...p} type="number" min={30} max={730} value={form.reviewIntervalDays} onChange={(e) => setForm({ ...form, reviewIntervalDays: Number(e.target.value) })} />}</Field>
                <div><p className="mb-2 text-sm font-medium">Sources (at least one before review)</p><SourcesPicker selected={form.sourceIds} onChange={(ids) => setForm({ ...form, sourceIds: ids })} /></div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => act.mutate(() => api.put(`/admin/content/versions/${latest.id}`, form))} loading={act.isPending}>Save draft</Button>
                  <Button onClick={() => act.mutate(async () => { await api.put(`/admin/content/versions/${latest.id}`, form); await api.post(`/admin/content/versions/${latest.id}/submit`); })} loading={act.isPending}>Submit for clinical review</Button>
                </div>
              </div>
            </Card>
          )}
          {latest && latest.status === 'in_review' && perms.has('content.review') && (
            <Card>
              <CardTitle>Clinical review of v{latest.versionNumber}</CardTitle>
              {isAuthor ? <Notice tone="caution">You wrote this version, so another reviewer must review it.</Notice> : !reviewer.data ? <Notice tone="caution">Record your name and credentials (right) before reviewing.</Notice> : (
                <div className="space-y-3">
                  <Field label="Comments" optional>{(p) => <Textarea {...p} value={comments} onChange={(e) => setComments(e.target.value)} />}</Field>
                  <div className="flex gap-2"><Button onClick={() => act.mutate(() => api.post(`/admin/content/versions/${latest.id}/reviews`, { decision: 'approved', comments: comments || null }))}>Approve</Button><Button variant="outline" onClick={() => act.mutate(() => api.post(`/admin/content/versions/${latest.id}/reviews`, { decision: 'changes_requested', comments: comments || null }))}>Request changes</Button></div>
                </div>
              )}
            </Card>
          )}
          {latest && latest.status === 'approved' && perms.has('content.publish') && (
            <Card><CardTitle>Approved by {latest.reviewerName} ({latest.reviewerCredentials})</CardTitle><Button onClick={() => act.mutate(() => api.post(`/admin/content/versions/${latest.id}/publish`))}>Publish v{latest.versionNumber}</Button><p className="mt-2 text-xs text-muted">Published versions are immutable. Corrections require a new reviewed version.</p></Card>
          )}
          {latest && <Card><CardTitle>Preview of v{latest.versionNumber}</CardTitle><h2 className="text-2xl font-semibold">{latest.title}</h2><p className="mt-1 text-muted">{latest.summary}</p><div className="prose-sc mt-4"><ReactMarkdown>{latest.body}</ReactMarkdown></div></Card>}
        </div>
        <div className="space-y-6">
          {perms.has('content.review') && (
            <Card>
              <CardTitle>Your reviewer profile</CardTitle>
              <div className="space-y-3">
                <Field label="Name shown on articles">{(p) => <Input {...p} value={rp.displayName} onChange={(e) => setRp({ ...rp, displayName: e.target.value })} />}</Field>
                <Field label="Credentials">{(p) => <Input {...p} value={rp.credentials} onChange={(e) => setRp({ ...rp, credentials: e.target.value })} />}</Field>
                <Button variant="outline" onClick={() => act.mutate(async () => { await api.put('/admin/reviewer-profile', rp); await reviewer.refetch(); })}>Save profile</Button>
              </div>
            </Card>
          )}
          <Card>
            <CardTitle>Version history</CardTitle>
            <ol className="space-y-3 text-sm">{a.versions.map((v) => <li key={v.id} className="rounded-xl border border-line p-3"><p className="font-medium">v{v.versionNumber} · {pretty(v.status)}</p>{v.publishedAt && <p className="text-muted">Published {formatInstant(v.publishedAt)}</p>}{v.reviews.map((r) => <p key={r.id} className="mt-1 text-muted">{pretty(r.decision)} by {r.credentials} · {formatInstant(r.reviewedAt)}{r.comments ? ` — “${r.comments}”` : ''}</p>)}</li>)}</ol>
          </Card>
        </div>
      </div>
    </>
  );
}
