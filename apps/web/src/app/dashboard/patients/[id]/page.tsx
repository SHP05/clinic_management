'use client';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Edit, FileText, Plus, Calendar,
  Phone, MapPin, Droplets, AlertCircle, Activity,
  User, Clock, ChevronRight,
} from 'lucide-react';
import {
  Button, Badge, Card, CardHeader, CardTitle,
  CardContent, PageLoader, Avatar,
} from '@/components/ui';
import { usePatient, usePatientTimeline } from '@/hooks/usePatients';
import { formatDate, formatDateTime, cn } from '@/lib/utils';

const bloodGroupLabel: Record<string, string> = {
  A_POSITIVE: 'A+', A_NEGATIVE: 'A-', B_POSITIVE: 'B+', B_NEGATIVE: 'B-',
  AB_POSITIVE: 'AB+', AB_NEGATIVE: 'AB-', O_POSITIVE: 'O+', O_NEGATIVE: 'O-',
  UNKNOWN: '?',
};

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: patient, isLoading } = usePatient(id);
  const { data: timeline } = usePatientTimeline(id);

  if (isLoading) return <PageLoader />;
  if (!patient) return (
    <div className="text-center py-20">
      <p className="text-muted-foreground">Patient not found.</p>
      <Button variant="outline" className="mt-4" onClick={() => router.back()}>Go back</Button>
    </div>
  );

  const latestVital = patient.vitalSigns?.[0];

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Header */}
      <div className="flex items-start gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.back()}><ArrowLeft className="h-4 w-4" /></Button>
        <div className="flex-1 flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <Avatar name={`${patient.firstName} ${patient.lastName}`} size="lg" />
            <div>
              <h1 className="text-xl font-bold">{patient.firstName} {patient.lastName}</h1>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <Badge variant="secondary" className="font-mono text-xs">{patient.uhid}</Badge>
                <Badge variant={patient.gender === 'MALE' ? 'info' : patient.gender === 'FEMALE' ? 'purple' : 'secondary'}>
                  {patient.gender}
                </Badge>
                {patient.bloodGroup && patient.bloodGroup !== 'UNKNOWN' && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Droplets className="h-3 w-3 text-red-400" />
                    {bloodGroupLabel[patient.bloodGroup]}
                  </span>
                )}
                {patient.age && <span className="text-sm text-muted-foreground">{patient.age} years</span>}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm"
              onClick={() => router.push(`/dashboard/prescriptions/new?patientId=${patient.id}`)}>
              <FileText className="h-4 w-4" /> Prescribe
            </Button>
            <Button variant="outline" size="sm"
              onClick={() => router.push(`/dashboard/patients/${patient.id}/edit`)}>
              <Edit className="h-4 w-4" /> Edit
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left column — info */}
        <div className="lg:col-span-1 space-y-4">
          {/* Contact */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Contact</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {patient.phone && (
                <a href={`tel:${patient.phone}`} className="flex items-center gap-2 text-primary hover:underline">
                  <Phone className="h-4 w-4" /> {patient.phone}
                </a>
              )}
              {patient.city && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <MapPin className="h-4 w-4" /> {patient.city}
                </div>
              )}
              {patient.occupation && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <User className="h-4 w-4" /> {patient.occupation}
                </div>
              )}
              <div className="flex items-center gap-2 text-muted-foreground">
                <Clock className="h-4 w-4" /> Registered {formatDate(patient.createdAt)}
              </div>
            </CardContent>
          </Card>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-3">
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-primary">{patient._count?.appointments ?? 0}</p>
                <p className="text-xs text-muted-foreground mt-1">Visits</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-primary">{patient._count?.prescriptions ?? 0}</p>
                <p className="text-xs text-muted-foreground mt-1">Prescriptions</p>
              </CardContent>
            </Card>
          </div>

          {/* Latest vitals */}
          {latestVital && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm flex items-center gap-1"><Activity className="h-4 w-4" /> Last Vitals</CardTitle>
                  <span className="text-xs text-muted-foreground">{formatDate(latestVital.recordedAt)}</span>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {latestVital.bloodPressureSystolic && (
                    <div className="bg-muted rounded p-2 text-center">
                      <p className="font-bold text-sm">{latestVital.bloodPressureSystolic}/{latestVital.bloodPressureDiastolic}</p>
                      <p className="text-muted-foreground">BP (mmHg)</p>
                    </div>
                  )}
                  {latestVital.pulseRate && (
                    <div className="bg-muted rounded p-2 text-center">
                      <p className="font-bold text-sm">{latestVital.pulseRate}</p>
                      <p className="text-muted-foreground">Pulse/min</p>
                    </div>
                  )}
                  {latestVital.temperature && (
                    <div className="bg-muted rounded p-2 text-center">
                      <p className="font-bold text-sm">{latestVital.temperature}°F</p>
                      <p className="text-muted-foreground">Temp</p>
                    </div>
                  )}
                  {latestVital.weight && (
                    <div className="bg-muted rounded p-2 text-center">
                      <p className="font-bold text-sm">{latestVital.weight} kg</p>
                      <p className="text-muted-foreground">Weight</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Allergies */}
          {(patient.allergies?.length ?? 0) > 0 && (
            <Card className="border-orange-200 bg-orange-50">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-orange-700 flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" /> Allergies
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1">
                {patient.allergies!.map(a => (
                  <div key={a.id} className="text-xs">
                    <span className="font-medium text-orange-800">{a.allergen}</span>
                    {a.severity && <span className="text-orange-600 ml-1">({a.severity})</span>}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Conditions */}
          {(patient.conditions?.length ?? 0) > 0 && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Conditions</CardTitle></CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                {patient.conditions!.map(c => (
                  <Badge key={c.id} variant={c.isChronic ? 'destructive' : 'secondary'} className="text-xs">
                    {c.condition}{c.isChronic ? ' •' : ''}
                  </Badge>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right column — timeline */}
        <div className="lg:col-span-2 space-y-4">
          {/* Recent prescriptions */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm flex items-center gap-2"><FileText className="h-4 w-4" /> Recent Prescriptions</CardTitle>
                <Button size="sm" variant="outline"
                  onClick={() => router.push(`/dashboard/prescriptions/new?patientId=${patient.id}`)}>
                  <Plus className="h-3.5 w-3.5" /> New
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {(timeline?.prescriptions as never[] ?? patient.prescriptions ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No prescriptions yet</p>
              ) : (
                <div className="space-y-2">
                  {(timeline?.prescriptions as Array<{ id: string; prescriptionNo: string; date: string; status: string; diagnosis?: string; followUpDate?: string }> ?? patient.prescriptions ?? []).map((rx) => (
                    <div key={rx.id}
                      className="flex items-center gap-3 p-3 border rounded-lg hover:bg-muted/50 cursor-pointer"
                      onClick={() => router.push(`/dashboard/prescriptions/${rx.id}`)}>
                      <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <FileText className="h-4 w-4 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-mono font-medium">{rx.prescriptionNo}</p>
                        <p className="text-xs text-muted-foreground truncate">{rx.diagnosis ?? 'No diagnosis'}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-muted-foreground">{formatDate(rx.date)}</p>
                        <Badge variant={rx.status === 'FINALIZED' ? 'success' : 'warning'} className="text-[10px] mt-0.5">{rx.status}</Badge>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent appointments */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm flex items-center gap-2"><Calendar className="h-4 w-4" /> Appointment History</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {(patient.appointments ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">No appointments yet</p>
              ) : (
                <div className="space-y-2">
                  {(patient.appointments as Array<{ id: string; appointmentDate: string; status: string; type: string; chiefComplaint?: string }>).map(appt => (
                    <div key={appt.id} className="flex items-center gap-3 p-3 border rounded-lg text-sm">
                      <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium">{formatDate(appt.appointmentDate)}</p>
                        <p className="text-xs text-muted-foreground truncate">{appt.chiefComplaint ?? appt.type}</p>
                      </div>
                      <Badge variant={
                        appt.status === 'COMPLETED' ? 'success' :
                        appt.status === 'CANCELLED' ? 'destructive' : 'warning'
                      } className="text-[10px]">{appt.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
