'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  Building2, Users, CreditCard, Lock, Save, Plus,
  Trash2, Shield, CheckCircle2, AlertCircle,
} from 'lucide-react';
import {
  Button, Input, Select, Textarea, Card, CardHeader,
  CardTitle, CardContent, Badge, PageLoader, Avatar,
} from '@/components/ui';
import apiClient, { extractError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { useChangePassword } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'clinic',       label: 'Clinic Profile', icon: Building2 },
  { id: 'staff',        label: 'Staff',           icon: Users },
  { id: 'subscription', label: 'Subscription',    icon: CreditCard },
  { id: 'security',     label: 'Security',        icon: Lock },
];

const clinicSchema = z.object({
  name: z.string().min(2),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Invalid phone'),
  email: z.string().email(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().regex(/^\d{6}$/).optional().or(z.literal('')),
  gstin: z.string().optional(),
  registrationNo: z.string().optional(),
  website: z.string().url().optional().or(z.literal('')),
});

const staffSchema = z.object({
  firstName: z.string().min(1, 'Required'),
  lastName: z.string().min(1, 'Required'),
  email: z.string().email('Valid email required'),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Invalid phone'),
  role: z.enum(['DOCTOR', 'RECEPTIONIST', 'PHARMACIST']),
  qualification: z.string().optional(),
  password: z.string().min(8, 'Min 8 characters'),
});

const changePassSchema = z.object({
  currentPassword: z.string().min(1, 'Required'),
  newPassword: z.string().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])/, 'Weak password'),
  confirmPassword: z.string(),
}).refine(d => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

// ── Clinic Profile Tab ────────────────────────────────────────
function ClinicProfileTab() {
  const { data: clinic, isLoading } = useQuery({
    queryKey: ['clinic', 'profile'],
    queryFn: async () => { const r = await apiClient.get('/clinic/profile'); return r.data.data; },
  });
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(clinicSchema),
    values: clinic ?? {},
  });

  const update = useMutation({
    mutationFn: async (data: z.infer<typeof clinicSchema>) => { await apiClient.put('/clinic/profile', data); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['clinic'] }); toast.success('Clinic profile updated'); },
    onError: err => toast.error(extractError(err)),
  });

  if (isLoading) return <PageLoader />;

  return (
    <form onSubmit={handleSubmit(d => update.mutate(d))} className="space-y-5">
      <Card>
        <CardHeader><CardTitle className="text-base">Basic Information</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Clinic name" error={errors.name?.message} required {...register('name')} />
            <Input label="Phone number" error={errors.phone?.message} required {...register('phone')} />
            <Input label="Email address" type="email" error={errors.email?.message} required {...register('email')} />
            <Input label="Website" type="url" placeholder="https://..." {...register('website')} />
          </div>
          <Textarea label="Address" rows={2} {...register('address')} />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input label="City" {...register('city')} />
            <Input label="State" {...register('state')} />
            <Input label="Pincode" {...register('pincode')} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Legal & Compliance</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="GSTIN" placeholder="22AAAAA0000A1Z5" {...register('gstin')} />
            <Input label="Registration No." placeholder="Medical council reg. no." {...register('registrationNo')} />
          </div>
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" loading={update.isPending}><Save className="h-4 w-4" /> Save Changes</Button>
      </div>
    </form>
  );
}

