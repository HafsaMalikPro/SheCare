'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useInvalidateRecords } from '@/components/layout/quick-log';
import { Badge, Button, Card, CardTitle, Field, Select } from '@/components/ui/primitives';
import { Notice } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { formatInstant, pretty } from '@/lib/utils';

interface Created { id: string; headers: string[]; fields: { key: string; required: boolean }[]; suggestedMapping: Record<string, string>; rowCount: number }
interface Preview { total: number; valid: number; duplicates: number; invalid: number; rows: { row: number; values: Record<string, unknown>; errors: string[]; duplicate: boolean }[] }

/** Historical import (FR-IMP-*): upload CSV → map columns → preview with duplicates → commit; undo as a batch. */
export function ImportSection() {
  const qc = useQueryClient();
  const invalidate = useInvalidateRecords();
  const [kind, setKind] = useState<'periods' | 'symptoms'>('periods');
  const [job, setJob] = useState<Created | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const list = useQuery({ queryKey: ['imports'], queryFn: () => api.get<{ id: string; kind: string; fileName: string; status: string; rowCount: number; result: { created?: number } | null; createdAt: string }[]>('/imports') });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > 2_000_000) throw new Error('Files up to 2 MB can be imported at once.');
      return api.post<Created>('/imports', { kind, fileName: file.name, csv: await file.text() });
    },
    onSuccess: (r) => { setJob(r); setMapping(r.suggestedMapping); setPreview(null); },
    onError: (e) => toast.error(e instanceof Error && !('code' in e) ? e.message : errorMessage(e)),
  });
  const doPreview = useMutation({ mutationFn: () => api.post<Preview>(`/imports/${job!.id}/preview`, { mapping }), onSuccess: setPreview, onError: (e) => toast.error(errorMessage(e)) });
  const commit = useMutation({ mutationFn: () => api.post<{ created: number }>(`/imports/${job!.id}/commit`, { mapping, skipDuplicates: true }), onSuccess: async (r) => { toast.success(`Imported ${r.created} records`); setJob(null); setPreview(null); qc.invalidateQueries({ queryKey: ['imports'] }); await invalidate(); }, onError: (e) => toast.error(errorMessage(e)) });
  const undo = useMutation({ mutationFn: (id: string) => api.post<{ removed: number }>(`/imports/${id}/undo`), onSuccess: async (r) => { toast.success(`Removed ${r.removed} imported records`); qc.invalidateQueries({ queryKey: ['imports'] }); await invalidate(); }, onError: (e) => toast.error(errorMessage(e)) });
  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>Import from a CSV file</CardTitle>
        <p className="mb-4 text-sm text-muted">Export from your previous app or spreadsheet, then map the columns. Nothing is saved until you confirm, imported entries are labelled, and you can undo an import.</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="What does the file contain?" className="sm:w-64">{(f) => <Select {...f} value={kind} onChange={(e) => { setKind(e.target.value as never); setJob(null); }}><option value="periods">Periods (start, end, notes)</option><option value="symptoms">Symptoms (date, symptom, severity, notes)</option></Select>}</Field>
          <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-sage-700 px-5 text-[15px] font-medium text-white hover:bg-sage-800">
            <Upload className="h-4 w-4" aria-hidden /> Choose CSV
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && upload.mutate(e.target.files[0])} />
          </label>
        </div>
        {job && (
          <div className="mt-6 space-y-4 border-t border-line pt-5">
            <p className="text-sm">{job.rowCount} rows found. Match each field to a column:</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {job.fields.map((f) => (
                <Field key={f.key} label={pretty(f.key)} optional={!f.required}>{(p) => <Select {...p} value={mapping[f.key] ?? ''} onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}><option value="">—</option>{job.headers.map((h) => <option key={h} value={h}>{h}</option>)}</Select>}</Field>
              ))}
              <Field label="Date format">{(p) => <Select {...p} value={mapping.dateFormat ?? 'YYYY-MM-DD'} onChange={(e) => setMapping({ ...mapping, dateFormat: e.target.value })}>{['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'].map((d) => <option key={d}>{d}</option>)}</Select>}</Field>
            </div>
            <Button variant="outline" onClick={() => doPreview.mutate()} loading={doPreview.isPending}>Preview</Button>
          </div>
        )}
        {preview && (
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap gap-2 text-sm"><Badge tone="sage">{preview.valid} valid</Badge><Badge tone="amber">{preview.duplicates} duplicates (skipped)</Badge><Badge tone="danger">{preview.invalid} with problems (skipped)</Badge></div>
            <div className="max-h-72 overflow-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-sand"><tr><th className="p-2 text-left">Row</th><th className="p-2 text-left">Values</th><th className="p-2 text-left">Status</th></tr></thead>
                <tbody>{preview.rows.map((r) => <tr key={r.row} className="border-t border-line/70"><td className="p-2">{r.row}</td><td className="p-2">{Object.entries(r.values).filter(([k, v]) => v !== null && k !== 'newCustomSymptom').map(([k, v]) => `${pretty(k)}: ${v}`).join(' · ')}</td><td className="p-2">{r.errors.length ? <span className="text-danger">{r.errors.join('; ')}</span> : r.duplicate ? 'Duplicate' : 'OK'}</td></tr>)}</tbody>
              </table>
            </div>
            <Button onClick={() => commit.mutate()} disabled={!preview.valid} loading={commit.isPending}>Import {preview.valid - (kind === 'periods' ? 0 : 0)} records</Button>
          </div>
        )}
      </Card>
      <Card>
        <CardTitle>Past imports</CardTitle>
        {!list.data?.length ? <p className="text-sm text-muted">No imports yet.</p> : (
          <ul className="space-y-2">{list.data.map((i) => <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm"><span>{i.fileName} · {pretty(i.kind)} · {formatInstant(i.createdAt)} <Badge>{pretty(i.status)}</Badge>{i.result?.created !== undefined ? ` · ${i.result.created} records` : ''}</span>{i.status === 'committed' && <Button size="sm" variant="outline" onClick={() => undo.mutate(i.id)} loading={undo.isPending}>Undo</Button>}</li>)}</ul>
        )}
        <div className="mt-4"><Notice>Imported records are marked “Imported” in your history so you can always tell where they came from.</Notice></div>
      </Card>
    </div>
  );
}
