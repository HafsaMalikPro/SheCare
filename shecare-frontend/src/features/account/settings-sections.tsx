'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  LIFE_STAGE_LABELS, LIFE_STAGES, MODULE_LABELS, MODULES, NOTIFICATION_CATEGORY_LABELS, password as passwordSchema, SUPPORT_CATEGORIES,
  type LifeStage, type MeResponse, type ModuleKey, type NotificationPreferencesDto, type PlanDto, type SubscriptionDto, HIDEABLE_CONTENT_TOPICS } from 'shecare-shared';
import { Badge, Button, Card, CardTitle, Chip, Field, Input, Select, Switch, Textarea } from '@/components/ui/primitives';
import { LoadingState, Notice, QueryView } from '@/components/ui/states';
import { meKey, useMe } from '@/hooks/use-me';
import { useSyncedState } from '@/hooks/use-synced-state';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, pretty } from '@/lib/utils';

function useSaveMe() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: meKey });
}

export function ProfileSection({ me }: { me: MeResponse }) {
  const refresh = useSaveMe();
  const [p, setP] = useState({ displayName: me.profile.displayName ?? '', country: me.profile.country ?? '', timezone: me.profile.timezone });
  const [prefs, setPrefs] = useState(me.preferences);
  const save = useMutation({
    mutationFn: async () => {
      await api.patch('/me', { displayName: p.displayName || null, country: p.country || null, timezone: p.timezone });
      await api.patch('/me/preferences', { temperatureUnit: prefs.temperatureUnit, weightUnit: prefs.weightUnit, theme: prefs.theme, typicalCycleLength: prefs.typicalCycleLength, typicalPeriodLength: prefs.typicalPeriodLength, showEstimates: prefs.showEstimates, hiddenContentTopics: prefs.hiddenContentTopics });
    },
    onSuccess: async () => { await refresh(); toast.success('Saved'); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardTitle>Profile</CardTitle>
        <div className="space-y-4">
          <Field label="Display name" optional>{(f) => <Input {...f} value={p.displayName} onChange={(e) => setP({ ...p, displayName: e.target.value })} />}</Field>
          <Field label="Country code" optional hint="Two letters, e.g. GB">{(f) => <Input {...f} maxLength={2} value={p.country} onChange={(e) => setP({ ...p, country: e.target.value.toUpperCase() })} />}</Field>
          <Field label="Timezone" hint="New entries use this timezone. Past entries keep their dates.">{(f) => <Input {...f} value={p.timezone} onChange={(e) => setP({ ...p, timezone: e.target.value })} />}</Field>
          <p className="text-sm text-muted">Language: English (more coming).</p>
        </div>
      </Card>
      <Card>
        <CardTitle>Units & estimates</CardTitle>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Temperature">{(f) => <Select {...f} value={prefs.temperatureUnit} onChange={(e) => setPrefs({ ...prefs, temperatureUnit: e.target.value as 'C' | 'F' })}><option value="C">°C</option><option value="F">°F</option></Select>}</Field>
            <Field label="Weight">{(f) => <Select {...f} value={prefs.weightUnit} onChange={(e) => setPrefs({ ...prefs, weightUnit: e.target.value as 'kg' | 'lb' })}><option value="kg">kg</option><option value="lb">lb</option></Select>}</Field>
            <Field label="Typical cycle (days)" optional>{(f) => <Input {...f} type="number" min={15} max={90} value={prefs.typicalCycleLength ?? ''} onChange={(e) => setPrefs({ ...prefs, typicalCycleLength: e.target.value ? Number(e.target.value) : null })} />}</Field>
            <Field label="Typical period (days)" optional>{(f) => <Input {...f} type="number" min={1} max={15} value={prefs.typicalPeriodLength ?? ''} onChange={(e) => setPrefs({ ...prefs, typicalPeriodLength: e.target.value ? Number(e.target.value) : null })} />}</Field>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
            <span>Show period estimates (calendar, dashboard and estimate reminders)</span>
            <Switch label="Show estimates" checked={prefs.showEstimates} onCheckedChange={(v) => setPrefs({ ...prefs, showEstimates: v })} />
          </label>
          <fieldset className="rounded-xl border border-line p-3 text-sm">
            <legend className="px-1 font-medium">Topics I don’t want suggested</legend>
            <p className="mb-2 text-xs text-muted">Hidden from your library and dashboard suggestions. You can still open them on purpose. Safety information is always available.</p>
            {HIDEABLE_CONTENT_TOPICS.map((t) => (
              <label key={t} className="flex items-center justify-between gap-3 py-1.5">
                <span>{pretty(t)} articles</span>
                <Switch label={`Hide ${t} articles`} checked={prefs.hiddenContentTopics.includes(t)} onCheckedChange={(v) => setPrefs({ ...prefs, hiddenContentTopics: v ? [...prefs.hiddenContentTopics, t] : prefs.hiddenContentTopics.filter((x) => x !== t) })} />
              </label>
            ))}
          </fieldset>
        </div>
      </Card>
      <div className="lg:col-span-2"><Button onClick={() => save.mutate()} loading={save.isPending}>Save changes</Button></div>
    </div>
  );
}

export function ModulesSection({ me }: { me: MeResponse }) {
  const refresh = useSaveMe();
  const [mods, setMods] = useState<Record<ModuleKey, boolean>>(me.modules);
  const [stages, setStages] = useState<LifeStage[]>(me.lifeStages);
  const history = useQuery({ queryKey: ['life-stage-history'], queryFn: () => api.get<{ history: { stage: string; startedAt: string; endedAt: string | null }[] }>('/me/life-stages') });
  const save = useMutation({
    mutationFn: async () => {
      await api.put('/me/life-stages', { stages });
      await api.put('/me/modules', { modules: MODULES.map((m) => ({ module: m, enabled: mods[m] })) });
    },
    onSuccess: async () => { await refresh(); history.refetch(); toast.success('Saved. Your records are unchanged.'); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>Life stages</CardTitle>
        <p className="mb-3 text-sm text-muted">Changing your life stage only changes your dashboard. Your history is never removed.</p>
        <div className="flex flex-wrap gap-2">{LIFE_STAGES.map((s) => <Chip key={s} selected={stages.includes(s)} onClick={() => setStages(stages.includes(s) ? stages.filter((x) => x !== s) : [...stages, s])}>{LIFE_STAGE_LABELS[s]}</Chip>)}</div>
        {history.data?.history.length ? <details className="mt-4 text-sm"><summary className="cursor-pointer text-muted">Life-stage history</summary><ul className="mt-2 space-y-1">{history.data.history.map((h, i) => <li key={i}>{LIFE_STAGE_LABELS[h.stage as LifeStage] ?? h.stage}: {formatInstant(h.startedAt, undefined, { dateStyle: 'medium' })} – {h.endedAt ? formatInstant(h.endedAt, undefined, { dateStyle: 'medium' }) : 'now'}</li>)}</ul></details> : null}
      </Card>
      <Card>
        <CardTitle>Modules</CardTitle>
        <div className="grid gap-2 sm:grid-cols-2">
          {MODULES.map((m) => (
            <label key={m} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-sm">
              <span>{MODULE_LABELS[m]}{m === 'assistant' && !me.flags.ai_assistant ? <Badge className="ms-2">Not yet available</Badge> : null}</span>
              <Switch label={MODULE_LABELS[m]} checked={mods[m]} onCheckedChange={(v) => setMods({ ...mods, [m]: v })} />
            </label>
          ))}
        </div>
      </Card>
      <Button onClick={() => save.mutate()} loading={save.isPending}>Save</Button>
    </div>
  );
}

export function NotificationsSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notification-prefs'], queryFn: () => api.get<NotificationPreferencesDto>('/notifications/preferences') });
  const [v, setV] = useSyncedState(q.data, (d) => (d ? d : null));
  const save = useMutation({ mutationFn: () => api.put('/notifications/preferences', { ...v!, categories: v!.categories.filter((c) => !c.essential).map(({ category, email, inApp }) => ({ category, email, inApp })) }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['notification-prefs'] }); toast.success('Notification settings saved'); }, onError: (e) => toast.error(errorMessage(e)) });
  if (!v) return <LoadingState rows={3} />;
  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>Delivery</CardTitle>
        <div className="space-y-3">
          {([['pauseAll', 'Pause all non-essential notifications'], ['inAppEnabled', 'In-app notifications'], ['emailEnabled', 'Email notifications (never contain health details)']] as const).map(([k, label]) => (
            <label key={k} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm"><span>{label}</span><Switch label={label} checked={v[k]} onCheckedChange={(x) => setV({ ...v, [k]: x })} /></label>
          ))}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Quiet hours from" optional>{(f) => <Input {...f} type="time" value={v.quietHoursStart ?? ''} onChange={(e) => setV({ ...v, quietHoursStart: e.target.value || null })} />}</Field>
            <Field label="Quiet hours until" optional>{(f) => <Input {...f} type="time" value={v.quietHoursEnd ?? ''} onChange={(e) => setV({ ...v, quietHoursEnd: e.target.value || null })} />}</Field>
            <Field label="Max per day">{(f) => <Input {...f} type="number" min={0} max={10} value={v.maxPerDay} onChange={(e) => setV({ ...v, maxPerDay: Number(e.target.value) })} />}</Field>
          </div>
          <p className="text-xs text-muted">Quiet hours follow your current timezone, even when you travel.</p>
        </div>
      </Card>
      <Card>
        <CardTitle>Categories</CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted"><th className="py-2 font-medium">Category</th><th className="w-20 py-2 text-center font-medium">In-app</th><th className="w-20 py-2 text-center font-medium">Email</th></tr></thead>
            <tbody>{v.categories.map((c) => (
              <tr key={c.category} className="border-t border-line/70">
                <td className="py-2.5">{NOTIFICATION_CATEGORY_LABELS[c.category]}</td>
                {(['inApp', 'email'] as const).map((ch) => <td key={ch} className="text-center"><Switch label={`${NOTIFICATION_CATEGORY_LABELS[c.category]} ${ch}`} disabled={c.essential} checked={c[ch]} onCheckedChange={(x) => setV({ ...v, categories: v.categories.map((y) => (y.category === c.category ? { ...y, [ch]: x } : y)) })} /></td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
      <Button onClick={() => save.mutate()} loading={save.isPending}>Save notification settings</Button>
    </div>
  );
}

export function SecuritySection({ me }: { me: MeResponse }) {
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [em, setEm] = useState({ newEmail: '', currentPassword: '' });
  const pwError = pw.newPassword && !passwordSchema.safeParse(pw.newPassword).success ? 'Use at least 10 characters' : undefined;
  const change = useMutation({ mutationFn: () => api.post<{ message: string }>('/auth/password/change', pw), onSuccess: (r) => { toast.success(r.message); setPw({ currentPassword: '', newPassword: '' }); }, onError: (e) => toast.error(errorMessage(e)) });
  const email = useMutation({ mutationFn: () => api.post<{ message: string }>('/auth/email/change', em), onSuccess: (r) => { toast.success(r.message); setEm({ newEmail: '', currentPassword: '' }); }, onError: (e) => toast.error(errorMessage(e)) });
  const resend = useMutation({ mutationFn: () => api.post<{ message: string }>('/auth/verify-email/resend'), onSuccess: (r) => toast.success(r.message), onError: (e) => toast.error(errorMessage(e)) });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardTitle>Email</CardTitle>
        <p className="mb-3 text-sm">{me.email} {me.emailVerified ? <Badge tone="sage">Confirmed</Badge> : <Badge tone="amber">Not confirmed</Badge>}</p>
        {!me.emailVerified && <Button size="sm" variant="outline" className="mb-4" onClick={() => resend.mutate()} loading={resend.isPending}>Resend confirmation email</Button>}
        <div className="space-y-3">
          <Field label="New email">{(f) => <Input {...f} type="email" value={em.newEmail} onChange={(e) => setEm({ ...em, newEmail: e.target.value })} />}</Field>
          <Field label="Current password">{(f) => <Input {...f} type="password" autoComplete="current-password" value={em.currentPassword} onChange={(e) => setEm({ ...em, currentPassword: e.target.value })} />}</Field>
          <Button onClick={() => email.mutate()} disabled={!em.newEmail || !em.currentPassword} loading={email.isPending}>Change email</Button>
        </div>
      </Card>
      <Card>
        <CardTitle>Password</CardTitle>
        <div className="space-y-3">
          <Field label="Current password">{(f) => <Input {...f} type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />}</Field>
          <Field label="New password" hint="At least 10 characters. Other devices will be signed out." error={pwError}>{(f) => <Input {...f} type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />}</Field>
          <Button onClick={() => change.mutate()} disabled={!pw.currentPassword || Boolean(pwError) || !pw.newPassword} loading={change.isPending}>Change password</Button>
        </div>
      </Card>
    </div>
  );
}

export function SubscriptionSection() {
  const qc = useQueryClient();
  const sub = useQuery({ queryKey: ['subscription'], queryFn: () => api.get<SubscriptionDto>('/subscription') });
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api.get<PlanDto[]>('/plans') });
  const checkout = useMutation({ mutationFn: (planCode: string) => api.post<{ url: string }>('/checkout', { planCode }), onSuccess: (r) => window.location.assign(r.url), onError: (e) => toast.error(errorMessage(e)) });
  const cancel = useMutation({ mutationFn: () => api.post('/subscription/cancel'), onSuccess: () => { qc.invalidateQueries({ queryKey: ['subscription'] }); toast.success('Your subscription will end at the end of the period. Your data stays.'); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <QueryView query={sub}>
      {(s) => (
        <div className="space-y-6">
          <Notice>Your records, corrections, core logging, export, deletion and safety information are free forever. Cancelling never hides or deletes anything.</Notice>
          <Card>
            <CardTitle>Current plan</CardTitle>
            {s.status === 'none' ? <p className="text-muted">Free</p> : (
              <div className="space-y-1 text-sm">
                <p className="font-medium">{s.plan?.name} <Badge tone={s.status === 'active' ? 'sage' : 'neutral'}>{pretty(s.status)}</Badge></p>
                {s.currentPeriodEnd && <p className="text-muted">{s.cancelAtPeriodEnd ? 'Ends' : 'Renews'} on {formatInstant(s.currentPeriodEnd, undefined, { dateStyle: 'medium' })}</p>}
                {s.status === 'active' && !s.cancelAtPeriodEnd && <Button size="sm" variant="outline" className="mt-3" onClick={() => cancel.mutate()} loading={cancel.isPending}>Cancel subscription</Button>}
              </div>
            )}
          </Card>
          {s.status !== 'active' && (plans.data ?? []).filter((p) => p.priceCents > 0).map((p) => (
            <Card key={p.code}>
              <CardTitle>{p.name}</CardTitle>
              <p className="text-2xl font-semibold">{new Intl.NumberFormat('en-GB', { style: 'currency', currency: p.currency }).format(p.priceCents / 100)} <span className="text-base font-normal text-muted">/ {p.interval}</span></p>
              {p.description && <p className="mt-2 text-sm text-muted">{p.description}</p>}
              <ul className="mt-3 list-disc ps-5 text-sm">{p.features.map((f) => <li key={f}>{pretty(f)}</li>)}</ul>
              <p className="mt-3 text-xs text-muted">Renews every {p.interval} until you cancel. Cancel any time in this screen.</p>
              <Button className="mt-4" disabled={!p.purchasable} onClick={() => checkout.mutate(p.code)} loading={checkout.isPending}>{p.purchasable ? 'Continue to secure checkout' : 'Not available yet'}</Button>
            </Card>
          ))}
        </div>
      )}
    </QueryView>
  );
}

export function SupportSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['support-tickets'], queryFn: () => api.get<{ id: string; subject: string; status: string; createdAt: string; replies: { id: string; authorType: string; body: string; createdAt: string }[] }[]>('/support/tickets') });
  const [v, setV] = useState({ subject: '', message: '', category: 'other' });
  const create = useMutation({ mutationFn: () => api.post('/support/tickets', v), onSuccess: () => { setV({ subject: '', message: '', category: 'other' }); qc.invalidateQueries({ queryKey: ['support-tickets'] }); toast.success('Request sent'); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardTitle>Ask for help</CardTitle>
        <p className="mb-3 text-sm text-muted">Support staff can see your account details but not your health records. Please don’t include health details.</p>
        <div className="space-y-3">
          <Field label="Topic">{(f) => <Select {...f} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}>{SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{pretty(c)}</option>)}</Select>}</Field>
          <Field label="Subject">{(f) => <Input {...f} value={v.subject} onChange={(e) => setV({ ...v, subject: e.target.value })} />}</Field>
          <Field label="Message">{(f) => <Textarea {...f} rows={5} value={v.message} onChange={(e) => setV({ ...v, message: e.target.value })} />}</Field>
          <Button onClick={() => create.mutate()} disabled={!v.subject || v.message.length < 10} loading={create.isPending}>Send</Button>
        </div>
      </Card>
      <Card>
        <CardTitle>Your requests</CardTitle>
        {q.isPending ? <LoadingState rows={2} /> : !q.data?.length ? <p className="text-sm text-muted">No requests yet.</p> : (
          <ul className="space-y-3">{q.data.map((t) => <li key={t.id} className="rounded-xl border border-line p-3 text-sm"><p className="font-medium">{t.subject} <Badge>{pretty(t.status)}</Badge></p><p className="text-muted">{formatInstant(t.createdAt)}</p>{t.replies.filter((r) => r.authorType === 'support').map((r) => <p key={r.id} className="mt-2 rounded-lg bg-sage-50 p-2">{r.body}</p>)}</li>)}</ul>
        )}
      </Card>
    </div>
  );
}

export function useMeData() {
  return useMe().data;
}
