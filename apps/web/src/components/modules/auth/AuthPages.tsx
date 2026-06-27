'use client';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { Mail, KeyRound, ShieldCheck } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { useVerifyEmail, useResendOtp } from '@/hooks/useAuth';

const schema = z.object({
  email: z.string().email(),
  otp: z.string().length(6, 'OTP must be 6 digits').regex(/^\d+$/, 'Digits only'),
});

function AuthCard({ icon: Icon, title, subtitle, children }: {
  icon: React.ComponentType<{ className?: string }>;
  title: string; subtitle: string; children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md bg-background rounded-2xl shadow-lg border p-8">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
            <Icon className="h-8 w-8 text-primary" />
          </div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-muted-foreground text-sm mt-2">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

export function VerifyEmailPage() {
  const params = useSearchParams();
  const email = params.get('email') ?? '';
  const verify = useVerifyEmail();
  const resend = useResendOtp();

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email, otp: '' },
  });

  return (
    <AuthCard icon={ShieldCheck} title="Verify your email" subtitle={`We sent a 6-digit OTP to ${email ? email : 'your email'}`}>
      <form onSubmit={handleSubmit(d => verify.mutate(d))} className="space-y-4">
        <Input type="hidden" {...register('email')} />
        <Input
          label="6-digit OTP"
          type="text"
          inputMode="numeric"
          maxLength={6}
          placeholder="123456"
          className="text-center text-2xl tracking-widest font-mono"
          error={errors.otp?.message}
          {...register('otp')}
        />
        <Button type="submit" className="w-full" size="lg" loading={verify.isPending}>
          Verify & Login
        </Button>
        <button
          type="button"
          onClick={() => resend.mutate({ email, purpose: 'EMAIL_VERIFY' })}
          disabled={resend.isPending}
          className="w-full text-sm text-primary hover:underline disabled:opacity-50"
        >
          {resend.isPending ? 'Sending...' : 'Resend OTP'}
        </button>
        <p className="text-center text-sm text-muted-foreground">
          <Link href="/auth/login" className="hover:underline">← Back to login</Link>
        </p>
      </form>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(z.object({ email: z.string().email('Valid email required') })),
  });
  const { useResendOtp: _, ...rest } = { useResendOtp };

  return (
    <AuthCard icon={Mail} title="Forgot password" subtitle="Enter your email and we'll send a reset OTP">
      <form className="space-y-4">
        <Input label="Email address" type="email" placeholder="doctor@clinic.com" error={errors.email?.message} required {...register('email')} />
        <Button type="submit" className="w-full" size="lg">Send Reset OTP</Button>
        <p className="text-center text-sm text-muted-foreground">
          <Link href="/auth/login" className="hover:underline text-primary">← Back to login</Link>
        </p>
      </form>
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const params = useSearchParams();
  const schema2 = z.object({
    email: z.string().email(),
    otp: z.string().length(6),
    newPassword: z.string().min(8),
    confirmPassword: z.string(),
  }).refine(d => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(schema2),
    defaultValues: { email: params.get('email') ?? '' },
  });

  return (
    <AuthCard icon={KeyRound} title="Reset password" subtitle="Enter the OTP and choose a new password">
      <form className="space-y-4">
        <Input type="hidden" {...register('email')} />
        <Input label="OTP" type="text" inputMode="numeric" maxLength={6} placeholder="123456" className="text-center tracking-widest font-mono" error={errors.otp?.message} {...register('otp')} />
        <Input label="New password" type="password" placeholder="Min 8 characters" error={errors.newPassword?.message} {...register('newPassword')} />
        <Input label="Confirm password" type="password" placeholder="Repeat password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
        <Button type="submit" className="w-full" size="lg">Reset Password</Button>
        <p className="text-center text-sm"><Link href="/auth/login" className="text-primary hover:underline">← Back to login</Link></p>
      </form>
    </AuthCard>
  );
}
