'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Card, CardTitle, Textarea } from '@/components/ui/primitives';
import { PageHeader, QueryView } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { formatInstant } from '@/lib/utils';

export default function AiPage() {
  const qc = useQueryClient();
  const gate = useQuery({ queryKey: ['ai-gate'], queryFn: () => api.get<{ ready: boolean; flagEnabled: boolean; checks: { key: string; label: string; ok: boolean }[] }>('/admin/ai/readiness') });
  const prompts = useQuery({ queryKey: ['ai-prompts'], queryFn: () => api.get<{ id: string; version: number; systemPrompt: string; active: boolean; createdAt: string }[]>('/admin/ai/prompts') });
  const [text, setText] = useState('');
  const create = useMutation({ mutationFn: () => api.post('/admin/ai/prompts', { systemPrompt: text }), onSuccess: () => { setText(''); qc.invalidateQueries({ queryKey: ['ai-prompts'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const activate = useMutation({ mutationFn: (id: string) => api.post(`/admin/ai/prompts/${id}/activate`), onSuccess: () => { qc.invalidateQueries({ queryKey: ['ai-prompts'] }); qc.invalidateQueries({ queryKey: ['ai-gate'] }); } });
  return (
    <>
      <PageHeader title="AI readiness gate" description="The education assistant stays off until every check passes (§19.3). Enabling happens in Feature flags." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Checks</CardTitle>
          <QueryView query={gate}>{(g) => <><ul className="space-y-2">{g.checks.map((c) => <li key={c.key} className="flex items-start gap-2 text-sm">{c.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-sage-700" aria-label="Passed" /> : <XCircle className="h-5 w-5 shrink-0 text-danger" aria-label="Not met" />}{c.label}</li>)}</ul><p className="mt-4 text-sm">Gate: <Badge tone={g.ready ? 'sage' : 'danger'}>{g.ready ? 'Ready' : 'Not ready'}</Badge> · Flag: <Badge>{g.flagEnabled ? 'On' : 'Off'}</Badge></p></>}</QueryView>
        </Card>
        <Card>
          <CardTitle>Prompt versions</CardTitle>
          <p className="mb-3 text-xs text-muted">Hard safety rules are enforced in code; this prompt adds tone and scope. Every message links to the active version.</p>
          <Textarea aria-label="New prompt" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="At least 50 characters" />
          <Button className="mt-2" disabled={text.trim().length < 50} onClick={() => create.mutate()} loading={create.isPending}>Save new version</Button>
          <QueryView query={prompts}>{(rows) => <ul className="mt-4 space-y-2 text-sm">{rows.map((p) => <li key={p.id} className="rounded-xl border border-line p-3"><div className="flex justify-between"><strong>v{p.version}</strong>{p.active ? <Badge tone="sage">Active</Badge> : <Button size="sm" variant="outline" onClick={() => activate.mutate(p.id)}>Activate</Button>}</div><p className="mt-1 line-clamp-3 text-muted">{p.systemPrompt}</p><p className="text-xs text-muted">{formatInstant(p.createdAt)}</p></li>)}</ul>}</QueryView>
        </Card>
      </div>
    </>
  );
}
