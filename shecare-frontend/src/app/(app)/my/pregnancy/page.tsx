'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PREGNANCY_START_BASIS } from 'shecare-shared';
import { ModuleGate } from '@/components/layout/app-shell';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Button, Card, Field, Input, Select } from '@/components/ui/primitives';
import { EmptyState, PageHeader, QueryView } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { formatLocalDate, pretty } from '@/lib/utils';
import type { PregnancyDto } from '@/features/pregnancy/types';


export default function PregnancyPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pregnancies'], queryFn: () => api.get<PregnancyDto[]>('/pregnancies') });
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ label: '', startedOn: '', startBasis: '', estimatedDueDate: '' });
  const create = useMutation({ mutationFn: () => api.post('/pregnancies', { label: v.label || null, startedOn: v.startedOn || null, startBasis: v.startBasis || null, estimatedDueDate: v.estimatedDueDate || null }), onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ['pregnancies'] }); toast.success('Pregnancy record created'); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <ModuleGate module="pregnancy" label="Pregnancy">
      <PageHeader title="Pregnancy" description="Each pregnancy is its own record. Ending one keeps everything you wrote." actions={<Button onClick={() => setOpen(true)}>Add a pregnancy</Button>} />
      <QueryView query={q} empty={(d) => (d.length ? null : <EmptyState title="No pregnancy records" body="Add one only if and when you want to. SheCare never assumes or infers a pregnancy." action={<Button onClick={() => setOpen(true)}>Add a pregnancy</Button>} />)}>
        {(rows) => (
          <ul className="grid gap-4 sm:grid-cols-2">
            {rows.map((p) => (
              <li key={p.id}>
                <Link href={`/my/pregnancy/${p.id}`} className="block">
                  <Card className="hover:shadow-[var(--shadow-lift)]">
                    <div className="flex items-center justify-between"><p className="font-semibold">{p.label ?? 'Pregnancy'}</p><Badge tone={p.status === 'active' ? 'sage' : 'neutral'}>{pretty(p.status)}</Badge></div>
                    <p className="mt-1 text-sm text-muted">{p.startedOn ? `From ${formatLocalDate(p.startedOn)}` : 'Start date not set'}{p.endedOn ? ` to ${formatLocalDate(p.endedOn)}` : ''}</p>
                    {p.estimatedDueDate && <p className="text-sm text-muted">Estimated due date: {formatLocalDate(p.estimatedDueDate)} <Badge tone="lavender">Estimate</Badge></p>}
                    <p className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-sage-700">{p.counts?.events ?? 0} events · {p.counts?.appointments ?? 0} appointments <ArrowRight className="h-4 w-4" aria-hidden /></p>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
      <Dialog open={open} onOpenChange={setOpen} title="Add a pregnancy" description="All fields are optional." footer={<Button onClick={() => create.mutate()} loading={create.isPending}>Create</Button>}>
        <div className="space-y-4">
          <Field label="Name for this record" optional>{(p) => <Input {...p} value={v.label} onChange={(e) => setV({ ...v, label: e.target.value })} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date" optional>{(p) => <Input {...p} type="date" value={v.startedOn} onChange={(e) => setV({ ...v, startedOn: e.target.value })} />}</Field>
            <Field label="Based on" optional>{(p) => <Select {...p} value={v.startBasis} onChange={(e) => setV({ ...v, startBasis: e.target.value })}><option value="">—</option>{PREGNANCY_START_BASIS.map((b) => <option key={b} value={b}>{pretty(b)}</option>)}</Select>}</Field>
          </div>
          <Field label="Estimated due date" optional hint="Shown as an estimate">{(p) => <Input {...p} type="date" value={v.estimatedDueDate} onChange={(e) => setV({ ...v, estimatedDueDate: e.target.value })} />}</Field>
        </div>
      </Dialog>
    </ModuleGate>
  );
}
