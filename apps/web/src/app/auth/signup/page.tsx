'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Stethoscope, User, Building2, MapPin, ChevronRight, ChevronLeft, Eye, EyeOff } from 'lucide-react';
import { Button, Input, Select } from '@/components/ui';
import { useSignup } from '@/hooks/useAuth';

const schema = z.object({
  firstName: z.string().min(1, 'First name required'),
  lastName: z.string().min(1, 'Last name required'),
  email: z.string().email('Valid email required'),
  phone: z.string().regex(/^[6-9]\d{9}$/, '10-digit mobile number'),
  password: z.string().min(8, 'Min 8 characters').regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])/, 'Include uppercase, lowercase, number, special char'),
  confirmPassword: z.string(),
  clinicName: z.string().min(2, 'Clinic name required'),
  clinicType: z.enum(['HOMEOPATHY','AYURVEDA','NATUROPATHY','UNANI','SIDDHA','MULTI_SPECIALTY']),
  city: z.string().min(2, 'City required'),
  state: z.string().min(2, 'State required'),
  pincode: z.string().regex(/^\d{6}$/, '6-digit pincode'),
}).refine(d => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

type FormData = z.infer<typeof schema>;

const CLINIC_TYPES = [
  { value: 'HOMEOPATHY', label: 'Homeopathy (BHMS)' },
  { value: 'AYURVEDA', label: 'Ayurveda (BAMS)' },
  { value: 'NATUROPATHY', label: 'Naturopathy (BNYS)' },
  { value: 'UNANI', label: 'Unani' },
  { value: 'SIDDHA', label: 'Siddha' },
  { value: 'MULTI_SPECIALTY', label: 'Multi-specialty' },
];

const STATES = ['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Delhi','Jammu & Kashmir'].map(s => ({ value: s, label: s }));

const steps = [
  { title: 'Personal details', icon: User },
  { title: 'Clinic info', icon: Building2 },
  { title: 'Location', icon: MapPin },
];

export default function SignupPage() {
  const [step, setStep] = useState(0);
  const [showPass, setShowPass] = useState(false);
  const signup = useSignup();

  const { register, handleSubmit, trigger, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { clinicType: 'HOMEOPATHY' },
  });

  const nextStep = async () => {
    const fields: Record<number, (keyof FormData)[]> = {
      0: ['firstName', 'lastName', 'email', 'phone', 'password', 'confirmPassword'],
      1: ['clinicName', 'clinicType'],
    };
    const valid = await trigger(fields[step]);
    if (valid) setStep(s => s + 1);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-lg bg-background rounded-2xl shadow-lg border overflow-hidden">
        {/* Header */}
        <div className="bg-primary p-6 text-center">
          <div className="flex items-center justify-center gap-2 mb-3">
            <Stethoscope className="h-6 w-6 text-white" />
            <span className="text-xl font-bold text-white">VaidyaDesk</span>
          </div>
          <p className="text-primary-foreground/80 text-sm">30-day free trial · No credit card needed</p>
        </div>

        {/* Steps indicator */}
        <div className="flex border-b">
          {steps.map((s, i) => (
            <div key={i} className={`flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition-colors ${i === step ? 'text-primary border-b-2 border-primary' : i < step ? 'text-green-600' : 'text-muted-foreground'}`}>
              <s.icon className="h-4 w-4" />
              <span className="hidden sm:inline">{s.title}</span>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit(d => signup.mutate(d))} className="p-6">
          {/* Step 0 — Personal */}
          {step === 0 && (
            <div className="space-y-4 animate-fade-in">
              <h2 className="font-semibold text-lg mb-4">Personal details</h2>
              <div className="grid grid-cols-2 gap-3">
                <Input label="First name" placeholder="Priya" error={errors.firstName?.message} required {...register('firstName')} />
                <Input label="Last name" placeholder="Joshi" error={errors.lastName?.message} required {...register('lastName')} />
              </div>
              <Input label="Email address" type="email" placeholder="doctor@clinic.com" error={errors.email?.message} required {...register('email')} />
              <Input label="Mobile number" type="tel" placeholder="9876543210" hint="WhatsApp-enabled number preferred" error={errors.phone?.message} required {...register('phone')} />
              <Input label="Password" type={showPass ? 'text' : 'password'} placeholder="Min 8 chars with uppercase, number, symbol"
                rightIcon={<button type="button" onClick={() => setShowPass(!showPass)}>{showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>}
                error={errors.password?.message} required {...register('password')} />
              <Input label="Confirm password" type="password" placeholder="Repeat password" error={errors.confirmPassword?.message} required {...register('confirmPassword')} />
            </div>
          )}

          {/* Step 1 — Clinic */}
          {step === 1 && (
            <div className="space-y-4 animate-fade-in">
              <h2 className="font-semibold text-lg mb-4">Clinic information</h2>
              <Input label="Clinic name" placeholder="Joshi Homeopathy Clinic" error={errors.clinicName?.message} required {...register('clinicName')} />
              <Select label="Clinic type / Specialty" options={CLINIC_TYPES} error={errors.clinicType?.message} required {...register('clinicType')} />
            </div>
          )}

          {/* Step 2 — Location */}
          {step === 2 && (
            <div className="space-y-4 animate-fade-in">
              <h2 className="font-semibold text-lg mb-4">Clinic location</h2>
              <Input label="City / Town" placeholder="Anand" error={errors.city?.message} required {...register('city')} />
              <Select label="State" options={STATES} placeholder="Select state" error={errors.state?.message} required {...register('state')} />
              <Input label="Pincode" placeholder="388001" error={errors.pincode?.message} required {...register('pincode')} />
            </div>
          )}

          {/* Navigation */}
          <div className="flex gap-3 mt-6">
            {step > 0 && (
              <Button type="button" variant="outline" onClick={() => setStep(s => s - 1)} className="flex-1">
                <ChevronLeft className="h-4 w-4" /> Back
              </Button>
            )}
            {step < 2 ? (
              <Button type="button" onClick={nextStep} className="flex-1">
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button type="submit" className="flex-1" loading={signup.isPending}>
                Create my clinic account
              </Button>
            )}
          </div>

          <p className="text-center text-sm text-muted-foreground mt-4">
            Already have an account?{' '}
            <Link href="/auth/login" className="text-primary font-medium hover:underline">Login</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
