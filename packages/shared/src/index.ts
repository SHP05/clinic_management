// @vaidyadesk/shared — shared types and utilities

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  meta?: PaginationMeta;
  errors?: unknown;
  code?: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export type UserRole = 'SUPER_ADMIN' | 'CLINIC_ADMIN' | 'DOCTOR' | 'RECEPTIONIST' | 'PHARMACIST';
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type AppointmentStatus = 'SCHEDULED' | 'WAITING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'RESCHEDULED';
export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED';

export const INDIAN_STATES = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh',
  'Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka',
  'Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram',
  'Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu',
  'Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Delhi','Jammu & Kashmir','Ladakh',
] as const;

export const HOMEOPATHIC_POTENCIES = [
  'Q','6C','12C','30C','200C','1M','10M','50M','CM',
  'LM1','LM2','LM3','LM4','LM5','LM6',
  '3X','6X','12X','30X',
] as const;

export const DOSAGE_FREQUENCIES: Record<string, string> = {
  ONCE_DAILY: 'Once daily',
  TWICE_DAILY: 'Twice daily (BD)',
  THRICE_DAILY: 'Thrice daily (TDS)',
  FOUR_TIMES_DAILY: '4 times daily (QDS)',
  BEFORE_MEALS: 'Before meals',
  AFTER_MEALS: 'After meals',
  AT_BEDTIME: 'At bedtime (HS)',
  MORNING_ONLY: 'Morning only',
  EVENING_ONLY: 'Evening only',
  AS_NEEDED: 'As needed (SOS)',
  ONCE_WEEKLY: 'Once weekly',
  TWICE_WEEKLY: 'Twice weekly',
};

export function formatINR(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

export function formatIndianDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

export function generateUHID(prefix: string, seq: number): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `${prefix.toUpperCase()}-${date}-${String(seq).padStart(4, '0')}`;
}
