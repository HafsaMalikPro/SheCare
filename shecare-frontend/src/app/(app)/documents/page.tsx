'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DOCUMENT_MAX_BYTES, DOCUMENT_MIME_TYPES, type DocumentDto } from 'shecare-shared';
import { ModuleGate } from '@/components/layout/app-shell';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Badge, Button, Card, Field, Select } from '@/components/ui/primitives';
import { EmptyState, PageHeader, QueryView } from '@/components/ui/states';
import { api, errorMessage, newIdempotencyKey, uploadToSignedUrl } from '@/lib/api';
import { bytes, formatInstant, pretty } from '@/lib/utils';

/** Private documents (§11.6): validate → signed upload → complete → scan → signed download. */
export default function DocumentsPage() {
  const qc = useQueryClient();
  const [category, setCategory] = useState('other');
  const [progress, setProgress] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['documents'], queryFn: () => api.get<DocumentDto[]>('/documents'), refetchInterval: (s) => ((s.state.data ?? []).some((d) => d.status === 'pending_scan') ? 3000 : false) });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!(DOCUMENT_MIME_TYPES as readonly string[]).includes(file.type)) throw new Error('Upload a PDF, PNG, JPEG or WebP file.');
      if (file.size > DOCUMENT_MAX_BYTES) throw new Error('Files can be up to 15 MB.');
      const { documentId, upload: u } = await api.post<{ documentId: string; upload: { url: string; headers: Record<string, string> } }>('/documents/upload-url', { fileName: file.name, mimeType: file.type, sizeBytes: file.size, category }, { idempotencyKey: newIdempotencyKey() });
      setProgress(0);
      await uploadToSignedUrl(u, file, setProgress);
      return api.post<DocumentDto>('/documents/complete', { documentId });
    },
    onSuccess: () => { toast.success('Uploaded. We’re checking the file — it will be available shortly.'); qc.invalidateQueries({ queryKey: ['documents'] }); },
    onError: (e) => toast.error(e instanceof Error && !('code' in e) ? e.message : errorMessage(e)),
    onSettled: () => setProgress(null),
  });
  const download = useMutation({ mutationFn: (id: string) => api.get<{ url: string }>(`/documents/${id}/download-url`), onSuccess: (r) => window.location.assign(r.url), onError: (e) => toast.error(errorMessage(e)) });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/documents/${id}`), onSuccess: () => { setDeleting(null); qc.invalidateQueries({ queryKey: ['documents'] }); } });
  return (
    <ModuleGate module="documents" label="Documents">
      <PageHeader title="Documents" description="Clinic letters, results and images, stored privately. Only you can download them, through short-lived links." />
      <Card className="mb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Type" className="sm:w-56">{(p) => <Select {...p} value={category} onChange={(e) => setCategory(e.target.value)}>{['lab_result', 'imaging', 'letter', 'prescription', 'other'].map((c) => <option key={c} value={c}>{pretty(c)}</option>)}</Select>}</Field>
          <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-sage-700 px-5 text-[15px] font-medium text-white hover:bg-sage-800 has-[input:disabled]:opacity-50">
            <FileUp className="h-4 w-4" aria-hidden /> {upload.isPending ? (progress !== null ? `Uploading ${progress}%` : 'Preparing…') : 'Upload a file'}
            <input type="file" accept={DOCUMENT_MIME_TYPES.join(',')} className="sr-only" disabled={upload.isPending} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ''; }} />
          </label>
        </div>
        <p className="mt-3 text-xs text-muted">PDF, PNG, JPEG or WebP up to 15 MB. Files are checked before they become available. SheCare does not read or interpret your documents.</p>
      </Card>
      <QueryView query={q} empty={(d) => (d.length ? null : <EmptyState title="No documents yet" body="Upload a letter or result to keep it alongside your records." />)}>
        {(docs) => (
          <ul className="space-y-2.5">
            {docs.map((d) => (
              <li key={d.id}>
                <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">{d.fileName} <Badge tone={d.status === 'available' ? 'sage' : d.status === 'rejected' ? 'danger' : 'amber'}>{d.status === 'pending_scan' ? 'Checking…' : pretty(d.status)}</Badge></p>
                    <p className="text-sm text-muted">{pretty(d.category)} · {bytes(d.sizeBytes)} · {formatInstant(d.createdAt)}</p>
                    {d.rejectionReason && <p className="text-sm text-danger">{d.rejectionReason}</p>}
                  </div>
                  <div className="flex gap-1">
                    {d.status === 'available' && <Button size="sm" onClick={() => download.mutate(d.id)}><Download className="h-4 w-4" /> Download</Button>}
                    <Button size="icon" variant="ghost" aria-label={`Delete ${d.fileName}`} onClick={() => setDeleting(d.id)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} title="Delete this document?" body="The file is permanently removed from storage." confirmLabel="Delete" danger loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting)} />
    </ModuleGate>
  );
}
