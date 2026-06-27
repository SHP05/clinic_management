import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import apiClient, { extractError } from '@/lib/api-client';

export interface Medicine {
  id?: string; medicineCatalogId?: string; medicineName: string; genericName?: string;
  potency?: string; form?: string; dose: string;
  frequency: string; frequencyCustom?: string;
  route: string; duration: number; quantity?: number;
  unit?: string; instructions?: string; isOptional: boolean; sortOrder: number;
}

export interface Prescription {
  id: string; prescriptionNo: string; status: string; date: string;
  patientId: string; doctorId: string; appointmentId?: string;
  chiefComplaints: string[]; symptoms: string[]; symptomDetails: Record<string, unknown>;
  examinationNotes?: string; investigations?: string;
  diagnosis?: string; differentialDx: string[];
  medicines: Medicine[];
  advice?: string; dietInstructions?: string; lifestyleAdvice?: string;
  followUpDate?: string; followUpNotes?: string;
  repertoryNotes?: string; miasm?: string; constitution?: string;
  isPrinted: boolean; isSentToPatient: boolean; pdfUrl?: string;
  patient: { id: string; uhid: string; firstName: string; lastName: string; phone?: string; gender: string; age?: number; dateOfBirth?: string; bloodGroup?: string; allergies: unknown[] };
  doctor: { id: string; firstName: string; lastName: string; qualification?: string; registrationNo?: string };
  tenant: { id: string; name: string; phone: string; address?: string; city?: string; logoUrl?: string };
}

export interface RepertoryRubric {
  id: string; rubric: string; shortRubric: string; path: string; level: number; remedyCount: number;
  chapter: { name: string; displayName: string };
  medicines: Array<{ grade: number; medicine: { name: string; abbreviation: string } }>;
}

export interface MedicineCatalogItem {
  id: string; name: string; abbreviation?: string; commonName?: string;
  category: string; availablePotencies: string[]; keynotes: string[];
}

export const prescriptionKeys = {
  all: ['prescriptions'] as const,
  lists: () => [...prescriptionKeys.all, 'list'] as const,
  list: (p: Record<string, unknown>) => [...prescriptionKeys.lists(), p] as const,
  detail: (id: string) => [...prescriptionKeys.all, id] as const,
  templates: ['prescription-templates'] as const,
  chapters: ['repertory', 'chapters'] as const,
  rubrics: (chapterId: string, parentId?: string) => ['repertory', 'rubrics', chapterId, parentId] as const,
  search: (q: string) => ['repertory', 'search', q] as const,
  medicineSearch: (q: string) => ['medicines', 'search', q] as const,
};

export function usePrescriptions(params: Record<string, unknown> = {}) {
  return useQuery({
    queryKey: prescriptionKeys.list(params),
    queryFn: async () => {
      const res = await apiClient.get('/prescriptions', { params });
      return res.data as { data: Prescription[]; meta: { total: number; totalPages: number; page: number; limit: number } };
    },
    placeholderData: keepPreviousData,
  });
}

export function usePrescription(id: string) {
  return useQuery({
    queryKey: prescriptionKeys.detail(id),
    queryFn: async () => {
      const res = await apiClient.get(`/prescriptions/${id}`);
      return res.data.data as Prescription;
    },
    enabled: !!id,
  });
}

export function useCreatePrescription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<Prescription> & { medicines: Medicine[] }) => {
      const res = await apiClient.post('/prescriptions', data);
      return res.data.data as Prescription;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: prescriptionKeys.lists() });
      toast.success('Prescription created successfully');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useUpdatePrescription(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<Prescription>) => {
      const res = await apiClient.put(`/prescriptions/${id}`, data);
      return res.data.data as Prescription;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: prescriptionKeys.detail(id) });
      qc.invalidateQueries({ queryKey: prescriptionKeys.lists() });
      toast.success('Prescription saved');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useRepeatPrescription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.post(`/prescriptions/${id}/repeat`);
      return res.data.data as Prescription;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: prescriptionKeys.lists() });
      toast.success('Prescription repeated successfully');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function usePrintPrescription(id: string) {
  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.get(`/prescriptions/${id}/print`);
      return res.data as string;
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useRepertoryChapters() {
  return useQuery({
    queryKey: prescriptionKeys.chapters,
    queryFn: async () => {
      const res = await apiClient.get('/prescriptions/repertory/chapters');
      return res.data.data as Array<{ id: string; name: string; displayName: string; _count: { rubrics: number } }>;
    },
    staleTime: Infinity,
  });
}

export function useRepertorySearch(query: string) {
  return useQuery({
    queryKey: prescriptionKeys.search(query),
    queryFn: async () => {
      const res = await apiClient.get('/prescriptions/repertory/search', { params: { query, limit: 30 } });
      return res.data.data as RepertoryRubric[];
    },
    enabled: query.length >= 2,
    staleTime: 60000,
  });
}

export function useRepertorize() {
  return useMutation({
    mutationFn: async (rubricIds: string[]) => {
      const res = await apiClient.post('/prescriptions/repertory/repertorize', { rubricIds });
      return res.data.data as Array<{
        medicine: { id: string; name: string; abbreviation: string; keynotes: string[] };
        totalScore: number; rubricCount: number;
        rubrics: Array<{ rubric: string; grade: number }>;
      }>;
    },
  });
}

export function useMedicineSearch(query: string) {
  return useQuery({
    queryKey: prescriptionKeys.medicineSearch(query),
    queryFn: async () => {
      const res = await apiClient.get('/prescriptions/medicines/search', { params: { q: query } });
      return res.data.data as MedicineCatalogItem[];
    },
    enabled: query.length >= 2,
    staleTime: 60000,
  });
}

export function useTemplates() {
  return useQuery({
    queryKey: prescriptionKeys.templates,
    queryFn: async () => {
      const res = await apiClient.get('/prescriptions/templates');
      return res.data.data as Array<{ id: string; name: string; description?: string; medicines: Medicine[] }>;
    },
  });
}
