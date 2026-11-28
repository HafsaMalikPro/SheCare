'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { RECORD_TYPE_LABELS, RECORD_TYPES, type RecordType, type ReportDto, type ReportPreview } from 'shecare-shared';
import { Badge, Button, Card, CardTitle, Chip, Field, Input, Select } from '@/components/ui/primitives';
import { ErrorState, LoadingState, Notice, PageHeader } from '@/components/ui/states';
import { useMe } from '@/hooks/use-me';
import { api, errorMessage } from '@/lib/api';
import { bytes, daysBefore, formatInstant, formatLocalDate, pretty, todayLocal } from '@/lib/utils';

const DEFAULT: RecordType[] = ['period', 'symptom', 'mood', 'sleep', 'medication', 'medication_log', 'appointment'];

/** Reports (§13.4): range + categories, preview, async progress, download, caveats. Basic reports are always free. */
export default function ReportsPage() {
  const me = useMe();
  const qc = useQueryClient();
  const today = todayLocal(me.data?.profile.timezone ?? 'UTC');
  const [from, setFrom] = useState(daysBefore(today, 90));
  const [to, setTo] = useState(today);
  const [cats, setCats] = useState<RecordType[]>(DEFAULT);
  const [format, setFormat] = useState<'pdf' | 'csv'>('pdf');
  const [template, setTemplate] = useState<'basic' | 'doctor'>('doctor');
  const [includeNotes, setIncludeNotes] = useState(true);
  const [all, setAll] = useState(false);
  const preview = useQuery({ queryKey: ['report-preview', from, to, cats], queryFn: () => api.get<ReportPreview>('/reports/preview', { query: { from, to, categories: cats } }), enabled: cats.length > 0 && from <= to });
  const reports = useQuery({ queryKey: ['reports'], queryFn: () => api.get<ReportDto[]>('/reports'), refetchInterval: (q) => ((q.state.data ?? []).some((r) => r.status === 'queued' || r.status === 'processing') ? 2500 : false) });
  const create = useMutation({ mutationFn: () => api.post<ReportDto>('/reports', { from, to, categories: cats, format, template: format === 'pdf' ? template : 'basic', includeNotes }), onSuccess: () => { toast.success('Preparing your report…'); qc.invalidateQueries({ queryKey: ['reports'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/reports/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['reports'] }) });
  const download = async (id: string) => {
    try {
      const r = await api.get<ReportDto>(`/reports/${id}`);
      if (r.download) window.location.assign(r.download.url);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const types = all ? RECORD_TYPES : Array.from(new Set([...DEFAULT, ...(['pcos_journal', 'condition', 'menopause_episode', 'trigger', 'treatment', 'bbt', 'lh_test', 'pregnancy_event', 'postpartum_journal', 'metric'] as RecordType[])]));
  return (
    <>
      <PageHeader title="Reports & export" description="Create a summary for an appointment. It contains only the records and dates you choose." />
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardTitle>1. Choose what to include</CardTitle>
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">{(p) => <Input {...p} type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
              <Field label="To">{(p) => <Input {...p} type="date" min={from} max={today} value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
            </div>
            <div className="flex flex-wrap gap-2">{[30, 90, 180, 365].map((d) => <Chip key={d} onClick={() => { setFrom(daysBefore(today, d)); setTo(today); }}>Last {d === 365 ? 'year' : `${d} days`}</Chip>)}</div>
            <div>
              <p className="mb-2 text-sm font-medium">Categories</p>
              <div className="flex flex-wrap gap-2">{types.map((t) => <Chip key={t} selected={cats.includes(t)} onClick={() => setCats(cats.includes(t) ? cats.filter((x) => x !== t) : [...cats, t])}>{RECORD_TYPE_LABELS[t]}</Chip>)}</div>
              <Button variant="link" size="sm" className="mt-1" onClick={() => setAll(!all)}>{all ? 'Fewer categories' : 'All categories'}</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Format">{(p) => <Select {...p} value={format} onChange={(e) => setFormat(e.target.value as never)}><option value="pdf">PDF (for printing or sharing)</option><option value="csv">CSV (spreadsheet)</option></Select>}</Field>
              {format === 'pdf' && <Field label="Layout">{(p) => <Select {...p} value={template} onChange={(e) => setTemplate(e.target.value as never)}><option value="doctor">Summary for your clinician</option><option value="basic">Simple list</option></Select>}</Field>}
            </div>
            <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-sage-700" checked={includeNotes} onChange={(e) => setIncludeNotes(e.target.checked)} /> Include my free-text notes</label>
          </div>
        </Card>
        <Card>
          <CardTitle>2. Preview</CardTitle>
          {!cats.length ? <p className="text-sm text-muted">Choose at least one category.</p> : preview.isPending ? <LoadingState rows={3} /> : preview.isError ? <ErrorState error={preview.error} onRetry={() => preview.refetch()} /> : (
            <div className="space-y-3">
              <p className="text-sm">{preview.data.totalRecords} records between {formatLocalDate(preview.data.from)} and {formatLocalDate(preview.data.to)}.</p>
              <ul className="space-y-2">{preview.data.sections.map((s) => <li key={s.type} className="rounded-xl bg-sand/60 p-3 text-sm"><p className="font-medium">{s.label} <Badge>{s.count}</Badge></p>{s.sample.map((x, i) => <p key={i} className="text-muted">{formatLocalDate(x.localDate, { day: 'numeric', month: 'short' })} — {x.title}</p>)}</li>)}</ul>
              <Notice tone="caution"><ul className="list-disc ps-4">{preview.data.caveats.map((c) => <li key={c}>{c}</li>)}</ul></Notice>
              <Button className="w-full" onClick={() => create.mutate()} disabled={!preview.data.totalRecords} loading={create.isPending}><FileText className="h-4 w-4" /> Create {format.toUpperCase()}</Button>
            </div>
          )}
        </Card>
      </div>
      <h2 className="mt-10 mb-4 text-2xl font-semibold">Your reports</h2>
      {reports.isPending ? <LoadingState rows={2} /> : reports.isError ? <ErrorState error={reports.error} onRetry={() => reports.refetch()} /> : !reports.data.length ? <p className="text-sm text-muted">No reports yet. Reports are stored privately and expire after 30 days.</p> : (
        <ul className="space-y-2.5">
          {reports.data.map((r) => (
            <li key={r.id}>
              <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{formatLocalDate(r.from)} – {formatLocalDate(r.to)} · {r.format.toUpperCase()} {r.template === 'doctor' && '(clinician summary)'} <Badge tone={r.status === 'ready' ? 'sage' : r.status === 'failed' ? 'danger' : 'amber'}>{pretty(r.status)}</Badge></p>
                  <p className="text-sm text-muted">{r.categories.map((c) => RECORD_TYPE_LABELS[c]).join(', ')} · created {formatInstant(r.createdAt)}{r.sizeBytes ? ` · ${bytes(r.sizeBytes)}` : ''}</p>
                  {r.error && <p className="text-sm text-danger">{r.error}</p>}
                </div>
                <div className="flex gap-1">
                  {r.status === 'ready' && <Button size="sm" onClick={() => download(r.id)}><Download className="h-4 w-4" /> Download</Button>}
                  <Button size="icon" variant="ghost" aria-label="Delete report" onClick={() => del.mutate(r.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-sm text-muted">Need everything? Request a full data export in the <a className="underline" href="/privacy">Privacy Center</a>.</p>
    </>
  );
}
