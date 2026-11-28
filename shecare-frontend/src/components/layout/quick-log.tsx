'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { MOOD_TAGS, type MeResponse, type SymptomDefinitionDto } from 'shecare-shared';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { api, errorMessage } from '@/lib/api';
import { clearDraft, draftKey, loadDraft, registerActiveDraft, saveDraft } from '@/lib/drafts';
import { cn, pretty, todayLocal } from '@/lib/utils';
import { Dialog } from '../ui/dialog';
import { Button, Chip, Field, Input, ScalePicker, Textarea } from '../ui/primitives';
import { LoadingState } from '../ui/states';

export interface CustomSymptom {
  id: string;
  name: string;
  category: string;
  archivedAt: string | null;
}
export interface Favourite {
  id: string;
  symptomDefinitionId: string | null;
  customSymptomId: string | null;
  name: string;
}

export function useSymptomCatalog() {
  const defs = useQuery({ queryKey: ['symptom-definitions'], queryFn: () => api.get<SymptomDefinitionDto[]>('/symptom-definitions'), staleTime: 3_600_000 });
  const custom = useQuery({ queryKey: ['custom-symptoms'], queryFn: () => api.get<CustomSymptom[]>('/custom-symptoms') });
  const favs = useQuery({ queryKey: ['symptom-favourites'], queryFn: () => api.get<Favourite[]>('/symptom-favourites') });
  return { defs, custom, favs };
}

