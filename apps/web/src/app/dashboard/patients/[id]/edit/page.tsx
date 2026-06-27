'use client';
import { useParams } from 'next/navigation';
import { usePatient } from '@/hooks/usePatients';
import { PatientForm } from '@/components/modules/patient/PatientForm';
import { PageLoader } from '@/components/ui';

export default function EditPatientPage() {
  const { id } = useParams<{ id: string }>();
  const { data: patient, isLoading } = usePatient(id);
  if (isLoading) return <PageLoader />;
  return <PatientForm patient={patient} />;
}
