'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { PREMIUM_FEATURES } from 'shecare-shared';
import { Badge, Button, Card, CardTitle, Chip, Field, Input, Select } from '@/components/ui/primitives';
import { PageHeader, QueryView } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, pretty } from '@/lib/utils';

export default function SubscriptionsPage() {
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ['admin-plans'], queryFn: () => api.get<{ id: string; code: string; name: string; priceCents: number; currency: string; interval: string; providerPriceId: string | null; features: string[]; active: boolean }[]>('/admin/plans') });
  const subs = useQuery({ queryKey: ['admin-subs'], queryFn: () => api.get<{ id: string; userId: string; plan: string; status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean }[]>('/admin/subscriptions') });
  const [v, setV] = useState({ code: '', name: '', priceCents: '', currency: 'GBP', interval: 'month', providerPriceId: '', features: [] as string[] });
  const save = useMutation({ mutationFn: () => api.post('/admin/plans', { ...v, priceCents: Number(v.priceCents), providerPriceId: v.providerPriceId || null, active: true }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-plans'] }); toast.success('Plan saved'); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <>
      <PageHeader title="Subscriptions" description="Plans and subscription state. Premium never gates owned history, export, deletion or safety content." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Plans</CardTitle>
          <QueryView query={plans}>{(rows) => <ul className="space-y-2 text-sm">{rows.map((p) => <li key={p.id} className="rounded-xl border border-line p-3"><strong>{p.name}</strong> ({p.code}) · {(p.priceCents / 100).toFixed(2)} {p.currency}/{p.interval} {p.active ? <Badge tone="sage">Active</Badge> : <Badge>Inactive</Badge>}<br /><span className="text-muted">{p.features.map(pretty).join(', ') || 'No premium features'} · provider price {p.providerPriceId ?? 'not set'}</span></li>)}</ul>}</QueryView>
          <div className="mt-5 space-y-3 border-t border-line pt-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Code">{(p) => <Input {...p} value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} />}</Field>
              <Field label="Name">{(p) => <Input {...p} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field>
              <Field label="Price (minor units)">{(p) => <Input {...p} type="number" value={v.priceCents} onChange={(e) => setV({ ...v, priceCents: e.target.value })} />}</Field>
              <Field label="Currency">{(p) => <Input {...p} value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value.toUpperCase() })} />}</Field>
              <Field label="Interval">{(p) => <Select {...p} value={v.interval} onChange={(e) => setV({ ...v, interval: e.target.value })}><option value="week">Week</option><option value="month">Month</option><option value="year">Year</option></Select>}</Field>
              <Field label="Provider price ID" optional>{(p) => <Input {...p} value={v.providerPriceId} onChange={(e) => setV({ ...v, providerPriceId: e.target.value })} />}</Field>
            </div>
            <div className="flex flex-wrap gap-2">{PREMIUM_FEATURES.map((f) => <Chip key={f} selected={v.features.includes(f)} onClick={() => setV({ ...v, features: v.features.includes(f) ? v.features.filter((x) => x !== f) : [...v.features, f] })}>{pretty(f)}</Chip>)}</div>
            <Button onClick={() => save.mutate()} loading={save.isPending}>Save plan</Button>
          </div>
        </Card>
        <Card>
          <CardTitle>Subscriptions</CardTitle>
          <QueryView query={subs}>{(rows) => rows.length ? <ul className="space-y-2 text-sm">{rows.map((s) => <li key={s.id} className="flex justify-between gap-2 border-b border-line/70 pb-2"><span className="font-mono text-xs">{s.userId.slice(0, 8)}</span><span>{s.plan}</span><Badge>{pretty(s.status)}</Badge><span className="text-muted">{s.currentPeriodEnd ? formatInstant(s.currentPeriodEnd, undefined, { dateStyle: 'medium' }) : '—'}</span></li>)}</ul> : <p className="text-sm text-muted">No subscriptions.</p>}</QueryView>
        </Card>
      </div>
    </>
  );
}
