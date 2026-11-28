'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  GOAL_LABELS, GOALS, LIFE_STAGE_LABELS, LIFE_STAGES, MODULE_LABELS, MODULES, NOTIFICATION_CATEGORY_LABELS, STAGE_MODULE_SUGGESTIONS,
  type ConsentState, type Goal, type LifeStage, type MeResponse, type ModuleKey, type NotificationPreferencesDto,
} from 'shecare-shared';
import { Button, Card, Chip, Field, Input, Select, Switch } from '@/components/ui/primitives';
import { ErrorState, LoadingState, Notice } from '@/components/ui/states';
import { useMe } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

const STEPS = ['region', 'goals', 'history', 'consent', 'notifications'] as const;
type Step = (typeof STEPS)[number];
const COUNTRIES = [['GB', 'United Kingdom'], ['US', 'United States'], ['PK', 'Pakistan'], ['IN', 'India'], ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'], ['CA', 'Canada'], ['AU', 'Australia'], ['IE', 'Ireland'], ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['NG', 'Nigeria'], ['ZA', 'South Africa']];

/** Guided onboarding (FR-ONB-*): resumable, every sensitive question optional; suggestions only pre-tick boxes. */
export default function OnboardingPage() {
  const me = useMe();
  if (me.isPending) return <LoadingState rows={4} />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => me.refetch()} />;
  if (!me.data.emailVerified) return <Notice tone="caution" title="Confirm your email first">Open the link we emailed you, then come back here to finish setup.</Notice>;
  // Keyed by user: local answers initialise once from saved progress and are not overwritten by background refetches.
  return <Onboarding key={me.data.id} me={me.data} />;
}

