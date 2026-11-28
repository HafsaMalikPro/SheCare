'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Card, CardTitle, Field, Input, Textarea } from '@/components/ui/primitives';
import { Notice, PageHeader, QueryView } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, pretty } from '@/lib/utils';

interface Data { exports: { id: string; userId: string; status: string; requestedAt: string; completedAt: string | null; attempts: number; error: string | null }[]; deletions: { id: string; userId: string | null; subjectRef: string; status: string; requestedAt: string; scheduledPurgeAt: string; completedAt: string | null; completionRecord: unknown; error: string | null }[] }

export default function PrivacyRequestsPage() {
  const q = useQuery({ queryKey: ['admin-privacy'], queryFn: () => api.get<Data>('/admin/privacy-requests') });
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const access = useMutation({ mutationFn: () => api.post<{ counts: Record<string, number> }>(`/admin/privacy-requests/users/${userId}/access`, { reason }), onError: (e) => toast.error(errorMessage(e)) });
  return (
    <>
      <PageHeader title="Privacy requests" description="Exports and deletions with their status and completion records." />
      <QueryView query={q}>
        {(d) => (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card><CardTitle>Exports</CardTitle><ul className="space-y-2 text-sm">{d.exports.map((e) => <li key={e.id} className="rounded-xl border border-line p-3"><Badge>{pretty(e.status)}</Badge> <span className="font-mono text-xs">{e.userId.slice(0, 8)}</span> · {formatInstant(e.requestedAt)} · attempts {e.attempts}{e.error && <p className="text-danger">{e.error}</p>}</li>)}</ul></Card>
            <Card><CardTitle>Deletions</CardTitle><ul className="space-y-2 text-sm">{d.deletions.map((x) => <li key={x.id} className="rounded-xl border border-line p-3"><Badge>{pretty(x.status)}</Badge> <span className="font-mono text-xs">{x.userId?.slice(0, 8) ?? `ref ${x.subjectRef.slice(0, 8)}`}</span> · purge {formatInstant(x.scheduledPurgeAt)}{x.completedAt && <> · completed {formatInstant(x.completedAt)}</>}{x.completionRecord ? <pre className="mt-1 overflow-x-auto text-xs text-muted">{JSON.stringify(x.completionRecord)}</pre> : null}</li>)}</ul></Card>
          </div>
        )}
      </QueryView>
      <Card className="mt-6 max-w-2xl">
        <CardTitle>Scoped access for a request</CardTitle>
        <Notice tone="caution">Shows record counts only. The reason is recorded and shown to the user in their Privacy Center.</Notice>
        <div className="mt-4 space-y-3">
          <Field label="User ID">{(p) => <Input {...p} value={userId} onChange={(e) => setUserId(e.target.value.trim())} />}</Field>
          <Field label="Reason (ticket or request reference)">{(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <Button onClick={() => access.mutate()} disabled={!userId || reason.length < 10} loading={access.isPending}>Record access and view counts</Button>
          {access.data && <ul className="mt-3 grid grid-cols-2 gap-1 text-sm">{Object.entries(access.data.counts).map(([k, v]) => <li key={k}>{k}: <strong>{v}</strong></li>)}</ul>}
        </div>
      </Card>
    </>
  );
}
