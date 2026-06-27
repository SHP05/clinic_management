'use client';
// ── Prescriptions list page ───────────────────────────────────
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useDebounce } from 'use-debounce';
import { FileText, Plus, Search, Eye, Printer, Copy, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Input, Badge, Card, CardContent, EmptyState, PageLoader } from '@/components/ui';
import { usePrescriptions, useRepeatPrescription, usePrintPrescription } from '@/hooks/usePrescriptions';
import { formatDate, cn } from '@/lib/utils';
import { toast } from 'sonner';
import apiClient from '@/lib/api-client';

const statusStyle: Record<string, 'success' | 'warning' | 'secondary'> = {
  FINALIZED: 'success', DRAFT: 'warning', CANCELLED: 'secondary',
};

export default function PrescriptionsPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [debouncedSearch] = useDebounce(search, 400);
  const repeat = useRepeatPrescription();

  const { data, isLoading } = usePrescriptions({
    search: debouncedSearch || undefined,
    page,
    limit: 20,
  });

  const prescriptions = data?.data ?? [];
  const meta = data?.meta;

  const uniquePrescriptions = prescriptions.filter((rx, index, self) => {
    const day = new Date(rx.date).toDateString();
    return index === self.findIndex((r) => 
      r.patient.id === rx.patient.id && new Date(r.date).toDateString() === day
    );
  });

  const handlePrint = async (id: string) => {
    try {
      const res = await apiClient.get(`/prescriptions/${id}/print`);
      const html = res.data;
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      document.body.appendChild(iframe);
      iframe.contentWindow?.document.open();
      iframe.contentWindow?.document.write(html);
      iframe.contentWindow?.document.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1000);
      }, 500);
    } catch { /* ignore */ }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Prescriptions</h1>
          <p className="text-muted-foreground text-sm">{meta?.total ?? 0} total prescriptions</p>
        </div>
        <Button onClick={() => { toast.info('Select a patient first to write a prescription.'); router.push('/dashboard/patients'); }}>
          <Plus className="h-4 w-4" /> New Prescription
        </Button>
      </div>

      <Card>
        <CardContent className="p-4">
          <Input
            placeholder="Search by Rx no, patient name, diagnosis..."
            leftIcon={<Search className="h-4 w-4" />}
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        {isLoading ? <PageLoader /> : uniquePrescriptions.length === 0 ? (
          <EmptyState icon={FileText} title="No prescriptions found"
            description="Write your first prescription to get started"
            action={<Button onClick={() => { toast.info('Select a patient first to write a prescription.'); router.push('/dashboard/patients'); }}><Plus className="h-4 w-4" />New Prescription</Button>}
          />
        ) : (
          <table className="w-full">
            <thead className="bg-muted/50">
              <tr>
                {['Rx No', 'Patient', 'Diagnosis', 'Medicines', 'Date', 'Follow-up', 'Status', ''].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {uniquePrescriptions.map(rx => (
                <tr key={rx.id} className="border-b hover:bg-muted/30 cursor-pointer" onClick={() => router.push(`/dashboard/prescriptions/${rx.id}`)}>
                  <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{rx.prescriptionNo}</td>
                  <td className="px-4 py-3">
                    <p className="text-sm font-medium">{rx.patient.firstName} {rx.patient.lastName}</p>
                    <p className="text-xs text-muted-foreground">{rx.patient.uhid}</p>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground max-w-[150px] truncate">{rx.diagnosis ?? '—'}</td>
                  <td className="px-4 py-3 text-sm text-center">{rx._count?.medicines ?? 0}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{formatDate(rx.date)}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{rx.followUpDate ? formatDate(rx.followUpDate) : '—'}</td>
                  <td className="px-4 py-3"><Badge variant={statusStyle[rx.status] ?? 'secondary'}>{rx.status}</Badge></td>
                  <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                    <div className="flex gap-1">
                      <button onClick={() => router.push(`/dashboard/prescriptions/${rx.id}`)} className="p-1.5 hover:bg-accent rounded" title="View"><Eye className="h-4 w-4" /></button>
                      <button onClick={() => handlePrint(rx.id)} className="p-1.5 hover:bg-accent rounded" title="Print"><Printer className="h-4 w-4" /></button>
                      <button onClick={() => repeat.mutate(rx.id)} className="p-1.5 hover:bg-accent rounded" title="Repeat"><Copy className="h-4 w-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {meta && meta.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <p className="text-sm text-muted-foreground">Showing {((meta.page - 1) * meta.limit) + 1}–{Math.min(meta.page * meta.limit, meta.total)} of {meta.total}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}><ChevronLeft className="h-4 w-4" /></Button>
              <span className="flex items-center text-sm px-2">{page} / {meta.totalPages}</span>
              <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page === meta.totalPages}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
