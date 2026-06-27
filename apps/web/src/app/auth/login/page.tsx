'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Stethoscope, Lock, Mail } from 'lucide-react';
import { Button, Input, Alert } from '@/components/ui';
import { useLogin } from '@/hooks/useAuth';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().default(false),
});
type FormData = z.infer<typeof schema>;

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const login = useLogin();

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  return (
    <div className="min-h-screen flex">
      {/* Left — branding */}
      <div className="hidden lg:flex lg:w-1/2 bg-primary flex-col justify-between p-12">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-white/20 flex items-center justify-center">
            <Stethoscope className="h-6 w-6 text-white" />
          </div>
          <span className="text-2xl font-bold text-white">VaidyaDesk</span>
        </div>
        <div>
          <h2 className="text-4xl font-bold text-white mb-4">
            Smart clinic management for AYUSH doctors
          </h2>
          <p className="text-primary-foreground/80 text-lg">
            Manage patients, prescriptions, and appointments — all in one place. Built for BHMS, BAMS, Ayurveda & Homeopathy doctors.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-4">
            {[
              { label: '5,000+', sub: 'Doctors trust us' },
              { label: '2M+', sub: 'Prescriptions generated' },
              { label: '99.9%', sub: 'Uptime guaranteed' },
              { label: '4.9★', sub: 'Average rating' },
            ].map(s => (
              <div key={s.label} className="bg-white/10 rounded-xl p-4">
                <p className="text-2xl font-bold text-white">{s.label}</p>
                <p className="text-primary-foreground/70 text-sm">{s.sub}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="text-primary-foreground/50 text-sm">© 2024 VaidyaDesk · vaidyadesk.in</p>
      </div>

      {/* Right — form */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          {/* Mobile logo */}
          <div className="flex items-center gap-2 mb-8 lg:hidden">
            <div className="h-9 w-9 rounded-lg bg-primary flex items-center justify-center">
              <Stethoscope className="h-5 w-5 text-white" />
            </div>
            <span className="text-xl font-bold">VaidyaDesk</span>
          </div>

          <h1 className="text-2xl font-bold mb-1">Welcome back</h1>
          <p className="text-muted-foreground mb-8">Login to your clinic dashboard</p>

          <form onSubmit={handleSubmit(d => login.mutate(d))} className="space-y-4">
            <Input
              label="Email address"
              type="email"
              placeholder="doctor@clinic.com"
              leftIcon={<Mail className="h-4 w-4" />}
              error={errors.email?.message}
              autoComplete="email"
              {...register('email')}
            />
            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Enter your password"
              leftIcon={<Lock className="h-4 w-4" />}
              rightIcon={
                <button type="button" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
              error={errors.password?.message}
              autoComplete="current-password"
              {...register('password')}
            />

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="rounded" {...register('rememberMe')} />
                Remember me
              </label>
              <Link href="/auth/forgot-password" className="text-sm text-primary hover:underline">
                Forgot password?
              </Link>
            </div>

            <Button type="submit" className="w-full" size="lg" loading={login.isPending}>
              Login to Dashboard
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground mt-6">
            New clinic?{' '}
            <Link href="/auth/signup" className="text-primary font-medium hover:underline">
              Start free 30-day trial
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
