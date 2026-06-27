'use client';
import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useDebounce } from 'use-debounce';
import {
  Search, UserPlus, Filter, Phone, MoreVertical,
  Eye, Edit, Trash2, Users, ChevronLeft, ChevronRight,
} from 'lucide-react';
import {
  Button, Input, Badge, Card, CardContent, Avatar,
  EmptyState, PageLoader, Select,
} from '@/components/ui';
import { usePatients, useDeletePatient, type Patient } from '@/hooks/usePatients';
import { formatDate, cn } from '@/lib/utils';

const genderBadge: Record<string, 'info' | 'purple' | 'secondary'> = {
  MALE: 'info', FEMALE: 'purple', OTHER: 'secondary',
};

function PatientRow({ patient, onView, onEdit, onDelete }: {
  patient: Patient;
  onView: (p: Patient) => void;
  onEdit: (p: Patient) => void;
  onDelete: (p: Patient) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <tr className="border-b hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => onView(patient)}>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <Avatar name={`${patient.firstName} ${patient.lastName}`} size="sm" />
          <div>
            <p className="font-medium text-sm">{patient.firstName} {patient.lastName}</p>
            <p className="text-xs text-muted-foreground">{patient.uhid}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-muted-foreground">{patient.age ?? '—'}</td>
      <td className="px-4 py-3">
        <Badge variant={genderBadge[patient.gender] ?? 'secondary'} className="text-[10px]">
          {patient.gender}
        </Badge>
      </td>
      <td className="px-4 py-3 text-sm">
        {patient.phone ? (
          <a href={`tel:${patient.phone}`} onClick={e => e.stopPropagation()} className="flex items-center gap-1 text-primary hover:underline">
            <Phone className="h-3 w-3" />{patient.phone}
          </a>
        ) : '—'}
      </td>
      <td className="px-4 py-3 text-sm text-muted-foreground">{patient.city ?? '—'}</td>
      <td className="px-4 py-3 text-sm text-muted-foreground">{patient._count?.appointments ?? 0}</td>
      <td className="px-4 py-3 text-sm text-muted-foreground">{formatDate(patient.createdAt)}</td>
      <td className="px-4 py-3">
        <div className="relative" onClick={e => e.stopPropagation()}>
          <button onClick={() => setMenuOpen(!menuOpen)} className="p-1.5 rounded hover:bg-accent">
            <MoreVertical className="h-4 w-4" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-8 z-10 bg-background border rounded-lg shadow-lg py-1 w-36">
              <button onClick={() => { onView(patient); setMenuOpen(false); }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted w-full text-left">
                <Eye className="h-4 w-4" /> View
              </button>
              <button onClick={() => { onEdit(patient); setMenuOpen(false); }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted w-full text-left">
                <Edit className="h-4 w-4" /> Edit
              </button>
              <button onClick={() => { onDelete(patient); setMenuOpen(false); }} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted w-full text-left text-destructive">
                <Trash2 className="h-4 w-4" /> Delete
              </button>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function PatientsPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [gender, setGender] = useState('');
  const [page, setPage] = useState(1);
  const [debouncedSearch] = useDebounce(search, 400);

  const { data, isLoading } = usePatients({
    search: debouncedSearch || undefined,
    gender: gender || undefined,
    page,
    limit: 20,
  });

  const deletePatient = useDeletePatient();

  const handleDelete = useCallback((p: Patient) => {
    if (confirm(`Delete ${p.firstName} ${p.lastName}? This cannot be undone.`)) {
      deletePatient.mutate(p.id);
    }
  }, [deletePatient]);

  const patients = data?.data ?? [];
  const meta = data?.meta;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Patients</h1>
          <p className="text-muted-foreground text-sm">{meta?.total ?? 0} registered patients</p>
        </div>
        <Button onClick={() => router.push('/dashboard/patients/new')}>
          <UserPlus className="h-4 w-4" /> New Patient
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <Input
                placeholder="Search by name, phone, UHID..."
                leftIcon={<Search className="h-4 w-4" />}
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <Select
              options={[
                { value: 'MALE', label: 'Male' },
                { value: 'FEMALE', label: 'Female' },
                { value: 'OTHER', label: 'Other' },
              ]}
              placeholder="All Genders"
              value={gender}
              onChange={e => { setGender(e.target.value); setPage(1); }}
              className="w-full sm:w-40"
            />
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          {isLoading ? <PageLoader /> : patients.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No patients found"
              description={search ? `No patients match "${search}"` : 'Add your first patient to get started'}
              action={<Button onClick={() => router.push('/dashboard/patients/new')}><UserPlus className="h-4 w-4" />Add Patient</Button>}
            />
          ) : (
            <table className="w-full">
              <thead className="bg-muted/50">
                <tr>
                  {['Patient', 'Age', 'Gender', 'Phone', 'City', 'Visits', 'Registered', ''].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {patients.map(p => (
                  <PatientRow
                    key={p.id}
                    patient={p}
                    onView={p => router.push(`/dashboard/patients/${p.id}`)}
                    onEdit={p => router.push(`/dashboard/patients/${p.id}/edit`)}
                    onDelete={handleDelete}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        {meta && meta.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <p className="text-sm text-muted-foreground">
              Showing {((meta.page - 1) * meta.limit) + 1}–{Math.min(meta.page * meta.limit, meta.total)} of {meta.total}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="flex items-center text-sm px-2">{page} / {meta.totalPages}</span>
              <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={page === meta.totalPages}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
