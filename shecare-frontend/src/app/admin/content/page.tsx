'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { CONTENT_KINDS } from 'shecare-shared';
import { Badge, Button, Card, CardTitle, Field, Input, Select } from '@/components/ui/primitives';
import { PageHeader, QueryView } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, pretty } from '@/lib/utils';

interface Row { id: string; slug: string; kind: string; status: string; category: string; latestVersion: { id: string; number: number; status: string; title: string } | null; publishedVersion: number | null; reviewDueAt: string | null; updatedAt: string }

export default function ContentPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const q = useQuery({ queryKey: ['admin-content'], queryFn: () => api.get<Row[]>('/admin/content') });
  const cats = useQuery({ queryKey: ['content-categories'], queryFn: () => api.get<{ id: string; name: string }[]>('/content/categories') });
  const [v, setV] = useState({ slug: '', categoryId: '', kind: 'article' });
  const create = useMutation({ mutationFn: () => api.post<{ id: string }>('/admin/content', v), onSuccess: (a) => { qc.invalidateQueries({ queryKey: ['admin-content'] }); router.push(`/admin/content/${a.id}`); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <>
      <PageHeader title="Content & clinical review" description="Draft → in review → approved by a clinical reviewer → published. Nothing unreviewed is ever published." />
      <Card className="mb-6">
        <CardTitle>New article</CardTitle>
        <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="URL slug">{(p) => <Input {...p} placeholder="cycle-length-basics" value={v.slug} onChange={(e) => setV({ ...v, slug: e.target.value.toLowerCase() })} />}</Field>
          <Field label="Category">{(p) => <Select {...p} value={v.categoryId} onChange={(e) => setV({ ...v, categoryId: e.target.value })}><option value="">Choose…</option>{(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
          <Field label="Kind">{(p) => <Select {...p} value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })}>{CONTENT_KINDS.map((k) => <option key={k} value={k}>{pretty(k)}</option>)}</Select>}</Field>
          <Button onClick={() => create.mutate()} disabled={!v.slug || !v.categoryId} loading={create.isPending}>Create</Button>
        </div>
      </Card>
      <QueryView query={q}>
        {(rows) => (
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full min-w-[760px] text-sm"><thead className="bg-sand/70 text-left"><tr>{['Article', 'Kind', 'Status', 'Latest version', 'Published', 'Re-review due', 'Updated'].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody>{rows.map((r) => <tr key={r.id} className="border-t border-line/70"><td className="p-3"><Link href={`/admin/content/${r.id}`} className="font-medium text-sage-700 underline">{r.latestVersion?.title ?? r.slug}</Link><br /><span className="text-xs text-muted">{r.category}</span></td><td className="p-3">{pretty(r.kind)}</td><td className="p-3"><Badge>{pretty(r.status)}</Badge></td><td className="p-3">{r.latestVersion ? `v${r.latestVersion.number} · ${pretty(r.latestVersion.status)}` : '—'}</td><td className="p-3">{r.publishedVersion ? `v${r.publishedVersion}` : '—'}</td><td className="p-3">{r.reviewDueAt ? formatInstant(r.reviewDueAt, undefined, { dateStyle: 'medium' }) : '—'}</td><td className="p-3">{formatInstant(r.updatedAt, undefined, { dateStyle: 'medium' })}</td></tr>)}</tbody></table>
          </div>
        )}
      </QueryView>
    </>
  );
}
