import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import apiClient, { extractError } from '@/lib/api-client';

export interface Appointment {
  id: string; tokenNumber?: number; status: string; type: string;
  appointmentDate: string; startTime: string; endTime?: string;
  chiefComplaint?: string; notes?: string; followUpDate?: string;
  cancelReason?: string; checkedInAt?: string; consultStartAt?: string;
  patient: { id: string; uhid: string; firstName: string; lastName: string; phone?: string; gender: string };
  prescription?: { id: string; prescriptionNo: string; status: string } | null;
  createdAt: string;
}

export interface AppointmentListParams {
  page?: number; limit?: number; date?: string;
  dateFrom?: string; dateTo?: string; status?: string;
  doctorId?: string; patientId?: string; type?: string;
  sortBy?: string; sortOrder?: string;
}

export const appointmentKeys = {
  all: ['appointments'] as const,
  lists: () => [...appointmentKeys.all, 'list'] as const,
  list: (p: AppointmentListParams) => [...appointmentKeys.lists(), p] as const,
  detail: (id: string) => [...appointmentKeys.all, id] as const,
  queue: (doctorId: string, date: string) => [...appointmentKeys.all, 'queue', doctorId, date] as const,
  stats: (date: string) => [...appointmentKeys.all, 'stats', date] as const,
};

export function useAppointments(params: AppointmentListParams = {}) {
  return useQuery({
    queryKey: appointmentKeys.list(params),
    queryFn: async () => {
      const res = await apiClient.get('/appointments', { params });
      return res.data as { data: Appointment[]; meta: { total: number; page: number; limit: number; totalPages: number } };
    },
    placeholderData: keepPreviousData,
  });
}

export function useAppointment(id: string) {
  return useQuery({
    queryKey: appointmentKeys.detail(id),
    queryFn: async () => {
      const res = await apiClient.get(`/appointments/${id}`);
      return res.data.data as Appointment;
    },
    enabled: !!id,
  });
}

export function useOpdQueue(doctorId: string, date: string) {
  return useQuery({
    queryKey: appointmentKeys.queue(doctorId, date),
    queryFn: async () => {
      const res = await apiClient.get('/appointments/queue', { params: { doctorId, date } });
      return res.data.data as Appointment[];
    },
    enabled: !!doctorId,
    refetchInterval: 30000,
  });
}

export function useDayStats(date: string) {
  return useQuery({
    queryKey: appointmentKeys.stats(date),
    queryFn: async () => {
      const res = await apiClient.get('/appointments/stats/day', { params: { date } });
      return res.data.data as Array<{ status: string; _count: { status: number } }>;
    },
    refetchInterval: 60000,
  });
}

export function useCreateAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      patientId: string; doctorId: string; appointmentDate: string;
      startTime: string; type: string; chiefComplaint?: string; notes?: string;
    }) => {
      const res = await apiClient.post('/appointments', data);
      return res.data.data as Appointment;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: appointmentKeys.lists() });
      toast.success('Appointment booked successfully');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useUpdateAppointment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: Partial<Appointment> & { cancelReason?: string }) => {
      const res = await apiClient.put(`/appointments/${id}`, data);
      return res.data.data as Appointment;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: appointmentKeys.all });
      toast.success('Appointment updated');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useCheckIn(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.patch(`/appointments/${id}/check-in`);
      return res.data.data as Appointment;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: appointmentKeys.all });
      toast.success('Patient checked in');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useCancelAppointment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (reason?: string) => {
      const res = await apiClient.patch(`/appointments/${id}/cancel`, { reason });
      return res.data.data as Appointment;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: appointmentKeys.all });
      toast.success('Appointment cancelled');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}
