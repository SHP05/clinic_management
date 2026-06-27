import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import apiClient, { extractError } from '@/lib/api-client';

export interface Patient {
  id: string; uhid: string; firstName: string; lastName: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER'; phone?: string; email?: string;
  dateOfBirth?: string; age?: number; bloodGroup?: string;
  address?: string; city?: string; pincode?: string;
  occupation?: string; tags: string[]; isActive: boolean;
  createdAt: string; updatedAt: string;
  allergies?: Array<{ id: string; allergen: string; severity?: string }>;
  conditions?: Array<{ id: string; condition: string; isChronic: boolean }>;
  vitalSigns?: Array<{ id: string; bloodPressureSystolic?: number; bloodPressureDiastolic?: number; pulseRate?: number; temperature?: number; weight?: number; recordedAt: string }>;
  _count?: { appointments: number; prescriptions: number };
}

export interface PatientListParams {
  page?: number; limit?: number; search?: string;
  gender?: string; sortBy?: string; sortOrder?: string;
}

export const patientKeys = {
  all: ['patients'] as const,
  lists: () => [...patientKeys.all, 'list'] as const,
  list: (params: PatientListParams) => [...patientKeys.lists(), params] as const,
  detail: (id: string) => [...patientKeys.all, 'detail', id] as const,
  timeline: (id: string) => [...patientKeys.all, 'timeline', id] as const,
};

export function usePatients(params: PatientListParams = {}) {
  return useQuery({
    queryKey: patientKeys.list(params),
    queryFn: async () => {
      const res = await apiClient.get('/patients', { params });
      return res.data as { data: Patient[]; meta: { total: number; page: number; limit: number; totalPages: number } };
    },
    placeholderData: keepPreviousData,
    staleTime: 30000,
  });
}

export function usePatient(id: string) {
  return useQuery({
    queryKey: patientKeys.detail(id),
    queryFn: async () => {
      const res = await apiClient.get(`/patients/${id}`);
      return res.data.data as Patient;
    },
    enabled: !!id,
  });
}

export function usePatientTimeline(id: string) {
  return useQuery({
    queryKey: patientKeys.timeline(id),
    queryFn: async () => {
      const res = await apiClient.get(`/patients/${id}/timeline`);
      return res.data.data as { appointments: unknown[]; prescriptions: unknown[]; reports: unknown[]; vitals: unknown[] };
    },
    enabled: !!id,
  });
}

export function useCreatePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<Patient> & { allergies?: unknown[]; conditions?: unknown[] }) => {
      const res = await apiClient.post('/patients', data);
      return res.data.data as Patient;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: patientKeys.lists() });
      toast.success('Patient registered successfully');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useUpdatePatient(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<Patient>) => {
      const res = await apiClient.put(`/patients/${id}`, data);
      return res.data.data as Patient;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: patientKeys.detail(id) });
      qc.invalidateQueries({ queryKey: patientKeys.lists() });
      toast.success('Patient updated successfully');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useDeletePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { await apiClient.delete(`/patients/${id}`); },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: patientKeys.lists() });
      toast.success('Patient removed');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useAddVitals(patientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiClient.post(`/patients/${patientId}/vitals`, data);
      return res.data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: patientKeys.detail(patientId) });
      toast.success('Vitals recorded');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}
