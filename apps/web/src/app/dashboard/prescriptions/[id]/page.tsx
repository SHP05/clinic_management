'use client';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Printer, Copy, Edit, FileText,
  User, Calendar, Stethoscope, AlertCircle,
} from 'lucide-react';
import {
  Button, Badge, Card, CardContent, PageLoader, Avatar,
} from '@/components/ui';
import { usePrescription, useRepeatPrescription } from '@/hooks/usePrescriptions';
import { formatDate, cn } from '@/lib/utils';
import apiClient from '@/lib/api-client';

const freqLabel: Record<string, string> = {
  ONCE_DAILY: 'Once daily', TWICE_DAILY: 'Twice daily', THRICE_DAILY: 'Thrice daily',
  FOUR_TIMES_DAILY: '4 times daily', BEFORE_MEALS: 'Before meals', AFTER_MEALS: 'After meals',
  AT_BEDTIME: 'At bedtime', MORNING_ONLY: 'Morning only', EVENING_ONLY: 'Evening only',
  AS_NEEDED: 'As needed (SOS)', ONCE_WEEKLY: 'Once weekly',
};

export default function PrescriptionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: rx, isLoading } = usePrescription(id);
  const repeat = useRepeatPrescription();

  const handlePrint = async () => {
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

  if (isLoading) return <PageLoader />;
  if (!rx) return <div className="text-center py-20"><p className="text-muted-foreground">Prescription not found.</p></div>;

  return (
    <div className="max-w-4xl space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => router.back()}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <h1 className="text-xl font-bold font-mono">{rx.prescriptionNo}</h1>
            <p className="text-sm text-muted-foreground">{formatDate(rx.date)}</p>
          </div>
          <Badge variant={rx.status === 'FINALIZED' ? 'success' : 'warning'}>{rx.status}</Badge>
        </div>
        <div className="flex gap-2">
          {rx.status === 'DRAFT' && (
            <Button variant="outline" size="sm"
              onClick={() => router.push(`/dashboard/prescriptions/${id}/edit`)}>
              <Edit className="h-4 w-4" /> Edit
            </Button>
          )}
          <Button variant="outline" size="sm"
            onClick={() => repeat.mutate(id)
              .then((created: { id: string }) => router.push(`/dashboard/prescriptions/${created.id}`))
              .catch(() => { })}>
            <Copy className="h-4 w-4" /> Repeat
          </Button>
          <Button size="sm" onClick={handlePrint}>
            <Printer className="h-4 w-4" /> Print
          </Button>
        </div>
      </div>

      {/* Clinic & Doctor banner */}
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="p-4 flex items-center justify-between flex-wrap gap-3">
          <div>
            <p className="font-bold text-base">{rx.tenant.name}</p>
            <p className="text-xs text-muted-foreground">{rx.tenant.address} · {rx.tenant.phone}</p>
          </div>
          <div className="text-right">
            <p className="font-semibold text-sm">Dr. {rx.doctor.firstName} {rx.doctor.lastName}</p>
            <p className="text-xs text-muted-foreground">{rx.doctor.qualification}</p>
            {rx.doctor.registrationNo && <p className="text-xs text-muted-foreground">Reg: {rx.doctor.registrationNo}</p>}
          </div>
        </CardContent>
      </Card>

      {/* Patient info */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-3 mb-4">
            <Avatar name={`${rx.patient.firstName} ${rx.patient.lastName}`} size="md" />
            <div>
              <p className="font-semibold">{rx.patient.firstName} {rx.patient.lastName}</p>
              <p className="text-xs text-muted-foreground">
                {rx.patient.uhid} · {rx.patient.age ?? '?'}Y / {rx.patient.gender?.[0]}
                {rx.patient.phone && ` · ${rx.patient.phone}`}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            {[
              { label: 'Chief Complaints', value: rx.chiefComplaints.join(', ') || '—' },
              { label: 'Diagnosis', value: rx.diagnosis || '—' },
              { label: 'Follow-up', value: rx.followUpDate ? formatDate(rx.followUpDate) : '—' },
              { label: 'Miasm', value: rx.miasm || '—' },
            ].map(f => (
              <div key={f.label} className="bg-muted rounded-lg p-2.5">
                <p className="text-xs text-muted-foreground mb-0.5">{f.label}</p>
                <p className="font-medium text-xs leading-snug">{f.value}</p>
              </div>
            ))}
          </div>
          {rx.examinationNotes && (
            <div className="mt-3 text-xs text-muted-foreground border-t pt-3">
              <span className="font-medium text-foreground">Examination: </span>{rx.examinationNotes}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Medicines */}
      {rx.medicines.length > 0 && (
        <Card>
          <CardContent className="p-0">
            <div className="flex items-center gap-2 p-4 border-b">
              <Stethoscope className="h-4 w-4 text-primary" />
              <h2 className="font-semibold text-sm">℞ Medicines ({rx.medicines.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-muted/40">
                  <tr>
                    {['#', 'Medicine', 'Potency / Form', 'Dose', 'Frequency', 'Duration', 'Instructions'].map(h => (
                      <th key={h} className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rx.medicines.map((m, i) => (
                    <tr key={m.id ?? i} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="px-4 py-3 text-sm text-muted-foreground">{i + 1}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-sm">{m.medicineName}</p>
                        {m.genericName && <p className="text-xs text-muted-foreground">{m.genericName}</p>}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {m.potency && <span className="font-mono font-bold text-primary">{m.potency}</span>}
                        {m.form && <span className="text-muted-foreground ml-1 text-xs">· {m.form}</span>}
                      </td>
                      <td className="px-4 py-3 text-sm font-medium">{m.dose}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{freqLabel[m.frequency] ?? m.frequency}</td>
                      <td className="px-4 py-3 text-sm">
                        <span className={cn('font-medium', m.duration <= 3 ? 'text-orange-600' : '')}>{m.duration} days</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{m.instructions || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Advice & notes */}
      {(rx.advice || rx.dietInstructions || rx.lifestyleAdvice) && (
        <Card>
          <CardContent className="p-4 space-y-3">
            {rx.advice && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">General Advice</p>
                <p className="text-sm">{rx.advice}</p>
              </div>
            )}
            {rx.dietInstructions && (
              <div className="border-t pt-3">
                <p className="text-xs font-medium text-muted-foreground mb-1">Diet Instructions</p>
                <p className="text-sm">{rx.dietInstructions}</p>
              </div>
            )}
            {rx.lifestyleAdvice && (
              <div className="border-t pt-3">
                <p className="text-xs font-medium text-muted-foreground mb-1">Lifestyle Advice</p>
                <p className="text-sm">{rx.lifestyleAdvice}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Homeopathy-specific notes */}
      {(rx.repertoryNotes || rx.miasm || rx.constitution) && (
        <Card className="border-purple-100 bg-purple-50/30">
          <CardContent className="p-4 space-y-2">
            <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide">Homeopathy Case Notes</p>
            {rx.constitution && <p className="text-sm"><span className="font-medium">Constitution:</span> {rx.constitution}</p>}
            {rx.miasm && <p className="text-sm"><span className="font-medium">Miasm:</span> {rx.miasm}</p>}
            {rx.repertoryNotes && (
              <div className="border-t border-purple-100 pt-2">
                <p className="text-xs font-medium text-muted-foreground mb-1">Repertory Notes</p>
                <p className="text-sm whitespace-pre-line">{rx.repertoryNotes}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Footer info */}
      <div className="flex items-center justify-between text-xs text-muted-foreground border-t pt-4">
        <div className="flex items-center gap-4">
          <span>Printed: {rx.isPrinted ? 'Yes' : 'No'}</span>
          <span>Sent to patient: {rx.isSentToPatient ? 'Yes' : 'No'}</span>
        </div>
        <span>Rx No: {rx.prescriptionNo}</span>
      </div>
    </div>
  );
}
