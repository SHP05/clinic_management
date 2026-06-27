import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'SUPER_ADMIN' | 'CLINIC_ADMIN' | 'DOCTOR' | 'RECEPTIONIST' | 'PHARMACIST';
  tenantId: string | null;
  isEmailVerified: boolean;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setAuth: (user: AuthUser, accessToken: string) => void;
  setTokens: (accessToken: string) => void;
  setUser: (user: AuthUser) => void;
  setLoading: (loading: boolean) => void;
  logout: () => void;
  isRole: (...roles: AuthUser['role'][]) => boolean;
  isSuperAdmin: () => boolean;
  isClinicAdmin: () => boolean;
  isDoctor: () => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,

      setAuth: (user, accessToken) => set({
        user,
        accessToken,
        isAuthenticated: true,
        isLoading: false,
      }),

      setTokens: (accessToken) => set({ accessToken }),

      setUser: (user) => set({ user }),

      setLoading: (isLoading) => set({ isLoading }),

      logout: () => set({
        user: null,
        accessToken: null,
        isAuthenticated: false,
        isLoading: false,
      }),

      isRole: (...roles) => {
        const { user } = get();
        return user !== null && roles.includes(user.role);
      },

      isSuperAdmin: () => get().user?.role === 'SUPER_ADMIN',
      isClinicAdmin: () => get().user?.role === 'CLINIC_ADMIN',
      isDoctor: () => ['DOCTOR', 'CLINIC_ADMIN'].includes(get().user?.role ?? ''),
    }),
    {
      name: 'vaidyadesk-auth',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

// Clinic store
interface ClinicState {
  clinicId: string | null;
  clinicName: string | null;
  clinicSlug: string | null;
  features: Record<string, boolean>;
  planName: string | null;
  setClinic: (data: Partial<ClinicState>) => void;
  hasFeature: (feature: string) => boolean;
}

export const useClinicStore = create<ClinicState>()(
  persist(
    (set, get) => ({
      clinicId: null,
      clinicName: null,
      clinicSlug: null,
      features: {},
      planName: null,
      setClinic: (data) => set(data),
      hasFeature: (feature) => get().features[feature] === true,
    }),
    { name: 'vaidyadesk-clinic', storage: createJSONStorage(() => localStorage) }
  )
);
