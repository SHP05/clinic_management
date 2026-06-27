'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { TrendingUp, Users, CalendarDays, FileText, Activity } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent, PageLoader, Select } from '@/components/ui';
import apiClient from '@/lib/api-client';

const COLORS = ['#16a34a', '#2563eb', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2'];

function MetricCard({ title, value, sub, icon: Icon, color = 'green' }: {
  title: string; value: string | number; sub?: string;
  icon: React.ComponentType<{ className?: string }>; color?: string;
}) {
  const colorMap: Record<string, string> = {
    green: 'bg-green-50 text-green-600', blue: 'bg-blue-50 text-blue-600',
    orange: 'bg-orange-50 text-orange-600', purple: 'bg-purple-50 text-purple-600',
  };
  return (
    <Card>
      <CardContent className="p-5 flex items-center gap-4">
        <div className={`h-12 w-12 rounded-xl flex items-center justify-center flex-shrink-0 ${colorMap[color]}`}>
          <Icon className="h-6 w-6" />
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold">{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function AnalyticsPage() {
  const [period, setPeriod] = useState('30');
  const fromDate = new Date(Date.now() - parseInt(period) * 86400000).toISOString().slice(0, 10);
  const toDate = new Date().toISOString().slice(0, 10);

  const { data: dashboard, isLoading: dashLoading } = useQuery({
    queryKey: ['analytics', 'dashboard'],
    queryFn: async () => { const r = await apiClient.get('/analytics/dashboard'); return r.data.data; },
  });

  const { data: apptTrend, isLoading: trendLoading } = useQuery({
    queryKey: ['analytics', 'appointments', 'trend', period],
    queryFn: async () => {
      const r = await apiClient.get('/analytics/appointments/trend', { params: { from: fromDate, to: toDate } });
      return r.data.data as Array<{ date: string; total: number; completed: number; cancelled: number }>;
    },
  });

  const { data: patientGrowth } = useQuery({
    queryKey: ['analytics', 'patients', 'growth', period],
    queryFn: async () => {
      const r = await apiClient.get('/analytics/patients/growth', { params: { from: fromDate, to: toDate } });
      return r.data.data as Array<{ month: string; newPatients: number; total: number }>;
    },
  });

  const { data: topDiagnoses } = useQuery({
    queryKey: ['analytics', 'diagnoses', period],
    queryFn: async () => {
      const r = await apiClient.get('/analytics/prescriptions/diagnoses', { params: { from: fromDate, to: toDate } });
      return r.data.data as Array<{ diagnosis: string; count: number }>;
    },
  });

  const { data: topMedicines } = useQuery({
    queryKey: ['analytics', 'medicines', period],
    queryFn: async () => {
      const r = await apiClient.get('/analytics/prescriptions/medicines', { params: { from: fromDate, to: toDate } });
      return r.data.data as Array<{ medicine: string; count: number }>;
    },
  });

  const { data: apptStatus } = useQuery({
    queryKey: ['analytics', 'appt-status', period],
    queryFn: async () => {
      const r = await apiClient.get('/analytics/appointments/status', { params: { from: fromDate, to: toDate } });
      return (r.data.data as Array<{ status: string; _count: { status: number } }>).map(s => ({
        name: s.status.replace('_', ' '), value: s._count.status,
      }));
    },
  });

  const { data: retention } = useQuery({
    queryKey: ['analytics', 'retention', period],
    queryFn: async () => {
      const r = await apiClient.get('/analytics/patients/retention', { params: { from: fromDate, to: toDate } });
      return r.data.data as { total: number; returning: number; newInPeriod: number; retentionRate: number };
    },
  });

  if (dashLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Analytics</h1>
          <p className="text-muted-foreground text-sm">Clinic performance overview</p>
        </div>
        <Select
          options={[
            { value: '7',  label: 'Last 7 days' },
            { value: '30', label: 'Last 30 days' },
            { value: '90', label: 'Last 3 months' },
          ]}
          value={period}
          onChange={e => setPeriod(e.target.value)}
          className="w-40"
        />
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard title="Total Patients" value={dashboard?.totals?.patients ?? 0} sub={`+${dashboard?.today?.newPatients ?? 0} today`} icon={Users} color="green" />
        <MetricCard title="This Month Appts" value={dashboard?.month?.appointments ?? 0} sub={`${dashboard?.month?.completed ?? 0} completed`} icon={CalendarDays} color="blue" />
        <MetricCard title="Prescriptions" value={dashboard?.month?.prescriptions ?? 0} sub="This month" icon={FileText} color="purple" />
        <MetricCard title="Retention Rate" value={`${retention?.retentionRate ?? 0}%`} sub={`${retention?.returning ?? 0} returning patients`} icon={Activity} color="orange" />
      </div>

      {/* Appointment trend */}
      <Card>
        <CardHeader><CardTitle className="text-base">Appointment Trend</CardTitle></CardHeader>
        <CardContent>
          {trendLoading ? <PageLoader /> : (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={apptTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={d => d.slice(5)} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="total" stroke="#16a34a" name="Total" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="completed" stroke="#2563eb" name="Completed" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="cancelled" stroke="#dc2626" name="Cancelled" strokeWidth={1} dot={false} strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Patient growth */}
        <Card>
          <CardHeader><CardTitle className="text-base">Patient Growth</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={patientGrowth ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="newPatients" fill="#16a34a" name="New Patients" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Appointment status pie */}
        <Card>
          <CardHeader><CardTitle className="text-base">Appointment Status Breakdown</CardTitle></CardHeader>
          <CardContent>
            {apptStatus?.length ? (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie data={apptStatus} cx="50%" cy="50%" outerRadius={90} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                    {apptStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : <div className="h-[240px] flex items-center justify-center text-muted-foreground text-sm">No data for selected period</div>}
          </CardContent>
        </Card>

        {/* Top diagnoses */}
        <Card>
          <CardHeader><CardTitle className="text-base">Top Diagnoses</CardTitle></CardHeader>
          <CardContent>
            {topDiagnoses?.length ? (
              <div className="space-y-2">
                {topDiagnoses.slice(0, 8).map((d, i) => (
                  <div key={d.diagnosis} className="flex items-center gap-3">
                    <span className="text-xs w-4 text-muted-foreground">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-sm truncate">{d.diagnosis}</span>
                        <span className="text-xs font-semibold ml-2">{d.count}</span>
                      </div>
                      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(d.count / (topDiagnoses[0]?.count ?? 1)) * 100}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground text-center py-8">No diagnosis data</p>}
          </CardContent>
        </Card>

        {/* Top medicines */}
        <Card>
          <CardHeader><CardTitle className="text-base">Top Prescribed Medicines</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={topMedicines?.slice(0, 8) ?? []} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis dataKey="medicine" type="category" tick={{ fontSize: 10 }} width={110} />
                <Tooltip />
                <Bar dataKey="count" fill="#7c3aed" radius={[0, 4, 4, 0]} name="Times prescribed" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
