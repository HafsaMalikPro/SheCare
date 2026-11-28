'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Card, Switch } from '@/components/ui/primitives';
import { PageHeader, QueryView } from '@/components/ui/states';
import { api, ApiError, errorMessage } from '@/lib/api';

export default function FlagsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin-flags'], queryFn: () => api.get<{ key: string; description: string; default: boolean; enabled: boolean }[]>('/admin/feature-flags') });
  const set = useMutation({ mutationFn: (v: { key: string; enabled: boolean }) => api.patch(`/admin/feature-flags/${v.key}`, { enabled: v.enabled }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-flags'] }); qc.invalidateQueries({ queryKey: ['me'] }); toast.success('Flag updated'); }, onError: (e) => toast.error(e instanceof ApiError && e.code === 'AI_READINESS_GATE' ? `Readiness gate: ${e.fieldErrors.map((f) => f.issue).join('; ')}` : errorMessage(e)) });
  return (
    <>
      <PageHeader title="Feature flags" description="Modules are released by readiness. The AI assistant cannot be enabled until its readiness gate passes." />
      <QueryView query={q}>{(rows) => <div className="space-y-2">{rows.map((f) => <Card key={f.key} className="flex items-center justify-between gap-4 p-4"><div><p className="font-mono text-sm font-medium">{f.key}</p><p className="text-sm text-muted">{f.description} · default {f.default ? 'on' : 'off'}</p></div><Switch label={f.key} checked={f.enabled} onCheckedChange={(v) => set.mutate({ key: f.key, enabled: v })} /></Card>)}</div>}</QueryView>
    </>
  );
}
