'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Input } from '@/components/ui/primitives';
import { PageHeader, QueryView } from '@/components/ui/states';
import { api } from '@/lib/api';
import { formatInstant } from '@/lib/utils';

interface Row { id: string; actorType: string; actorId: string | null; subjectUserId: string | null; action: string; resourceType: string | null; resourceId: string | null; diff: { fields?: string[]; meta?: Record<string, unknown> } | null; requestId: string | null; createdAt: string }

export default function AuditPage() {
  const [action, setAction] = useState('');
  const [subject, setSubject] = useState('');
  const q = useQuery({ queryKey: ['audit', action, subject], queryFn: () => api.get<Row[]>('/admin/audit-logs', { query: { action: action || undefined, subjectUserId: /^[0-9a-f-]{36}$/.test(subject) ? subject : undefined } }) });
  return (
    <>
      <PageHeader title="Audit log" description="Append-only. Field names and IDs only — never health values." />
      <div className="mb-4 grid gap-2 sm:grid-cols-2"><Input aria-label="Action prefix" placeholder="Action prefix, e.g. auth." value={action} onChange={(e) => setAction(e.target.value)} /><Input aria-label="Subject user ID" placeholder="Subject user ID" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
      <QueryView query={q}>
        {(rows) => (
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full min-w-[860px] text-sm"><thead className="bg-sand/70 text-left"><tr>{['Time', 'Action', 'Actor', 'Subject', 'Resource', 'Fields / meta', 'Request'].map((h) => <th key={h} className="p-2.5 font-semibold">{h}</th>)}</tr></thead>
              <tbody>{rows.map((r) => <tr key={r.id} className="border-t border-line/70 align-top"><td className="p-2.5 whitespace-nowrap">{formatInstant(r.createdAt)}</td><td className="p-2.5 font-mono">{r.action}</td><td className="p-2.5">{r.actorType}<br /><span className="font-mono text-xs text-muted">{r.actorId?.slice(0, 8)}</span></td><td className="p-2.5 font-mono text-xs">{r.subjectUserId?.slice(0, 8) ?? '—'}</td><td className="p-2.5">{r.resourceType ?? '—'}<br /><span className="font-mono text-xs text-muted">{r.resourceId?.slice(0, 8)}</span></td><td className="p-2.5 text-xs">{r.diff?.fields?.join(', ')}{r.diff?.meta ? ` ${JSON.stringify(r.diff.meta)}` : ''}</td><td className="p-2.5 font-mono text-xs text-muted">{r.requestId?.slice(0, 14)}</td></tr>)}</tbody></table>
          </div>
        )}
      </QueryView>
    </>
  );
}
