'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import type { NotificationDto } from 'shecare-shared';
import { Button, Card } from '@/components/ui/primitives';
import { EmptyState, PageHeader, QueryView } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cn, formatInstant } from '@/lib/utils';

export default function NotificationsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api.get<{ items: NotificationDto[]; unread: number }>('/notifications') });
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const read = useMutation({ mutationFn: (id: string) => api.patch(`/notifications/${id}/read`, {}), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  return (
    <>
      <PageHeader title="Notifications" description="Only the reminders you asked for." actions={<><Link href="/settings?tab=notifications" className="text-sm font-medium text-sage-700 underline underline-offset-4">Settings</Link><Button size="sm" variant="outline" onClick={() => readAll.mutate()}>Mark all read</Button></>} />
      <QueryView query={q} empty={(d) => (d.items.length ? null : <EmptyState title="No notifications" body="Reminders are off until you switch them on in Settings → Notifications." />)}>
        {(d) => (
          <ul className="space-y-2">
            {d.items.map((n) => (
              <li key={n.id}>
                <Card className={cn('flex items-start justify-between gap-3 p-4', !n.readAt && 'border-sage-300 bg-sage-50/60')}>
                  <div><p className="font-medium">{n.title}</p><p className="text-sm text-muted">{n.body}</p><p className="mt-1 text-xs text-muted">{formatInstant(n.createdAt)}</p></div>
                  <div className="flex shrink-0 gap-2">{n.link && <Link href={n.link} className="text-sm font-medium text-sage-700 underline">Open</Link>}{!n.readAt && <Button size="sm" variant="ghost" onClick={() => read.mutate(n.id)}>Mark read</Button>}</div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