/** Invalidate every view that shows records after a write. */
export function useInvalidateRecords() {
  const qc = useQueryClient();
  return () => Promise.all(['timeline', 'symptoms', 'period-entries', 'calendar', 'prediction', 'insights', 'records', 'cycles'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

type Tab = 'symptoms' | 'period' | 'mood' | 'sleep';
type Pick = { key: string; symptomDefinitionId?: string; customSymptomId?: string; name: string; severity: number | null };
interface Draft {
  date: string;
  time: string;
  notes: string;
  picks: Pick[];
}

/** Quick log (§13.4): one tap for favourites, multi-select, optional severity and notes, autosaved draft, works at 360px. */
export function QuickLogSheet({ open, onOpenChange, me }: { open: boolean; onOpenChange: (o: boolean) => void; me: MeResponse }) {
  const tz = me.profile.timezone;
  const [tab, setTab] = useState<Tab>(me.modules.symptoms ? 'symptoms' : me.modules.mood ? 'mood' : 'period');
  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: 'symptoms', label: 'Symptoms', show: me.modules.symptoms },
    { key: 'period', label: 'Period', show: me.modules.cycle },
    { key: 'mood', label: 'Mood', show: me.modules.mood },
    { key: 'sleep', label: 'Sleep', show: me.modules.sleep },
  ];
  const shown = tabs.filter((t) => t.show);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Quick log" description="Only the date and what you’re logging are required." wide>
      {shown.length > 1 && (
        <div role="tablist" aria-label="What to log" className="mb-5 flex gap-1 overflow-x-auto rounded-full bg-sand p-1">
          {shown.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cn('flex-1 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap', tab === t.key ? 'bg-white shadow-sm' : 'text-muted')}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 && <p className="text-muted">Turn on symptoms, mood, sleep or cycle in Settings → Modules to use quick log.</p>}
      {tab === 'symptoms' && me.modules.symptoms && <SymptomQuickLog tz={tz} onDone={() => onOpenChange(false)} />}
      {tab === 'period' && me.modules.cycle && <PeriodQuickLog tz={tz} onDone={() => onOpenChange(false)} />}
      {tab === 'mood' && me.modules.mood && <MoodQuickLog tz={tz} onDone={() => onOpenChange(false)} />}
      {tab === 'sleep' && me.modules.sleep && <SleepQuickLog tz={tz} onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}

export function SymptomQuickLog({ tz, onDone, defaultDate }: { tz: string; onDone?: () => void; defaultDate?: string }) {
  const { defs, custom, favs } = useSymptomCatalog();
  const invalidate = useInvalidateRecords();
  const [idemKey, renewIdemKey] = useIdempotencyKey();
  const key = draftKey('quick-symptoms');
  const [draft, setDraft] = useState<Draft>(() => loadDraft<Draft>(key) ?? { date: defaultDate ?? todayLocal(tz), time: '', notes: '', picks: [] });
  const [showAll, setShowAll] = useState(false);
  // Keep a draft only while there is something worth restoring; an empty or just-saved form leaves nothing behind.
  useEffect(() => (draft.picks.length || draft.notes.trim() ? saveDraft(key, draft) : clearDraft(key)), [draft, key]);
  useEffect(() => registerActiveDraft(key, () => draft), [draft, key]);
  const save = useMutation({
    mutationFn: () => api.post('/symptoms/batch', { localDate: draft.date, time: draft.time || null, notes: draft.notes || null, items: draft.picks.map((p) => ({ symptomDefinitionId: p.symptomDefinitionId ?? null, customSymptomId: p.customSymptomId ?? null, severity: p.severity })) }, { idempotencyKey: idemKey }),
    onSuccess: async () => {
      renewIdemKey();
      clearDraft(key);
      setDraft({ date: todayLocal(tz), time: '', notes: '', picks: [] });
      toast.success('Saved to your timeline');
      await invalidate();
      onDone?.();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const options = useMemo(() => {
    const list: Omit<Pick, 'severity'>[] = [];
    for (const f of favs.data ?? []) list.push({ key: f.symptomDefinitionId ?? `c:${f.customSymptomId}`, symptomDefinitionId: f.symptomDefinitionId ?? undefined, customSymptomId: f.customSymptomId ?? undefined, name: f.name });
    const favKeys = new Set(list.map((l) => l.key));
    const rest = [...(custom.data ?? []).filter((c) => !c.archivedAt).map((c) => ({ key: `c:${c.id}`, customSymptomId: c.id, name: c.name })), ...(defs.data ?? []).map((d) => ({ key: d.id, symptomDefinitionId: d.id, name: d.name }))].filter((o) => !favKeys.has(o.key));
    return { favourites: list, rest };
  }, [defs.data, custom.data, favs.data]);
  if (defs.isPending) return <LoadingState rows={2} />;
  const toggle = (o: Omit<Pick, 'severity'>) => setDraft((d) => ({ ...d, picks: d.picks.some((p) => p.key === o.key) ? d.picks.filter((p) => p.key !== o.key) : [...d.picks, { ...o, severity: null }] }));
  const visibleRest = showAll ? options.rest : options.rest.slice(0, options.favourites.length ? 10 : 16);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">{(p) => <Input {...p} type="date" max={todayLocal(tz)} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />}</Field>
        <Field label="Time" optional>{(p) => <Input {...p} type="time" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} />}</Field>
      </div>
      {options.favourites.length > 0 && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Star className="h-4 w-4 text-amber-500" aria-hidden /> Favourites</p>
          <div className="flex flex-wrap gap-2">
            {options.favourites.map((o) => <Chip key={o.key} selected={draft.picks.some((p) => p.key === o.key)} onClick={() => toggle(o)}>{o.name}</Chip>)}
          </div>
        </div>
      )}
      <div>
        <p className="mb-2 text-sm font-medium">Symptoms</p>
        <div className="flex flex-wrap gap-2">
          {visibleRest.map((o) => <Chip key={o.key} selected={draft.picks.some((p) => p.key === o.key)} onClick={() => toggle(o)}>{o.name}</Chip>)}
          {options.rest.length > visibleRest.length && <Button variant="link" size="sm" onClick={() => setShowAll(true)}>Show all {options.rest.length}</Button>}
        </div>
      </div>
      {draft.picks.length > 0 && (
        <div className="space-y-3 rounded-2xl bg-sand/60 p-4">
          <p className="text-sm font-medium">How strong? <span className="font-normal text-muted">(optional, 1 = mild, 5 = severe)</span></p>
          {draft.picks.map((p) => (
            <div key={p.key} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm">{p.name}</span>
              <ScalePicker name={`Severity for ${p.name}`} value={p.severity} onChange={(v) => setDraft((d) => ({ ...d, picks: d.picks.map((x) => (x.key === p.key ? { ...x, severity: v } : x)) }))} />
            </div>
          ))}
        </div>
      )}
      <Field label="Notes" optional>{(p) => <Textarea {...p} rows={2} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Context, triggers, anything you want to remember" />}</Field>
      <Button className="w-full" size="lg" disabled={!draft.picks.length} loading={save.isPending} onClick={() => save.mutate()}>
        Save {draft.picks.length > 1 ? `${draft.picks.length} symptoms` : 'symptom'}
      </Button>
    </div>
  );
}

function PeriodQuickLog({ tz, onDone }: { tz: string; onDone: () => void }) {
  const invalidate = useInvalidateRecords();
  const [idemKey, renewIdemKey] = useIdempotencyKey();
  const [start, setStart] = useState(todayLocal(tz));
  const [end, setEnd] = useState('');
  const save = useMutation({
    mutationFn: () => api.post('/period-entries', { startDate: start, endDate: end || null }, { idempotencyKey: idemKey }),
    onSuccess: async () => {
      renewIdemKey();
      toast.success('Period saved. Your estimate will update.');
      await invalidate();
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Started">{(p) => <Input {...p} type="date" max={todayLocal(tz)} value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Ended" optional hint="Leave empty while ongoing">{(p) => <Input {...p} type="date" min={start} max={todayLocal(tz)} value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
      </div>
      <Button className="w-full" size="lg" loading={save.isPending} onClick={() => save.mutate()}>Save period</Button>
    </div>
  );
}

function MoodQuickLog({ tz, onDone }: { tz: string; onDone: () => void }) {
  const invalidate = useInvalidateRecords();
  const [idemKey, renewIdemKey] = useIdempotencyKey();
  const [mood, setMood] = useState<number | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const save = useMutation({
    mutationFn: () => api.post('/mood-logs', { localDate: todayLocal(tz), mood, tags }, { idempotencyKey: idemKey }),
    onSuccess: async () => {
      renewIdemKey();
      toast.success('Mood saved');
      await invalidate();
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-medium">How are you feeling today? <span className="font-normal text-muted">1 = very low, 5 = very good</span></p>
        <ScalePicker name="Mood" value={mood} onChange={setMood} labels={['Very low', 'Low', 'Okay', 'Good', 'Very good']} />
      </div>
      <div className="flex flex-wrap gap-2">
        {MOOD_TAGS.map((t) => <Chip key={t} selected={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{pretty(t)}</Chip>)}
      </div>
      <Button className="w-full" size="lg" disabled={!mood} loading={save.isPending} onClick={() => save.mutate()}>Save mood</Button>
    </div>
  );
}

function SleepQuickLog({ tz, onDone }: { tz: string; onDone: () => void }) {
  const invalidate = useInvalidateRecords();
  const [idemKey, renewIdemKey] = useIdempotencyKey();
  const [hours, setHours] = useState('7.5');
  const [quality, setQuality] = useState<number | null>(null);
  const save = useMutation({
    mutationFn: () => api.post('/sleep-logs', { localDate: todayLocal(tz), durationMinutes: Math.round(Number(hours) * 60), quality }, { idempotencyKey: idemKey }),
    onSuccess: async () => {
      renewIdemKey();
      toast.success('Sleep saved');
      await invalidate();
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-5">
      <Field label="Hours slept last night">{(p) => <Input {...p} type="number" inputMode="decimal" min={0} max={24} step={0.25} value={hours} onChange={(e) => setHours(e.target.value)} />}</Field>
      <div>
        <p className="mb-2 text-sm font-medium">Quality <span className="font-normal text-muted">(optional)</span></p>
        <ScalePicker name="Sleep quality" value={quality} onChange={setQuality} />
      </div>
      <Button className="w-full" size="lg" disabled={!hours || Number.isNaN(Number(hours))} loading={save.isPending} onClick={() => save.mutate()}>Save sleep</Button>
    </div>
  );
}
