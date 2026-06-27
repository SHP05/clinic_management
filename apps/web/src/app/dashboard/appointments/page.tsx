'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CalendarDays, Plus, Clock, CheckCircle2, XCircle,
  Stethoscope, User, FileText, Phone, ChevronLeft, ChevronRight,
  PlayCircle, Hash, RefreshCw,
} from 'lucide-react';
import {
  Button, Input, Select, Textarea, Badge, Card, CardHeader,
  CardTitle, CardContent, Avatar, PageLoader, EmptyState,
} from '@/components/ui';
import { cn, formatDate } from '@/lib/utils';
import {
  useOpdQueue, useDayStats, useCreateAppointment, useUpdateAppointment,
  useCheckIn, useCancelAppointment, type Appointment,
} from '@/hooks/useAppointments';
import { useAuthStore } from '@/stores/auth.store';
import { usePatients } from '@/hooks/usePatients';

const appointmentSchema = z.object({
  patientId: z.string().min(1, 'Patient required'),
  appointmentDate: z.string().min(1, 'Date required'),
  startTime: z.string().min(1, 'Time required'),
  type: z.enum(['WALK_IN', 'SCHEDULED', 'FOLLOW_UP', 'EMERGENCY']).default('WALK_IN'),
  chiefComplaint: z.string().optional(),
  notes: z.string().optional(),
});
type AppointmentForm = z.infer<typeof appointmentSchema>;

const statusConfig: Record<string, { label: string; bg: string; text: string; icon: React.ElementType }> = {
  WAITING:     { label: 'Waiting',     bg: 'bg-yellow-50',  text: 'text-yellow-700', icon: Clock },
  IN_PROGRESS: { label: 'Consulting',  bg: 'bg-blue-50',    text: 'text-blue-700',   icon: Stethoscope },
  COMPLETED:   { label: 'Completed',   bg: 'bg-green-50',   text: 'text-green-700',  icon: CheckCircle2 },
  SCHEDULED:   { label: 'Scheduled',   bg: 'bg-gray-50',    text: 'text-gray-700',   icon: CalendarDays },
  CANCELLED:   { label: 'Cancelled',   bg: 'bg-red-50',     text: 'text-red-700',    icon: XCircle },
  NO_SHOW:     { label: 'No Show',     bg: 'bg-red-50',     text: 'text-red-500',    icon: XCircle },
};

