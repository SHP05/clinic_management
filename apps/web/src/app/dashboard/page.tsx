'use client';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import {
  Users, CalendarDays, FileText, TrendingUp,
  TrendingDown, Plus, Clock, CheckCircle2,
  AlertCircle, UserPlus, Stethoscope, ArrowRight,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent, Badge, Button, PageLoader, Avatar } from '@/components/ui';
import { formatDate, formatDateTime, cn } from '@/lib/utils';
import apiClient from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

interface DashboardStats {
  today: { appointments: number; completed: number; waiting: number; inProgress: number; newPatients: number; prescriptions: number; completionRate: number };
  month: { appointments: number; completed: number; newPatients: number; prescriptions: number; vsLastMonth: { appointments: number } };
  totals: { patients: number };
  trends: { appointmentsVsYesterday: number };
}

interface Appointment {
  id: string; tokenNumber: number; status: string; chiefComplaint?: string;
  startTime: string; patient: { firstName: string; lastName: string; uhid: string; phone?: string };
}

function StatCard({ title, value, sub, icon: Icon, trend, color = 'green' }: {
  title: string; value: string | number; sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  trend?: number; color?: 'green' | 'blue' | 'orange' | 'purple';
}) {
  const colors = {
    green: 'bg-green-50 text-green-600', blue: 'bg-blue-50 text-blue-600',
    orange: 'bg-orange-50 text-orange-600', purple: 'bg-purple-50 text-purple-600',
  };
  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-muted-foreground font-medium">{title}</p>
            <p className="text-3xl font-bold mt-1">{value}</p>
            {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
            {trend !== undefined && (
              <div className={cn('flex items-center gap-1 mt-2 text-xs font-medium', trend >= 0 ? 'text-green-600' : 'text-red-500')}>
                {trend >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {Math.abs(trend)}% vs yesterday
              </div>
            )}
          </div>
          <div className={cn('h-12 w-12 rounded-xl flex items-center justify-center', colors[color])}>
            <Icon className="h-6 w-6" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

const statusConfig: Record<string, { label: string; variant: 'success' | 'warning' | 'info' | 'secondary' | 'destructive' }> = {
  WAITING: { label: 'Waiting', variant: 'warning' },
  IN_PROGRESS: { label: 'In Progress', variant: 'info' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  SCHEDULED: { label: 'Scheduled', variant: 'secondary' },
  CANCELLED: { label: 'Cancelled', variant: 'destructive' },
};

export default function DashboardPage() {
  const user = useAuthStore(s => s.user);
  const router = useRouter();

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['analytics', 'dashboard'],
    queryFn: async () => {
      const res = await apiClient.get('/analytics/dashboard');
      return res.data.data as DashboardStats;
    },
    refetchInterval: 60000,
  });

  const { data: todayQueue, isLoading: queueLoading } = useQuery({
    queryKey: ['appointments', 'queue', 'today'],
    queryFn: async () => {
      const res = await apiClient.get('/appointments/queue', { params: { doctorId: user?.id } });
      return res.data.data as Appointment[];
    },
    refetchInterval: 30000,
  });

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{greeting()}, Dr. {user?.firstName}! 👋</h1>
          <p className="text-muted-foreground text-sm mt-1">{formatDateTime(new Date())} · Here's your clinic overview</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => router.push('/dashboard/appointments')}>
            <CalendarDays className="h-4 w-4" /> View Schedule
          </Button>
          <Button size="sm" onClick={() => router.push('/dashboard/patients/new')}>
            <UserPlus className="h-4 w-4" /> New Patient
          </Button>
        </div>
      </div>

      {/* Stats grid */}
      {statsLoading ? <PageLoader /> : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="Today's Appointments" value={stats?.today.appointments ?? 0} sub={`${stats?.today.completed ?? 0} completed · ${stats?.today.waiting ?? 0} waiting`} icon={CalendarDays} trend={stats?.trends.appointmentsVsYesterday} color="blue" />
          <StatCard title="Total Patients" value={stats?.totals.patients ?? 0} sub={`+${stats?.today.newPatients ?? 0} today`} icon={Users} color="green" />
          <StatCard title="This Month" value={stats?.month.appointments ?? 0} sub={`${stats?.month.vsLastMonth.appointments ?? 0}% vs last month`} icon={TrendingUp} color="purple" />
          <StatCard title="Prescriptions" value={stats?.today.prescriptions ?? 0} sub={`${stats?.month.prescriptions ?? 0} this month`} icon={FileText} color="orange" />
        </div>
      )}

      {/* Completion rate + quick actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-3"><CardTitle className="text-base">Today's Progress</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-sm mb-1.5">
                  <span className="text-muted-foreground">Completion rate</span>
                  <span className="font-semibold">{stats?.today.completionRate ?? 0}%</span>
                </div>
                <div className="h-2.5 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${stats?.today.completionRate ?? 0}%` }} />
                </div>
              </div>
              {[
                { label: 'Completed', value: stats?.today.completed ?? 0, icon: CheckCircle2, color: 'text-green-500' },
                { label: 'Waiting', value: stats?.today.waiting ?? 0, icon: Clock, color: 'text-yellow-500' },
                { label: 'In Progress', value: stats?.today.inProgress ?? 0, icon: Stethoscope, color: 'text-blue-500' },
              ].map(item => (
                <div key={item.label} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <item.icon className={cn('h-4 w-4', item.color)} />
                    <span className="text-sm text-muted-foreground">{item.label}</span>
                  </div>
                  <span className="font-semibold text-sm">{item.value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Quick actions */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3"><CardTitle className="text-base">Quick Actions</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'New Patient', icon: UserPlus, href: '/dashboard/patients/new', color: 'bg-green-50 text-green-700 hover:bg-green-100' },
                { label: 'Book Appointment', icon: CalendarDays, href: '/dashboard/appointments', color: 'bg-blue-50 text-blue-700 hover:bg-blue-100' },
                { label: 'Write Prescription', icon: FileText, href: '/dashboard/patients', color: 'bg-purple-50 text-purple-700 hover:bg-purple-100' },
                { label: 'View Analytics', icon: TrendingUp, href: '/dashboard/analytics', color: 'bg-orange-50 text-orange-700 hover:bg-orange-100' },
              ].map(a => (
                <button key={a.label} onClick={() => router.push(a.href)}
                  className={cn('flex items-center gap-3 p-4 rounded-xl text-sm font-medium transition-colors text-left', a.color)}>
                  <a.icon className="h-5 w-5 flex-shrink-0" />
                  {a.label}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Today's queue */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Today's OPD Queue</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => router.push('/dashboard/appointments')}>
              View all <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {queueLoading ? <PageLoader /> : !todayQueue?.length ? (
            <div className="text-center py-8 text-muted-foreground">
              <CalendarDays className="h-10 w-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No patients in queue today</p>
            </div>
          ) : (
            <div className="space-y-2">
              {todayQueue.slice(0, 8).map(appt => {
                const cfg = statusConfig[appt.status] ?? statusConfig['SCHEDULED']!;
                return (
                  <div key={appt.id}
                    className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                    onClick={() => router.push(`/dashboard/appointments?id=${appt.id}`)}>
                    <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm flex-shrink-0">
                      {appt.tokenNumber}
                    </div>
                    <Avatar name={`${appt.patient.firstName} ${appt.patient.lastName}`} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{appt.patient.firstName} {appt.patient.lastName}</p>
                      <p className="text-xs text-muted-foreground">{appt.patient.uhid} · {appt.startTime}</p>
                    </div>
                    {appt.chiefComplaint && (
                      <p className="text-xs text-muted-foreground hidden md:block max-w-[150px] truncate">{appt.chiefComplaint}</p>
                    )}
                    <Badge variant={cfg.variant}>{cfg.label}</Badge>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