// ── Staff Management Tab ──────────────────────────────────────
function StaffTab() {
  const [showAdd, setShowAdd] = useState(false);
  const qc = useQueryClient();

  const { data: staff, isLoading } = useQuery({
    queryKey: ['staff'],
    queryFn: async () => { const r = await apiClient.get('/clinic/staff'); return r.data.data as Array<{ id: string; firstName: string; lastName: string; email: string; role: string; isActive: boolean; lastLoginAt?: string; qualification?: string }>; },
  });

  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(staffSchema) });

  const addStaff = useMutation({
    mutationFn: async (data: z.infer<typeof staffSchema>) => { await apiClient.post('/clinic/staff', data); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['staff'] }); toast.success('Staff member added'); setShowAdd(false); reset(); },
    onError: err => toast.error(extractError(err)),
  });

  const removeStaff = useMutation({
    mutationFn: async (id: string) => { await apiClient.delete(`/clinic/staff/${id}`); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['staff'] }); toast.success('Staff removed'); },
    onError: err => toast.error(extractError(err)),
  });

  const roleColors: Record<string, 'info' | 'success' | 'purple' | 'warning'> = {
    DOCTOR: 'success', RECEPTIONIST: 'info', PHARMACIST: 'purple', CLINIC_ADMIN: 'warning',
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setShowAdd(!showAdd)}><Plus className="h-4 w-4" /> Add Staff</Button>
      </div>

      {showAdd && (
        <Card className="border-primary/30">
          <CardHeader className="pb-3"><CardTitle className="text-base">Add New Staff Member</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(d => addStaff.mutate(d))} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Input label="First name" error={errors.firstName?.message} required {...register('firstName')} />
                <Input label="Last name" error={errors.lastName?.message} required {...register('lastName')} />
                <Input label="Email" type="email" error={errors.email?.message} required {...register('email')} />
                <Input label="Phone" error={errors.phone?.message} required {...register('phone')} />
                <Select label="Role" options={[
                  { value: 'DOCTOR', label: 'Doctor' },
                  { value: 'RECEPTIONIST', label: 'Receptionist' },
                  { value: 'PHARMACIST', label: 'Pharmacist' },
                ]} required {...register('role')} />
                <Input label="Qualification" placeholder="BHMS, BAMS..." {...register('qualification')} />
                <Input label="Temporary password" type="password" error={errors.password?.message} required className="col-span-2" {...register('password')} />
              </div>
              <div className="flex gap-3 justify-end">
                <Button type="button" variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
                <Button type="submit" loading={addStaff.isPending}>Add Staff</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        {isLoading ? <PageLoader /> : (
          <div className="divide-y">
            {staff?.map(s => (
              <div key={s.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={`${s.firstName} ${s.lastName}`} size="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{s.firstName} {s.lastName}</p>
                  <p className="text-xs text-muted-foreground">{s.email} · {s.qualification ?? s.role}</p>
                </div>
                <Badge variant={roleColors[s.role] ?? 'secondary'}>{s.role.replace('_', ' ')}</Badge>
                <Badge variant={s.isActive ? 'success' : 'secondary'}>{s.isActive ? 'Active' : 'Inactive'}</Badge>
                <button onClick={() => { if (confirm(`Remove ${s.firstName}?`)) removeStaff.mutate(s.id); }}
                  className="p-1.5 text-destructive hover:bg-destructive/10 rounded">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── Subscription Tab ──────────────────────────────────────────
function SubscriptionTab() {
  const { data: sub, isLoading } = useQuery({
    queryKey: ['subscription'],
    queryFn: async () => { const r = await apiClient.get('/subscription/current'); return r.data.data as { status: string; planName: string; planDisplayName: string; endDate: string; features: Record<string, boolean> }; },
  });

  if (isLoading) return <PageLoader />;

  const daysLeft = sub ? Math.ceil((new Date(sub.endDate).getTime() - Date.now()) / 86400000) : 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="text-sm text-muted-foreground">Current plan</p>
              <p className="text-2xl font-bold mt-1">{sub?.planDisplayName ?? 'No active plan'}</p>
            </div>
            <Badge variant={sub?.status === 'ACTIVE' ? 'success' : sub?.status === 'TRIAL' ? 'warning' : 'secondary'} className="text-sm px-3 py-1">
              {sub?.status ?? 'Unknown'}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="bg-muted rounded-lg p-3">
              <p className="text-muted-foreground">Expires on</p>
              <p className="font-semibold mt-1">{sub?.endDate ? new Date(sub.endDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}</p>
            </div>
            <div className={cn('rounded-lg p-3', daysLeft <= 7 ? 'bg-red-50' : daysLeft <= 30 ? 'bg-yellow-50' : 'bg-green-50')}>
              <p className={cn('text-sm', daysLeft <= 7 ? 'text-red-600' : daysLeft <= 30 ? 'text-yellow-700' : 'text-green-700')}>Days remaining</p>
              <p className={cn('font-bold text-xl mt-1', daysLeft <= 7 ? 'text-red-600' : daysLeft <= 30 ? 'text-yellow-700' : 'text-green-700')}>{daysLeft} days</p>
            </div>
          </div>
          {daysLeft <= 30 && (
            <div className="mt-4 flex items-center gap-2 text-sm text-orange-600 bg-orange-50 p-3 rounded-lg">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              Renew soon to avoid interruption to your clinic operations.
            </div>
          )}
          <div className="mt-4 space-y-2">
            <Button className="w-full" size="lg" disabled>
              <CreditCard className="h-4 w-4" /> Renew / Upgrade Plan — Coming Soon
            </Button>
            <p className="text-xs text-muted-foreground text-center">Online payments will be available in the next version. Contact support to upgrade.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Plan Features</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(sub?.features ?? {}).map(([feature, enabled]) => (
              <div key={feature} className={cn('flex items-center gap-2 text-sm py-1', enabled ? 'text-foreground' : 'text-muted-foreground line-through')}>
                {enabled ? <CheckCircle2 className="h-4 w-4 text-green-500 flex-shrink-0" /> : <AlertCircle className="h-4 w-4 text-gray-400 flex-shrink-0" />}
                {feature.replace(/([A-Z])/g, ' $1').trim()}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Security Tab ──────────────────────────────────────────────
function SecurityTab() {
  const user = useAuthStore(s => s.user);
  const changePassword = useChangePassword();
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(changePassSchema) });

  return (
    <div className="space-y-4 max-w-md">
      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Lock className="h-4 w-4" /> Change Password</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(d => { changePassword.mutate(d); reset(); })} className="space-y-4">
            <Input label="Current password" type="password" error={errors.currentPassword?.message} required {...register('currentPassword')} />
            <Input label="New password" type="password" error={errors.newPassword?.message} hint="Min 8 chars with uppercase, number, special char" required {...register('newPassword')} />
            <Input label="Confirm new password" type="password" error={errors.confirmPassword?.message} required {...register('confirmPassword')} />
            <Button type="submit" loading={changePassword.isPending} className="w-full">Update Password</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Shield className="h-4 w-4" /> Account Info</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">Email</span><span className="font-medium">{user?.email}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Role</span><Badge>{user?.role?.replace('_', ' ')}</Badge></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Account status</span><Badge variant="success">Active</Badge></div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Main Settings Page ────────────────────────────────────────
export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState('clinic');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Settings</h1>
        <p className="text-muted-foreground text-sm">Manage your clinic profile, staff, and account</p>
      </div>

      <div className="flex gap-1 border-b overflow-x-auto scrollbar-hide">
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={cn('flex items-center gap-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors',
              activeTab === tab.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            <tab.icon className="h-4 w-4" />{tab.label}
          </button>
        ))}
      </div>

      <div className="animate-fade-in">
        {activeTab === 'clinic'       && <ClinicProfileTab />}
        {activeTab === 'staff'        && <StaffTab />}
        {activeTab === 'subscription' && <SubscriptionTab />}
        {activeTab === 'security'     && <SecurityTab />}
      </div>
    </div>
  );
}
