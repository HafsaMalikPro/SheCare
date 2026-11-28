'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/primitives';
import { formatLocalDate } from '@/lib/utils';

export interface Point {
  date: string;
  value: number | null;
  count?: number;
  disturbed?: boolean;
}

/**
 * One-series trend chart (§13.5): sample size, date range and caveat always shown; a table view is one click
 * away; 2px line / thin bars, recessive grid, hover tooltip. Single series → the title names it (no legend).
 */
export function TrendChart({ title, points, unit, kind = 'line', sampleSize, from, to, caveat, yDomain }: { title: string; points: Point[]; unit: string; kind?: 'line' | 'bar'; sampleSize: number; from: string; to: string; caveat: string; yDomain?: [number | 'auto', number | 'auto'] }) {
  const [table, setTable] = useState(false);
  const data = points.map((p) => ({ ...p, label: formatLocalDate(p.date, { day: 'numeric', month: 'short' }) }));
  const axis = { stroke: '#5f5670', fontSize: 12, tickLine: false, axisLine: false } as const;
  return (
    <figure className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <figcaption className="font-sans text-base font-semibold">{title}</figcaption>
          <p className="text-xs text-muted">{sampleSize} {sampleSize === 1 ? 'entry' : 'entries'} · {formatLocalDate(from)} – {formatLocalDate(to)}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'Show chart' : 'Show table'}</Button>
      </div>
      {points.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">Not enough entries in this period.</p>
      ) : table ? (
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Date</th><th className="py-1 text-right font-medium">Value ({unit})</th></tr></thead>
            <tbody>{points.map((p) => <tr key={p.date} className="border-t border-line/70"><td className="py-1.5">{formatLocalDate(p.date)}</td><td className="text-right">{p.value ?? '—'}{p.disturbed ? ' (possibly disturbed)' : ''}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="h-56" role="img" aria-label={`${title}: ${points.length} points from ${from} to ${to}. Use “Show table” for values.`}>
          <ResponsiveContainer width="100%" height="100%">
            {kind === 'bar' ? (
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                <CartesianGrid stroke="#ece4f6" vertical={false} />
                <XAxis dataKey="label" {...axis} minTickGap={24} />
                <YAxis {...axis} allowDecimals={false} domain={yDomain} />
                <Tooltip cursor={{ fill: '#f7f2fe' }} formatter={(v) => [`${v} ${unit}`, title]} />
                <Bar dataKey="value" fill="#7f55d1" radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            ) : (
              <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                <CartesianGrid stroke="#ece4f6" vertical={false} />
                <XAxis dataKey="label" {...axis} minTickGap={24} />
                <YAxis {...axis} domain={yDomain ?? ['auto', 'auto']} />
                <Tooltip formatter={(v) => [`${v} ${unit}`, title]} />
                <Line type="monotone" dataKey="value" stroke="#7f55d1" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: '#b23f86' }} activeDot={{ r: 6 }} connectNulls />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">{caveat}</p>
    </figure>
  );
}