function TokenCard({ appt, onStatusChange, onStartRx }: {
  appt: Appointment;
  onStatusChange: (status: string) => void;
  onStartRx: () => void;
}) {
  const cfg = statusConfig[appt.status] ?? statusConfig['SCHEDULED']!;
  const CfgIcon = cfg.icon;
  const checkIn = useCheckIn(appt.id);
  const cancel = useCancelAppointment(appt.id);
  const update = useUpdateAppointment(appt.id);

  return (
    <div className={cn('border rounded-xl p-4 transition-all hover:shadow-md', appt.status === 'IN_PROGRESS' && 'border-primary ring-1 ring-primary/30')}>
      <div className="flex items-start gap-3">
        {/* Token */}
        <div className="h-12 w-12 rounded-xl bg-primary flex items-center justify-center flex-shrink-0">
          <span className="text-white font-bold text-lg">{appt.tokenNumber}</span>
        </div>

        {/* Patient info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-sm">{appt.patient.firstName} {appt.patient.lastName}</p>
            <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium', cfg.bg, cfg.text)}>
              <CfgIcon className="h-3 w-3" />{cfg.label}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">{appt.patient.uhid} · {appt.startTime}</p>
          {appt.chiefComplaint && <p className="text-xs text-muted-foreground mt-1 truncate">CC: {appt.chiefComplaint}</p>}
          {appt.patient.phone && (
            <a href={`tel:${appt.patient.phone}`} className="flex items-center gap-1 text-xs text-primary mt-1">
              <Phone className="h-3 w-3" />{appt.patient.phone}
            </a>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex gap-2 mt-3 flex-wrap">
        {appt.status === 'SCHEDULED' && (
          <Button size="sm" variant="outline" className="flex-1" loading={checkIn.isPending} onClick={() => checkIn.mutate()}>
            Check In
          </Button>
        )}
        {appt.status === 'WAITING' && (
          <Button size="sm" className="flex-1" onClick={() => update.mutate({ status: 'IN_PROGRESS' as never })}>
            <PlayCircle className="h-3.5 w-3.5" /> Start
          </Button>
        )}
        {appt.status === 'IN_PROGRESS' && (
          <>
            <Button size="sm" variant="outline" className="flex-1" onClick={onStartRx}>
              <FileText className="h-3.5 w-3.5" /> Prescribe
            </Button>
            <Button size="sm" className="flex-1" onClick={() => update.mutate({ status: 'COMPLETED' as never })}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Done
            </Button>
          </>
        )}
        {!['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(appt.status) && (
          <Button size="sm" variant="outline" className="text-destructive hover:bg-destructive/10 border-destructive/30"
            onClick={() => { if (confirm('Cancel this appointment?')) cancel.mutate('Cancelled by clinic'); }}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

function BookAppointmentModal({ onClose }: { onClose: () => void }) {
  const user = useAuthStore(s => s.user);
  const create = useCreateAppointment();
  const [patientSearch, setPatientSearch] = useState('');
  const { data: patientsData } = usePatients({ search: patientSearch, limit: 10 });

  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm<AppointmentForm>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: {
      appointmentDate: new Date().toISOString().slice(0, 10),
      startTime: '10:00',
      type: 'WALK_IN',
    },
  });

  const selectedPatientId = watch('patientId');

  const onSubmit = async (data: AppointmentForm) => {
    await create.mutateAsync({ ...data, doctorId: user?.id ?? '' });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-background rounded-2xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b">
          <h2 className="font-semibold text-lg">Book Appointment</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-muted rounded-lg text-muted-foreground">✕</button>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="p-5 space-y-4">
          {/* Patient search */}
          <div>
            <p className="text-sm font-medium mb-1.5">Patient <span className="text-destructive">*</span></p>
            <Input
              placeholder="Search patient by name, phone, UHID..."
              value={patientSearch}
              onChange={e => setPatientSearch(e.target.value)}
            />
            {patientsData?.data && patientsData.data.length > 0 && patientSearch && (
              <div className="border rounded-lg mt-1 max-h-40 overflow-y-auto divide-y">
                {patientsData.data.map(p => (
                  <div key={p.id}
                    className={cn('flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-muted text-sm', selectedPatientId === p.id && 'bg-primary/10')}
                    onClick={() => { setValue('patientId', p.id); setPatientSearch(`${p.firstName} ${p.lastName}`); }}>
                    <Avatar name={`${p.firstName} ${p.lastName}`} size="sm" />
                    <div>
                      <p className="font-medium">{p.firstName} {p.lastName}</p>
                      <p className="text-xs text-muted-foreground">{p.uhid} · {p.phone}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {errors.patientId && <p className="text-xs text-destructive mt-1">{errors.patientId.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input label="Date" type="date" error={errors.appointmentDate?.message} required {...register('appointmentDate')} />
            <Input label="Time" type="time" error={errors.startTime?.message} required {...register('startTime')} />
          </div>
          <Select label="Type" options={[
            { value: 'WALK_IN', label: 'Walk-in' },
            { value: 'SCHEDULED', label: 'Scheduled' },
            { value: 'FOLLOW_UP', label: 'Follow-up' },
            { value: 'EMERGENCY', label: 'Emergency' },
          ]} {...register('type')} />
          <Textarea label="Chief complaint" placeholder="Main reason for visit..." rows={2} {...register('chiefComplaint')} />

          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1" loading={create.isPending}>Book Appointment</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AppointmentsPage() {
  const router = useRouter();
  const user = useAuthStore(s => s.user);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [showBook, setShowBook] = useState(false);

  const { data: queue, isLoading, refetch } = useOpdQueue(user?.id ?? '', selectedDate);
  const { data: stats } = useDayStats(selectedDate);

  const changeDate = (days: number) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().slice(0, 10));
  };

  const statMap = Object.fromEntries((stats ?? []).map(s => [s.status, s._count.status]));
  const isToday = selectedDate === new Date().toISOString().slice(0, 10);

  const active   = (queue ?? []).filter(a => ['WAITING','IN_PROGRESS','SCHEDULED'].includes(a.status));
  const finished = (queue ?? []).filter(a => ['COMPLETED','CANCELLED','NO_SHOW'].includes(a.status));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold">OPD Queue</h1>
          <p className="text-muted-foreground text-sm">{formatDate(new Date(selectedDate))} · {queue?.length ?? 0} patients</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()}><RefreshCw className="h-4 w-4" /></Button>
          <Button onClick={() => setShowBook(true)}><Plus className="h-4 w-4" /> Book Appointment</Button>
        </div>
      </div>

      {/* Date navigation */}
      <Card>
        <CardContent className="p-3">
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={() => changeDate(-1)}><ChevronLeft className="h-4 w-4" /></Button>
            <div className="flex items-center gap-3">
              <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
                className="border rounded-md px-3 py-1.5 text-sm bg-background" />
              {!isToday && (
                <Button variant="outline" size="sm" onClick={() => setSelectedDate(new Date().toISOString().slice(0, 10))}>
                  Today
                </Button>
              )}
            </div>
            <Button variant="ghost" size="sm" onClick={() => changeDate(1)}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </CardContent>
      </Card>

      {/* Day stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { key: 'WAITING',     label: 'Waiting',   color: 'text-yellow-600', bg: 'bg-yellow-50' },
          { key: 'IN_PROGRESS', label: 'In Consult', color: 'text-blue-600',   bg: 'bg-blue-50' },
          { key: 'COMPLETED',   label: 'Completed',  color: 'text-green-600',  bg: 'bg-green-50' },
          { key: 'NO_SHOW',     label: 'No Show',   color: 'text-red-600',    bg: 'bg-red-50' },
        ].map(s => (
          <div key={s.key} className={cn('rounded-xl p-4 text-center', s.bg)}>
            <p className={cn('text-2xl font-bold', s.color)}>{statMap[s.key] ?? 0}</p>
            <p className={cn('text-xs font-medium mt-1', s.color)}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Queue */}
      {isLoading ? <PageLoader /> : (queue ?? []).length === 0 ? (
        <EmptyState icon={CalendarDays} title="No appointments"
          description={`No appointments scheduled for ${formatDate(new Date(selectedDate))}`}
          action={<Button onClick={() => setShowBook(true)}><Plus className="h-4 w-4" />Book Appointment</Button>} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {active.map(appt => (
            <TokenCard key={appt.id} appt={appt}
              onStatusChange={() => {}}
              onStartRx={() => router.push(`/dashboard/prescriptions/new?patientId=${appt.patient.id}&appointmentId=${appt.id}`)} />
          ))}
          {finished.length > 0 && (
            <>
              <div className="col-span-full">
                <p className="text-sm font-medium text-muted-foreground border-t pt-4">Completed / Cancelled</p>
              </div>
              {finished.map(appt => (
                <TokenCard key={appt.id} appt={appt} onStatusChange={() => {}} onStartRx={() => {}} />
              ))}
            </>
          )}
        </div>
      )}

      {showBook && <BookAppointmentModal onClose={() => setShowBook(false)} />}
    </div>
  );
}
