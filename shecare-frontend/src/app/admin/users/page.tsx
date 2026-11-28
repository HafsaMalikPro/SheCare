'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ADMIN_ROLE_LABELS, ADMIN_ROLES, type AdminRole } from 'shecare-shared';
import { Badge, Button, Card, Input, Select } from '@/components/ui/primitives';
import { Notice, PageHeader, QueryView } from '@/components/ui/states';
import { useMe } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, pretty } from '@/lib/utils';

interface U { id: string; email: string; status: string; emailVerified: boolean; onboarded: boolean; createdAt: string; roles: AdminRole[]; activeSessions: number }

export default function UsersPage() {
  const me = useMe();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [search, setSearch] = useState('');
  const q = useQuery({ queryKey: ['admin-users', search], queryFn: () => api.get<U[]>('/admin/users', { query: { email: search || undefined } }) });
  const role = useMutation({ mutationFn: (v: { id: string; role: AdminRole; grant: boolean }) => api.post(`/admin/users/${v.id}/roles`, { role: v.role, grant: v.grant }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-users'] }); toast.success('Role updated; the user’s sessions were ended'); }, onError: (e) => toast.error(errorMessage(e)) });
  const canRoles = me.data?.permissions.includes('roles.manage');
  return (
    <>
      <PageHeader title="Users" description="Account metadata only. Health records are never shown here." />
      <div className="mb-4"><Notice>Every search is recorded in the audit log.</Notice></div>
      <form className="mb-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(email); }}><Input aria-label="Search by email" placeholder="Search by email" value={email} onChange={(e) => setEmail(e.target.value)} /><Button type="submit">Search</Button></form>
      <QueryView query={q}>
        {(rows) => (
          <div className="space-y-2">
            {rows.map((u) => (
              <Card key={u.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                <div><p className="font-medium">{u.email}</p><p className="text-sm text-muted">{pretty(u.status)} · {u.emailVerified ? 'verified' : 'unverified'} · {u.onboarded ? 'onboarded' : 'not onboarded'} · {u.activeSessions} sessions · joined {formatInstant(u.createdAt, undefined, { dateStyle: 'medium' })}</p><div className="mt-1 flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r} tone="sage">{ADMIN_ROLE_LABELS[r]}{canRoles && <button className="ms-1" aria-label={`Remove ${r}`} onClick={() => role.mutate({ id: u.id, role: r, grant: false })}>×</button>}</Badge>)}</div></div>
                {canRoles && <Select aria-label="Grant role" className="md:w-56" value="" onChange={(e) => e.target.value && role.mutate({ id: u.id, role: e.target.value as AdminRole, grant: true })}><option value="">Grant a role…</option>{ADMIN_ROLES.filter((r) => !u.roles.includes(r)).map((r) => <option key={r} value={r}>{ADMIN_ROLE_LABELS[r]}</option>)}</Select>}
              </Card>
            ))}
          </div>
        )}
      </QueryView>
    </>
  );
}
