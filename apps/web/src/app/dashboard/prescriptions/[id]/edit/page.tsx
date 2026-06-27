'use client';
import { useParams } from 'next/navigation';
import { usePrescription } from '@/hooks/usePrescriptions';
import { PrescriptionWriter } from '@/components/modules/prescription/PrescriptionWriter';
import { PageLoader } from '@/components/ui';

export default function EditPrescriptionPage() {
  const { id } = useParams<{ id: string }>();
  const { data: rx, isLoading } = usePrescription(id);
  if (isLoading) return <PageLoader />;
  return <PrescriptionWriter prescription={rx} />;
}