function Onboarding({ me: d }: { me: MeResponse }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [step, setStep] = useState<Step>(() => (d.onboardingStep && (STEPS as readonly string[]).includes(d.onboardingStep) ? (d.onboardingStep as Step) : 'region'));
  const [profile, setProfile] = useState({ displayName: d.profile.displayName ?? '', country: d.profile.country ?? '', timezone: d.profile.timezone });
  const [goals, setGoals] = useState<Goal[]>(d.goals);
  const [stages, setStages] = useState<LifeStage[]>(d.lifeStages);
  const [modules, setModules] = useState<Record<ModuleKey, boolean>>(d.modules);
  const [cycle, setCycle] = useState({ typicalCycleLength: d.preferences.typicalCycleLength?.toString() ?? '', typicalPeriodLength: d.preferences.typicalPeriodLength?.toString() ?? '', showEstimates: d.preferences.showEstimates ?? true });
  const [consents, setConsents] = useState<ConsentState[] | null>(null);
  const [notif, setNotif] = useState<NotificationPreferencesDto | null>(null);

  useEffect(() => {
    if (step === 'consent' && !consents) api.get<{ current: ConsentState[] }>('/privacy/consents').then((r) => setConsents(r.current)).catch(() => setConsents([]));
    if (step === 'notifications' && !notif) api.get<NotificationPreferencesDto>('/notifications/preferences').then(setNotif).catch(() => undefined);
  }, [step, consents, notif]);

  const go = useMutation({
    mutationFn: async (next: Step | 'done') => {
      if (step === 'region') await api.patch('/me', { displayName: profile.displayName || null, country: profile.country || null, timezone: profile.timezone || undefined });
      if (step === 'goals') {
        await api.put('/me/goals', { goals });
        await api.put('/me/life-stages', { stages });
        await api.put('/me/modules', { modules: MODULES.map((m) => ({ module: m, enabled: modules[m] })) });
      }
      if (step === 'history') await api.patch('/me/preferences', { typicalCycleLength: cycle.typicalCycleLength ? Number(cycle.typicalCycleLength) : null, typicalPeriodLength: cycle.typicalPeriodLength ? Number(cycle.typicalPeriodLength) : null, showEstimates: cycle.showEstimates });
      if (step === 'consent' && consents) await api.post('/privacy/consents', { changes: consents.filter((c) => !c.required).map((c) => ({ purpose: c.purpose, granted: c.granted })) });
      if (step === 'notifications' && notif) await api.put('/notifications/preferences', { ...notif, categories: notif.categories.filter((c) => !c.essential).map(({ category, email, inApp }) => ({ category, email, inApp })) });
      if (next === 'done') return api.post('/onboarding/complete');
      await api.post('/onboarding/progress', { step: next });
      return null;
    },
    onSuccess: async (_r, next) => {
      await qc.invalidateQueries({ queryKey: ['me'] });
      if (next === 'done') {
        toast.success('You’re all set');
        router.replace('/dashboard');
      } else setStep(next);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const idx = STEPS.indexOf(step);
  const next = (idx < STEPS.length - 1 ? STEPS[idx + 1] : 'done') as Step | 'done';
  const back = idx > 0 ? STEPS[idx - 1] : null;
  const toggleStage = (s: LifeStage) => {
    const on = !stages.includes(s);
    setStages(on ? [...stages, s] : stages.filter((x) => x !== s));
    if (on) setModules({ ...modules, ...Object.fromEntries(STAGE_MODULE_SUGGESTIONS[s].map((m) => [m, true])) });
  };

  return (
    <div className="pt-6">
      <ol aria-label="Setup progress" className="mb-6 flex gap-2">
        {STEPS.map((s, i) => <li key={s} className={cn('h-1.5 flex-1 rounded-full', i <= idx ? 'bg-sage-700' : 'bg-line')} aria-current={s === step ? 'step' : undefined}><span className="sr-only">Step {i + 1} of {STEPS.length}</span></li>)}
      </ol>
      <Card className="p-6 sm:p-8">
        {step === 'region' && (
          <section aria-labelledby="h-region" className="space-y-5">
            <div><h1 id="h-region" className="text-2xl font-semibold">Welcome to SheCare</h1><p className="mt-1 text-muted">A few basics so dates and units look right. Everything here is optional except your timezone.</p></div>
            <Field label="What should we call you?" optional>{(p) => <Input {...p} value={profile.displayName} onChange={(e) => setProfile({ ...profile, displayName: e.target.value })} />}</Field>
            <Field label="Country" optional>{(p) => <Select {...p} value={profile.country} onChange={(e) => setProfile({ ...profile, country: e.target.value })}><option value="">Prefer not to say</option>{COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</Select>}</Field>
            <Field label="Timezone" hint="Used for every date in your record. Changing it later never moves past entries.">{(p) => <Input {...p} value={profile.timezone} onChange={(e) => setProfile({ ...profile, timezone: e.target.value })} />}</Field>
            <p className="text-sm text-muted">Language: English. More languages are coming.</p>
          </section>
        )}
        {step === 'goals' && (
          <section aria-labelledby="h-goals" className="space-y-6">
            <div><h1 id="h-goals" className="text-2xl font-semibold">What would you like SheCare to help with?</h1><p className="mt-1 text-muted">Pick any that fit. Your dashboard adapts only to these choices — we never guess from your entries.</p></div>
            <div><p className="mb-2 text-sm font-medium">Goals</p><div className="flex flex-wrap gap-2">{GOALS.map((g) => <Chip key={g} selected={goals.includes(g)} onClick={() => setGoals(goals.includes(g) ? goals.filter((x) => x !== g) : [...goals, g])}>{GOAL_LABELS[g]}</Chip>)}</div></div>
            <div><p className="mb-2 text-sm font-medium">Life stages that fit you now <span className="font-normal text-muted">(optional)</span></p><div className="flex flex-wrap gap-2">{LIFE_STAGES.map((s) => <Chip key={s} selected={stages.includes(s)} onClick={() => toggleStage(s)}>{LIFE_STAGE_LABELS[s]}</Chip>)}</div></div>
            <div>
              <p className="mb-2 text-sm font-medium">Modules on your dashboard</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {MODULES.filter((m) => m !== 'assistant').map((m) => (
                  <label key={m} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-sm">
                    <span>{MODULE_LABELS[m]}</span>
                    <Switch label={MODULE_LABELS[m]} checked={modules[m]} onCheckedChange={(v) => setModules({ ...modules, [m]: v })} />
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">A menstrual cycle is not required. You can change all of this any time without losing records.</p>
            </div>
          </section>
        )}
        {step === 'history' && (
          <section aria-labelledby="h-history" className="space-y-5">
            <div><h1 id="h-history" className="text-2xl font-semibold">Optional cycle details</h1><p className="mt-1 text-muted">Skip this if it doesn’t apply or you’re not sure. It only helps early estimates, which are always labelled.</p></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Typical cycle length (days)" optional hint="15–90">{(p) => <Input {...p} type="number" min={15} max={90} value={cycle.typicalCycleLength} onChange={(e) => setCycle({ ...cycle, typicalCycleLength: e.target.value })} />}</Field>
              <Field label="Typical period length (days)" optional hint="1–15">{(p) => <Input {...p} type="number" min={1} max={15} value={cycle.typicalPeriodLength} onChange={(e) => setCycle({ ...cycle, typicalPeriodLength: e.target.value })} />}</Field>
            </div>
            <div className="rounded-xl border border-line p-4">
              <Switch label="Show period estimates" checked={cycle.showEstimates} onCheckedChange={(v) => setCycle({ ...cycle, showEstimates: v })} />
              <p className="mt-2 text-sm text-muted">Estimates are ranges based only on what you record, and SheCare says so when your history can’t support one. Turn them off if they aren’t useful to you; your records stay exactly the same. You can change this any time in Settings.</p>
            </div>
            <p className="text-sm text-muted">You can add past periods, conditions you want to note, medications and more once you’re in.</p>
          </section>
        )}
        {step === 'consent' && (
          <section aria-labelledby="h-consent" className="space-y-4">
            <div><h1 id="h-consent" className="text-2xl font-semibold">Your privacy choices</h1><p className="mt-1 text-muted">All optional and off by default. Change them any time in the Privacy Center.</p></div>
            {!consents ? <LoadingState rows={3} /> : consents.filter((c) => !c.required).map((c) => (
              <div key={c.purpose} className="flex items-start justify-between gap-4 rounded-2xl border border-line p-4">
                <div><p className="font-medium">{c.title}</p><p className="mt-0.5 text-sm leading-relaxed text-muted">{c.description}</p></div>
                <Switch label={c.title} checked={c.granted} onCheckedChange={(v) => setConsents(consents.map((x) => (x.purpose === c.purpose ? { ...x, granted: v } : x)))} />
              </div>
            ))}
          </section>
        )}
        {step === 'notifications' && (
          <section aria-labelledby="h-notif" className="space-y-4">
            <div><h1 id="h-notif" className="text-2xl font-semibold">Reminders, only if you want them</h1><p className="mt-1 text-muted">Off by default. No streaks, no guilt, and emails never contain health details.</p></div>
            {!notif ? <LoadingState rows={3} /> : notif.categories.filter((c) => !c.essential).map((c) => (
              <div key={c.category} className="flex items-center justify-between gap-4 rounded-2xl border border-line p-4">
                <p className="font-medium">{NOTIFICATION_CATEGORY_LABELS[c.category]}</p>
                <Switch label={NOTIFICATION_CATEGORY_LABELS[c.category]} checked={c.inApp || c.email} onCheckedChange={(v) => setNotif({ ...notif, categories: notif.categories.map((x) => (x.category === c.category ? { ...x, inApp: v, email: v } : x)) })} />
              </div>
            ))}
            <p className="text-xs text-muted">Quiet hours are 22:00–08:00 by default and at most two reminders a day. Adjust in Settings → Notifications.</p>
          </section>
        )}
        <div className="mt-8 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:justify-between">
          <div className="flex gap-2">
            {back && <Button variant="ghost" onClick={() => setStep(back)}>Back</Button>}
            {step !== 'region' && <Button variant="ghost" onClick={() => go.mutate(next)} disabled={go.isPending}>Skip</Button>}
          </div>
          <Button onClick={() => go.mutate(next)} loading={go.isPending}>{next === 'done' ? 'Finish' : 'Continue'}</Button>
        </div>
      </Card>
    </div>
  );
}
