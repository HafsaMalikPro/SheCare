'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Card, Chip, Select, Textarea } from '@/components/ui/primitives';
import { PageHeader, QueryView } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, pretty } from '@/lib/utils';

interface Ticket { id: string; subject: string; message: string; status: string; category: string; source: string; contactEmail: string | null; createdAt: string; replies: { id: string; authorType: string; body: string; createdAt: string }[] }

export default function SupportPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('open');
  const [reply, setReply] = useState<Record<string, string>>({});
  const q = useQuery({ queryKey: ['admin-tickets', status], queryFn: () => api.get<Ticket[]>('/admin/support/tickets', { query: { status: status || undefined } }) });
  const send = useMutation({ mutationFn: (id: string) => api.post(`/admin/support/tickets/${id}/replies`, { body: reply[id] }), onSuccess: (_r, id) => { setReply({ ...reply, [id]: '' }); qc.invalidateQueries({ queryKey: ['admin-tickets'] }); toast.success('Reply sent'); }, onError: (e) => toast.error(errorMessage(e)) });
  const setS = useMutation({ mutationFn: (v: { id: string; status: string }) => api.patch(`/admin/support/tickets/${v.id}`, { status: v.status }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-tickets'] }) });
  return (
    <>
      <PageHeader title="Support" description="Tickets and contact-form messages. You can see account details, not health records." />
      <div className="mb-4 flex gap-2">{['open', 'pending', 'resolved', 'closed', ''].map((s) => <Chip key={s || 'all'} selected={status === s} onClick={() => setStatus(s)}>{s ? pretty(s) : 'All'}</Chip>)}</div>
      <QueryView query={q}>
        {(rows) => (
          <div className="space-y-3">
            {rows.map((t) => (
              <Card key={t.id}>
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{t.subject} <Badge>{pretty(t.category)}</Badge> <Badge tone="neutral">{t.source}</Badge></p><Select aria-label="Status" className="h-9 w-36" value={t.status} onChange={(e) => setS.mutate({ id: t.id, status: e.target.value })}>{['open', 'pending', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</Select></div>
                <p className="text-xs text-muted">{t.contactEmail} · {formatInstant(t.createdAt)}</p>
                <p className="mt-2 text-sm whitespace-pre-wrap">{t.message}</p>
                {t.replies.map((r) => <p key={r.id} className="mt-2 rounded-lg bg-sand/70 p-2 text-sm"><strong>{r.authorType}:</strong> {r.body}</p>)}
                <div className="mt-3 flex gap-2"><Textarea aria-label="Reply" rows={2} value={reply[t.id] ?? ''} onChange={(e) => setReply({ ...reply, [t.id]: e.target.value })} /><Button onClick={() => send.mutate(t.id)} disabled={!reply[t.id]?.trim()}>Reply</Button></div>
              </Card>
            ))}
            {!rows.length && <p className="text-sm text-muted">No tickets.</p>}
          </div>
        )}
      </QueryView>
    </>
  );
}
