'use client';

import { useQuery } from '@tanstack/react-query';
import { Badge, Card, CardTitle } from '@/components/ui/primitives';
import { PageHeader, QueryView } from '@/components/ui/states';
import { useMe } from '@/hooks/use-me';
import { api } from '@/lib/api';
import { formatInstant } from '@/lib/utils';

interface Health { database: boolean; redis: boolean; queues: Record<string, Record<string, number>>; storage: string; mail: string; failures: Record<string, number>; checkedAt: string }

export default function AdminHome() {
  const me = useMe();
  const can = me.data?.permissions.includes('system.health');
  const q = useQuery({ queryKey: ['admin-health'], queryFn: () => api.get<Health>('/admin/system/health'), enabled: Boolean(can), refetchInterval: 30_000 });
  if (!can) return <PageHeader title="Admin" description="Use the navigation above for the areas your role can access." />;
  return (
    <>
      <PageHeader title="System health" description="Component status, queue depth and failed jobs (dead-letter)." />
      <QueryView query={q}>
        {(h) => (
          <div className="grid gap-5 md:grid-cols-3">
            {[['Database', h.database], ['Redis', h.redis]].map(([k, ok]) => <Card key={String(k)}><p className="text-sm text-muted">{k}</p><p className="mt-1 text-xl font-semibold">{ok ? 'Healthy' : 'Unavailable'} <Badge tone={ok ? 'sage' : 'danger'}>{ok ? 'OK' : 'Down'}</Badge></p></Card>)}
            <Card><p className="text-sm text-muted">Adapters</p><p className="mt-1 text-sm">Storage: <strong>{h.storage}</strong> · Mail: <strong>{h.mail}</strong></p></Card>
            <Card className="md:col-span-2">
              <CardTitle>Queues</CardTitle>
              <table className="w-full text-sm"><thead><tr className="text-left text-muted"><th className="py-1">Queue</th><th>Waiting</th><th>Active</th><th>Delayed</th><th>Failed (DLQ)</th></tr></thead>
                <tbody>{Object.entries(h.queues).map(([name, c]) => <tr key={name} className="border-t border-line/70"><td className="py-1.5 font-medium">{name}</td><td>{c.waiting ?? '—'}</td><td>{c.active ?? '—'}</td><td>{c.delayed ?? '—'}</td><td className={c.failed ? 'font-semibold text-danger' : ''}>{c.failed ?? '—'}</td></tr>)}</tbody></table>
            </Card>
            <Card><CardTitle>Failures</CardTitle><ul className="space-y-1 text-sm">{Object.entries(h.failures).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span className={v ? 'font-semibold text-danger' : ''}>{v}</span></li>)}</ul><p className="mt-3 text-xs text-muted">Checked {formatInstant(h.checkedAt)}</p></Card>
          </div>
        )}
      </QueryView>
    </>
  );
}
