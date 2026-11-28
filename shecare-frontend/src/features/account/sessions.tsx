'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop } from 'lucide-react';
import { toast } from 'sonner';
import type { SessionInfo } from 'shecare-shared';
import { useLogout } from '@/components/layout/app-shell';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { QueryView } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, relativeTime } from '@/lib/utils';

export function Sessions() {
  const qc = useQueryClient();
  const logout = useLogout();
  const q = useQuery({ queryKey: ['sessions'], queryFn: () => api.get<SessionInfo[]>('/sessions') });
  const revoke = useMutation({ mutationFn: (id: string) => api.delete(`/sessions/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }), onError: (e) => toast.error(errorMessage(e)) });
  const revokeAll = useMutation({ mutationFn: (exceptCurrent: boolean) => api.delete<{ revoked: number }>('/sessions', { exceptCurrent }), onSuccess: (r, except) => { if (!except) logout.mutate(); else { toast.success(`Signed out ${r.revoked} other device${r.revoked === 1 ? '' : 's'}`); qc.invalidateQueries({ queryKey: ['sessions'] }); } } });
  return (
    <QueryView query={q}>
      {(rows) => (
        <div className="space-y-3">
          {rows.map((s) => (
            <Card key={s.id} className="flex items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <Laptop className="h-5 w-5 text-muted" aria-hidden />
                <div><p className="font-medium">{s.deviceLabel} {s.current && <Badge tone="sage">This device</Badge>}</p><p className="text-sm text-muted">Signed in {formatInstant(s.createdAt, undefined, { dateStyle: 'medium' })} · active {relativeTime(s.lastSeenAt)}</p></div>
              </div>
              {!s.current && <Button size="sm" variant="outline" onClick={() => revoke.mutate(s.id)} loading={revoke.isPending && revoke.variables === s.id}>Sign out</Button>}
            </Card>
          ))}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="outline" onClick={() => revokeAll.mutate(true)} loading={revokeAll.isPending} disabled={rows.length < 2}>Sign out all other devices</Button>
            <Button variant="ghost" onClick={() => revokeAll.mutate(false)}>Sign out everywhere</Button>
          </div>
        </div>
      )}
    </QueryView>
  );
}

