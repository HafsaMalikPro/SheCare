'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, Send, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { toast } from 'sonner';
import { Badge, Button, buttonStyles, Card, Textarea } from '@/components/ui/primitives';
import { EmptyState, ErrorState, LoadingState, Notice, PageHeader } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Msg { id: string; role: 'user' | 'assistant'; content: string; citations?: { index: number; slug: string; title: string }[]; refused?: boolean; feedback?: string | null }
interface Conversation { id: string; title: string | null; messages: Msg[] }

/** Education assistant (FR-AI-*): behind a flag + separate consent; cites reviewed sources; refuses diagnosis. */
export default function AssistantPage() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['assistant-status'], queryFn: () => api.get<{ available: boolean; consented: boolean; retentionDays: number }>('/assistant/status') });
  const convs = useQuery({ queryKey: ['conversations'], queryFn: () => api.get<{ id: string; title: string | null; updatedAt: string }[]>('/assistant/conversations'), enabled: Boolean(status.data?.available && status.data.consented) });
  const [active, setActive] = useState<string | null>(null);
  const conv = useQuery({ queryKey: ['conversation', active], queryFn: () => api.get<Conversation>(`/assistant/conversations/${active}`), enabled: Boolean(active) });
  const [text, setText] = useState('');
  const [withRecords, setWithRecords] = useState(false);
  const create = useMutation({ mutationFn: () => api.post<Conversation>('/assistant/conversations', {}), onSuccess: (c) => { setActive(c.id); qc.invalidateQueries({ queryKey: ['conversations'] }); } });
  const send = useMutation({
    mutationFn: async () => {
      const id = active ?? (await api.post<Conversation>('/assistant/conversations', {})).id;
      setActive(id);
      await api.post(`/assistant/conversations/${id}/messages`, { content: text, includeMyRecords: withRecords });
      return id;
    },
    onSuccess: (id) => { setText(''); qc.invalidateQueries({ queryKey: ['conversation', id] }); qc.invalidateQueries({ queryKey: ['conversations'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const feedback = useMutation({ mutationFn: (v: { id: string; rating: string }) => api.post(`/assistant/messages/${v.id}/feedback`, { rating: v.rating }), onSuccess: () => { toast.success('Thanks for the feedback'); qc.invalidateQueries({ queryKey: ['conversation', active] }); } });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/assistant/conversations/${id}`), onSuccess: () => { setActive(null); qc.invalidateQueries({ queryKey: ['conversations'] }); } });

  if (status.isPending) return <LoadingState />;
  if (status.isError) return <ErrorState error={status.error} onRetry={() => status.refetch()} />;
  if (!status.data.available) return (<><PageHeader title="Education assistant" /><EmptyState title="Not available yet" body="The assistant will only be switched on after the reviewed library, safety evaluation and clinician-approved escalation guidance are in place." /></>);
  if (!status.data.consented) return (<><PageHeader title="Education assistant" /><Card className="max-w-xl"><p className="font-medium">Turn on the assistant first</p><p className="mt-1 text-sm text-muted">It needs your separate consent. Your questions are processed by an AI provider, are not used for training, and are deleted after {status.data.retentionDays} days.</p><Link href="/privacy" className={buttonStyles({ className: 'mt-4' })}>Open Privacy Center</Link></Card></>);
  return (
    <>
      <PageHeader title="Education assistant" description="Answers come only from reviewed SheCare articles (cited) and — if you choose — a short summary of your own records." />
      <div className="mb-5"><Notice tone="caution">Not a clinician. It will not diagnose, prescribe or tell you whether you are pregnant. In an emergency, contact your local emergency number.</Notice></div>
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className="space-y-2">
          <Button variant="outline" className="w-full" onClick={() => create.mutate()}>New conversation</Button>
          {(convs.data ?? []).map((c) => <button key={c.id} onClick={() => setActive(c.id)} className={cn('block w-full truncate rounded-xl px-3 py-2 text-left text-sm', active === c.id ? 'bg-sage-100' : 'hover:bg-sand')}>{c.title ?? 'New conversation'}</button>)}
        </aside>
        <Card className="flex min-h-[60dvh] flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto" aria-live="polite">
            {!active ? <p className="text-sm text-muted">Ask about something from the reviewed library, or ask for help preparing questions for an appointment.</p> : conv.isPending ? <LoadingState rows={2} /> : conv.data?.messages.map((m) => (
              <div key={m.id} className={cn('max-w-[85%] rounded-2xl px-4 py-3 text-[15px]', m.role === 'user' ? 'ms-auto bg-sage-700 text-white' : 'bg-sand/70')}>
                {m.role === 'assistant' ? <div className="prose-sc"><ReactMarkdown>{m.content}</ReactMarkdown></div> : m.content}
                {m.refused && <Badge className="mt-2" tone="amber">Safety response</Badge>}
                {!!m.citations?.length && <p className="mt-2 text-xs">Sources: {m.citations.map((c) => <Link key={c.slug} href={`/education/${c.slug}`} className="me-2 underline">[{c.index}] {c.title}</Link>)}</p>}
                {m.role === 'assistant' && (
                  <div className="mt-2 flex gap-1">
                    <Button size="sm" variant="ghost" aria-label="Helpful" onClick={() => feedback.mutate({ id: m.id, rating: 'helpful' })}><ThumbsUp className="h-4 w-4" /></Button>
                    <Button size="sm" variant="ghost" aria-label="Not helpful" onClick={() => feedback.mutate({ id: m.id, rating: 'not_helpful' })}><ThumbsDown className="h-4 w-4" /></Button>
                    <Button size="sm" variant="ghost" aria-label="Report this answer" onClick={() => feedback.mutate({ id: m.id, rating: 'report' })}><Flag className="h-4 w-4" /></Button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <form className="mt-4 space-y-2 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(); }}>
            <Textarea aria-label="Your question" rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. What can make cycle length vary?" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-sage-700" checked={withRecords} onChange={(e) => setWithRecords(e.target.checked)} /> Share a summary of my last 90 days for this question (no notes)</label>
              <div className="flex gap-2">
                {active && <Button type="button" variant="ghost" size="icon" aria-label="Delete conversation" onClick={() => del.mutate(active)}><Trash2 className="h-4 w-4" /></Button>}
                <Button type="submit" loading={send.isPending} disabled={!text.trim()}><Send className="h-4 w-4" /> Ask</Button>
              </div>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
