'use client';

import { useQuery } from '@tanstack/react-query';
import { CalendarCheck2, ChevronLeft, ChevronRight, Droplet, Sparkles } from 'lucide-react';
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { addDays, type CalendarItem } from 'shecare-shared';
import { Button } from '@/components/ui/primitives';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cn, formatLocalDate } from '@/lib/utils';

function monthStart(d: string) {
  return `${d.slice(0, 7)}-01`;
}
function addMonths(d: string, n: number) {
  const dt = new Date(`${d}T00:00:00Z`);
  dt.setUTCMonth(dt.getUTCMonth() + n, 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Month calendar (§13.4): always free, keyboard-navigable grid (arrow keys), confirmed and estimated days differ
 * by colour AND pattern AND icon AND screen-reader label. Tapping a day opens the day sheet.
 */
export function CycleCalendar({ today, onSelectDay }: { today: string; onSelectDay: (date: string, items: CalendarItem[]) => void }) {
  const [month, setMonth] = useState(monthStart(today));
  const gridStart = useMemo(() => {
    const first = new Date(`${month}T00:00:00Z`);
    const offset = (first.getUTCDay() + 6) % 7; // Monday first
    return addDays(month, -offset);
  }, [month]);
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)), [gridStart]);
  const q = useQuery({ queryKey: ['calendar', gridStart], queryFn: () => api.get<{ items: CalendarItem[]; today: string; ongoingPeriodId: string | null }>('/cycles/calendar', { query: { from: gridStart, to: days[41] } }) });
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarItem[]>();
    for (const i of q.data?.items ?? []) m.set(i.date, [...(m.get(i.date) ?? []), i]);
    return m;
  }, [q.data]);
  const [focus, setFocus] = useState(today);
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const move = (e: KeyboardEvent, d: string) => {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!delta) return;
    e.preventDefault();
    const next = addDays(d, delta);
    if (next.slice(0, 7) !== month.slice(0, 7)) setMonth(monthStart(next));
    setFocus(next);
    requestAnimationFrame(() => refs.current.get(next)?.focus());
  };

  const label = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}T00:00:00Z`));
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-semibold" aria-live="polite">{label}</h2>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="h-5 w-5" /></Button>
          <Button variant="outline" size="sm" onClick={() => { setMonth(monthStart(today)); setFocus(today); }}>Today</Button>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="h-5 w-5" /></Button>
        </div>
      </div>
      {q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <LoadingState rows={4} label="Loading calendar" />
      ) : (
        <div role="grid" aria-label={`Calendar, ${label}`} className="select-none">
          <div role="row" className="grid grid-cols-7 gap-1 pb-1 text-center text-xs font-medium text-muted">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span role="columnheader" key={d}>{d}</span>)}
          </div>
          {Array.from({ length: 6 }, (_, w) => (
            <div role="row" key={w} className="grid grid-cols-7 gap-1">
              {days.slice(w * 7, w * 7 + 7).map((d) => {
                const items = byDay.get(d) ?? [];
                const confirmed = items.find((i) => i.kind === 'confirmed_period');
                const spotting = items.some((i) => i.kind === 'spotting');
                const estimated = items.find((i) => i.kind === 'estimated_period');
                const inMonth = d.slice(0, 7) === month.slice(0, 7);
                const sr = [formatLocalDate(d, { weekday: 'long', day: 'numeric', month: 'long' }), confirmed && 'period, confirmed by you', spotting && 'spotting', estimated && `estimated period window, ${estimated.kind === 'estimated_period' ? estimated.confidence : ''} confidence`, d === today && 'today'].filter(Boolean).join(', ');
                return (
                  <div role="gridcell" key={d}>
                    <button
                      ref={(el) => { if (el) refs.current.set(d, el); }}
                      tabIndex={d === focus ? 0 : -1}
                      aria-label={sr}
                      onKeyDown={(e) => move(e, d)}
                      onFocus={() => setFocus(d)}
                      onClick={() => onSelectDay(d, items)}
                      className={cn(
                        'relative flex aspect-square w-full flex-col items-center justify-center rounded-xl text-sm transition-shadow focus-visible:z-10 sm:aspect-[1.15]',
                        // Out-of-month days are muted but still meet 4.5:1 contrast.
                        inMonth ? 'text-charcoal' : 'text-muted font-light',
                        confirmed ? 'confirmed-fill font-semibold text-blush-800' : estimated ? 'estimate-hatch border border-dashed border-lavender-600/50 text-lavender-600' : 'bg-white hover:bg-sand',
                        d === today && 'z-[1] ring-2 ring-sage-700 ring-offset-1',
                      )}
                    >
                      <span>{Number(d.slice(8))}</span>
                      <span className="mt-0.5 flex h-3 items-center gap-0.5" aria-hidden>
                        {confirmed && <CalendarCheck2 className="h-3 w-3" />}
                        {estimated && !confirmed && <Sparkles className="h-3 w-3" />}
                        {spotting && <Droplet className="h-3 w-3 text-blush-600" />}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted" aria-label="Legend">
        <li className="flex items-center gap-1.5"><span className="confirmed-fill h-4 w-4 rounded" aria-hidden /><CalendarCheck2 className="h-3.5 w-3.5" aria-hidden /> Period — confirmed by you</li>
        <li className="flex items-center gap-1.5"><span className="estimate-hatch h-4 w-4 rounded border border-dashed border-lavender-600/50" aria-hidden /><Sparkles className="h-3.5 w-3.5" aria-hidden /> Estimated window</li>
        <li className="flex items-center gap-1.5"><Droplet className="h-3.5 w-3.5 text-blush-600" aria-hidden /> Spotting</li>
      </ul>
    </div>
  );
}
