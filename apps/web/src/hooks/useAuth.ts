import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import apiClient, { extractError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

// ── Types ─────────────────────────────────────────────────────
interface SignupPayload {
  firstName: string; lastName: string; email: string; phone: string;
  password: string; clinicName: string; clinicType: string;
  city: string; state: string; pincode: string;
}

interface LoginPayload { email: string; password: string; rememberMe?: boolean }
interface VerifyEmailPayload { email: string; otp: string }
interface ForgotPasswordPayload { email: string }
interface ResetPasswordPayload { email: string; otp: string; newPassword: string; confirmPassword: string }
interface ChangePasswordPayload { currentPassword: string; newPassword: string; confirmPassword: string }

// ── Query keys ────────────────────────────────────────────────
export const authKeys = {
  profile: ['auth', 'profile'] as const,
  sessions: ['auth', 'sessions'] as const,
};

// ── Hooks ─────────────────────────────────────────────────────
export function useSignup() {
  const router = useRouter();

  return useMutation({
    mutationFn: async (data: SignupPayload) => {
      const res = await apiClient.post('/auth/signup', data);
      return res.data.data as { email: string; userId: string; clinicId: string };
    },
    onSuccess: (data) => {
      toast.success('Account created! Please verify your email.');
      router.push(`/auth/verify-email?email=${encodeURIComponent(data.email)}`);
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useLogin() {
  const router = useRouter();
  const setAuth = useAuthStore(s => s.setAuth);

  return useMutation({
    mutationFn: async (data: LoginPayload) => {
      const res = await apiClient.post('/auth/login', data);
      return res.data.data as { accessToken: string; user: import('@/stores/auth.store').AuthUser };
    },
    onSuccess: (data) => {
      setAuth(data.user, data.accessToken);
      toast.success(`Welcome back, Dr. ${data.user.firstName}!`);
      if (data.user.role === 'SUPER_ADMIN') {
        router.push('/super-admin/dashboard');
      } else {
        router.push('/dashboard');
      }
    },
    onError: (err) => {
      const message = extractError(err);
      if (message.includes('EMAIL_NOT_VERIFIED')) {
        toast.error('Please verify your email first. Check your inbox.');
      } else {
        toast.error(message);
      }
    },
  });
}

export function useVerifyEmail() {
  const router = useRouter();
  const setAuth = useAuthStore(s => s.setAuth);

  return useMutation({
    mutationFn: async (data: VerifyEmailPayload) => {
      const res = await apiClient.post('/auth/verify-email', data);
      return res.data.data as { accessToken: string };
    },
    onSuccess: () => {
      toast.success('Email verified! You are now logged in.');
      router.push('/dashboard');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: async (data: ForgotPasswordPayload) => {
      await apiClient.post('/auth/forgot-password', data);
    },
    onSuccess: () => toast.success('If an account exists, a reset OTP has been sent.'),
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useResetPassword() {
  const router = useRouter();

  return useMutation({
    mutationFn: async (data: ResetPasswordPayload) => {
      await apiClient.post('/auth/reset-password', data);
    },
    onSuccess: () => {
      toast.success('Password reset successfully. Please login.');
      router.push('/auth/login');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useLogout() {
  const router = useRouter();
  const logout = useAuthStore(s => s.logout);
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async () => { await apiClient.post('/auth/logout'); },
    onSettled: () => {
      logout();
      qc.clear();
      router.push('/auth/login');
      toast.success('Logged out successfully');
    },
  });
}

export function useChangePassword() {
  const logout = useAuthStore(s => s.logout);
  const router = useRouter();

  return useMutation({
    mutationFn: async (data: ChangePasswordPayload) => {
      await apiClient.post('/auth/change-password', data);
    },
    onSuccess: () => {
      toast.success('Password changed. Please login again.');
      logout();
      router.push('/auth/login');
    },
    onError: (err) => toast.error(extractError(err)),
  });
}

export function useProfile() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);

  return useQuery({
    queryKey: authKeys.profile,
    queryFn: async () => {
      const res = await apiClient.get('/auth/me');
      return res.data.data as import('@/stores/auth.store').AuthUser;
    },
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });
}

export function useResendOtp() {
  return useMutation({
    mutationFn: async (data: { email: string; purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET' }) => {
      await apiClient.post('/auth/resend-otp', data);
    },
    onSuccess: () => toast.success('OTP sent! Check your email.'),
    onError: (err) => toast.error(extractError(err)),
  });
}
