'use client';
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import {
  Building2, Users, CreditCard, BarChart3, Search,
  CheckCircle, XCircle, Settings, Eye, Shield,
  TrendingUp, Package, AlertTriangle, LogOut,
} from 'lucide-react';
import {
  Button, Input, Badge, Card, CardHeader, CardTitle,
  CardContent, PageLoader, EmptyState, Avatar, Select,
} from '@/components/ui';
import { formatDate, cn } from '@/lib/utils';
import apiClient, { extractError } from '@/lib/api-client';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/auth.store';
import { useLogout } from '@/hooks/useAuth';

interface SaasStats {
  clinics: { total: number; active: number; trial: number; newThisMonth: number };
  users: { total: number };
  patients: { total: number };
  prescriptions: { total: number };
}

interface Clinic {
  id: string; name: string; slug: string; type: string;
  email: string; phone: string; city?: string; state?: string;
  isActive: boolean; isVerified: boolean; createdAt: string;
  subscriptions: Array<{ status: string; endDate: string; plan: { name: string; displayName: string } }>;
  _count: { users: number; patients: number; prescriptions: number };
}

function StatCard({ label, value, icon: Icon, color }: { label: string; value: number | string; icon: React.ComponentType<{ className?: string }>; color: string }) {
  return (
    <Card>
      <CardContent className="p-5 flex items-center gap-4">
        <div className={cn('h-12 w-12 rounded-xl flex items-center justify-center flex-shrink-0', color)}>
          <Icon className="h-6 w-6 text-white" />
        </div>
        <div>
          <p className="text-2xl font-bold">{value}</p>
          <p className="text-sm text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export default function SuperAdminDashboard() {
  const user = useAuthStore(s => s.user);
  const router = useRouter();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const logout = useLogout();

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  // Redirect non-super-admins
  useEffect(() => {
    if (user && !isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [user, isSuperAdmin, router]);

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['superadmin', 'stats'],
    queryFn: async () => { const r = await apiClient.get('/admin/stats'); return r.data.data as SaasStats; },
    refetchInterval: 60000,
  });

  const { data: clinicsData, isLoading: clinicsLoading } = useQuery({
    queryKey: ['superadmin', 'clinics', search, page],
    queryFn: async () => {
      const r = await apiClient.get('/admin/clinics', { params: { search: search || undefined, page, limit: 15 } });
      return r.data as { data: Clinic[]; meta: { total: number; totalPages: number } };
    },
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      await apiClient.patch(`/admin/clinics/${id}`, { isActive });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['superadmin', 'clinics'] }); toast.success('Clinic status updated'); },
    onError: err => toast.error(extractError(err)),
  });

  const verifyClinic = useMutation({
    mutationFn: async (id: string) => { await apiClient.patch(`/admin/clinics/${id}`, { isVerified: true }); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['superadmin', 'clinics'] }); toast.success('Clinic verified'); },
    onError: err => toast.error(extractError(err)),
  });

  const clinics = clinicsData?.data ?? [];
  const meta = clinicsData?.meta;

  const planBadge: Record<string, 'success' | 'warning' | 'info' | 'secondary'> = {
    ACTIVE: 'success', TRIAL: 'warning', CANCELLED: 'secondary', EXPIRED: 'secondary',
  };

  if (!isSuperAdmin) {
    return <PageLoader />;
  }

  return (
    <div className="min-h-screen bg-muted/30">
      {/* Top nav */}
      <div className="bg-background border-b px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
            <Shield className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="font-bold text-base leading-none">VaidyaDesk</p>
            <p className="text-xs text-muted-foreground">Super Admin Console</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="destructive" className="text-xs">Super Admin</Badge>
          <Avatar name={`${user?.firstName} ${user?.lastName}`} size="sm" />
          <button
            onClick={() => logout.mutate()}
            className="p-2 rounded hover:bg-accent transition-colors"
            title="Logout"
          >
            <LogOut className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>
      </div>

      <div className="p-6 space-y-6 max-w-7xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold">SaaS Overview</h1>
          <p className="text-muted-foreground text-sm">Platform-wide metrics and clinic management</p>
        </div>

        {/* Stats */}
        {statsLoading ? <PageLoader /> : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Clinics" value={stats?.clinics.total ?? 0} icon={Building2} color="bg-blue-500" />
            <StatCard label="Active Subscriptions" value={stats?.clinics.active ?? 0} icon={CreditCard} color="bg-green-500" />
            <StatCard label="Trial Clinics" value={stats?.clinics.trial ?? 0} icon={AlertTriangle} color="bg-orange-500" />
            <StatCard label="Total Patients" value={stats?.patients.total ?? 0} icon={Users} color="bg-purple-500" />
          </div>
        )}

        {/* Secondary stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div><p className="text-sm text-muted-foreground">New this month</p><p className="text-2xl font-bold">{stats?.clinics.newThisMonth ?? 0}</p></div>
              <TrendingUp className="h-8 w-8 text-green-500" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div><p className="text-sm text-muted-foreground">Total users</p><p className="text-2xl font-bold">{stats?.users.total ?? 0}</p></div>
              <Users className="h-8 w-8 text-blue-500" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center justify-between">
              <div><p className="text-sm text-muted-foreground">Total prescriptions</p><p className="text-2xl font-bold">{stats?.prescriptions.total ?? 0}</p></div>
              <Package className="h-8 w-8 text-purple-500" />
            </CardContent>
          </Card>
        </div>

        {/* Clinics table */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <CardTitle className="text-base">All Clinics ({meta?.total ?? 0})</CardTitle>
              <Input
                placeholder="Search clinics..."
                leftIcon={<Search className="h-4 w-4" />}
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
                className="w-64"
              />
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {clinicsLoading ? <PageLoader /> : clinics.length === 0 ? (
              <EmptyState icon={Building2} title="No clinics found" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-muted/50">
                    <tr>
                      {['Clinic', 'Location', 'Plan', 'Patients', 'Status', 'Joined', 'Actions'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {clinics.map(clinic => {
                      const activeSub = clinic.subscriptions[0];
                      return (
                        <tr key={clinic.id} className="border-b hover:bg-muted/30">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <Avatar name={clinic.name} size="sm" />
                              <div>
                                <p className="text-sm font-medium">{clinic.name}</p>
                                <p className="text-xs text-muted-foreground">{clinic.email}</p>
                              </div>
                              {clinic.isVerified && <CheckCircle className="h-3.5 w-3.5 text-green-500 flex-shrink-0" />}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-sm text-muted-foreground">{[clinic.city, clinic.state].filter(Boolean).join(', ') || '—'}</td>
                          <td className="px-4 py-3">
                            {activeSub ? (
                              <div>
                                <Badge variant={planBadge[activeSub.status] ?? 'secondary'} className="text-[10px]">{activeSub.status}</Badge>
                                <p className="text-xs text-muted-foreground mt-0.5">{activeSub.plan.displayName}</p>
                              </div>
                            ) : <Badge variant="secondary">No plan</Badge>}
                          </td>
                          <td className="px-4 py-3 text-sm">{clinic._count.patients}</td>
                          <td className="px-4 py-3">
                            <Badge variant={clinic.isActive ? 'success' : 'destructive'}>
                              {clinic.isActive ? 'Active' : 'Suspended'}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-sm text-muted-foreground">{formatDate(clinic.createdAt)}</td>
                          <td className="px-4 py-3">
                            <div className="flex gap-1">
                              <button
                                onClick={() => router.push(`/super-admin/clinics/${clinic.id}`)}
                                className="p-1.5 hover:bg-accent rounded" title="View details">
                                <Eye className="h-4 w-4" />
                              </button>
                              {!clinic.isVerified && (
                                <button
                                  onClick={() => verifyClinic.mutate(clinic.id)}
                                  className="p-1.5 hover:bg-green-50 text-green-600 rounded" title="Verify clinic">
                                  <CheckCircle className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                onClick={() => toggleActive.mutate({ id: clinic.id, isActive: !clinic.isActive })}
                                className={cn('p-1.5 rounded', clinic.isActive ? 'hover:bg-red-50 text-red-500' : 'hover:bg-green-50 text-green-600')}
                                title={clinic.isActive ? 'Suspend' : 'Activate'}>
                                {clinic.isActive ? <XCircle className="h-4 w-4" /> : <CheckCircle className="h-4 w-4" />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Pagination */}
                {meta && meta.totalPages > 1 && (
                  <div className="flex items-center justify-between px-4 py-3 border-t">
                    <p className="text-sm text-muted-foreground">Page {page} of {meta.totalPages}</p>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}>Prev</Button>
                      <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page === meta.totalPages}>Next</Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
