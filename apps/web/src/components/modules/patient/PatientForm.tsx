'use client';
import { useRouter } from 'next/navigation';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2, ArrowLeft, Save } from 'lucide-react';
import { Button, Input, Select, Textarea, Card, CardHeader, CardTitle, CardContent, TagInput } from '@/components/ui';
import { useCreatePatient, useUpdatePatient, type Patient } from '@/hooks/usePatients';

const schema = z.object({
  firstName: z.string().min(1, 'Required'),
  lastName: z.string().min(1, 'Required'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Invalid number').optional().or(z.literal('')),
  email: z.string().email().optional().or(z.literal('')),
  dateOfBirth: z.string().optional(),
  age: z.coerce.number().int().min(0).max(150).optional(),
  bloodGroup: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().regex(/^\d{6}$/).optional().or(z.literal('')),
  occupation: z.string().optional(),
  maritalStatus: z.string().optional(),
  referredBy: z.string().optional(),
  emergencyContact: z.string().optional(),
  emergencyPhone: z.string().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).default([]),
  allergies: z.array(z.object({
    allergen: z.string().min(1, 'Required'),
    reaction: z.string().optional(),
    severity: z.string().optional(),
  })).default([]),
  conditions: z.array(z.object({
    condition: z.string().min(1, 'Required'),
    isChronic: z.boolean().default(false),
    notes: z.string().optional(),
  })).default([]),
});

type FormData = z.infer<typeof schema>;

export function PatientForm({ patient }: { patient?: Patient }) {
  const router = useRouter();
  const isEdit = !!patient;
  const create = useCreatePatient();
  const update = useUpdatePatient(patient?.id ?? '');

  const { register, handleSubmit, watch, setValue, control, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      firstName: patient?.firstName ?? '',
      lastName: patient?.lastName ?? '',
      gender: patient?.gender ?? 'MALE',
      phone: patient?.phone ?? '',
      email: patient?.email ?? '',
      age: patient?.age,
      bloodGroup: patient?.bloodGroup ?? '',
      address: patient?.address ?? '',
      city: patient?.city ?? '',
      pincode: patient?.pincode ?? '',
      tags: patient?.tags ?? [],
      allergies: patient?.allergies ?? [],
      conditions: patient?.conditions ?? [],
    },
  });

  const allergiesField = useFieldArray({ control, name: 'allergies' });
  const conditionsField = useFieldArray({ control, name: 'conditions' });
  const tags = watch('tags');

  const onSubmit = async (data: FormData) => {
    if (isEdit) {
      await update.mutateAsync(data);
    } else {
      await create.mutateAsync(data);
      router.push('/dashboard/patients');
    }
  };

  const sectionClass = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4';

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-xl font-bold">{isEdit ? 'Edit Patient' : 'Register New Patient'}</h1>
          <p className="text-sm text-muted-foreground">{isEdit ? 'Update patient information' : 'Add a new patient to the system'}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {/* Basic info */}
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Basic Information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className={sectionClass}>
              <Input label="First name" placeholder="Ramesh" error={errors.firstName?.message} required {...register('firstName')} />
              <Input label="Last name" placeholder="Patel" error={errors.lastName?.message} required {...register('lastName')} />
              <Select label="Gender" options={[{ value: 'MALE', label: 'Male' }, { value: 'FEMALE', label: 'Female' }, { value: 'OTHER', label: 'Other' }]} error={errors.gender?.message} required {...register('gender')} />
            </div>
            <div className={sectionClass}>
              <Input label="Date of birth" type="date" {...register('dateOfBirth')} />
              <Input label="Age (years)" type="number" placeholder="42" {...register('age')} />
              <Select label="Blood group" options={['A+','A-','B+','B-','AB+','AB-','O+','O-'].map(b => ({ value: b.replace('+','_POSITIVE').replace('-','_NEGATIVE'), label: b }))} placeholder="Unknown" {...register('bloodGroup')} />
            </div>
            <div className={sectionClass}>
              <Input label="Mobile number" type="tel" placeholder="9876543210" error={errors.phone?.message} {...register('phone')} />
              <Input label="Email (optional)" type="email" placeholder="patient@email.com" {...register('email')} />
              <Input label="Occupation" placeholder="Farmer, Teacher..." {...register('occupation')} />
            </div>
          </CardContent>
        </Card>

        {/* Address */}
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Address & Contact</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Textarea label="Address" placeholder="House no, Street, Area" rows={2} {...register('address')} />
            <div className={sectionClass}>
              <Input label="City / Town" placeholder="Anand" {...register('city')} />
              <Input label="Pincode" placeholder="388001" error={errors.pincode?.message} {...register('pincode')} />
              <Select label="Marital status" options={['Single','Married','Widowed','Divorced'].map(s => ({ value: s, label: s }))} placeholder="Select..." {...register('maritalStatus')} />
            </div>
            <div className={sectionClass}>
              <Input label="Emergency contact name" placeholder="Relative name" {...register('emergencyContact')} />
              <Input label="Emergency phone" type="tel" placeholder="9876543210" {...register('emergencyPhone')} />
              <Input label="Referred by" placeholder="Doctor / source" {...register('referredBy')} />
            </div>
          </CardContent>
        </Card>

        {/* Medical history */}
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Medical History</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            {/* Allergies */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium">Allergies</p>
                <Button type="button" variant="outline" size="sm" onClick={() => allergiesField.append({ allergen: '', reaction: '', severity: '' })}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </Button>
              </div>
              {allergiesField.fields.map((f, i) => (
                <div key={f.id} className="grid grid-cols-3 gap-2 mb-2">
                  <Input placeholder="Allergen (e.g. Penicillin)" {...register(`allergies.${i}.allergen`)} error={errors.allergies?.[i]?.allergen?.message} />
                  <Input placeholder="Reaction" {...register(`allergies.${i}.reaction`)} />
                  <div className="flex gap-2">
                    <Select options={['MILD','MODERATE','SEVERE'].map(s => ({ value: s, label: s }))} placeholder="Severity" className="flex-1" {...register(`allergies.${i}.severity`)} />
                    <button type="button" onClick={() => allergiesField.remove(i)} className="p-2 text-destructive hover:bg-destructive/10 rounded">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Chronic conditions */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium">Chronic Conditions</p>
                <Button type="button" variant="outline" size="sm" onClick={() => conditionsField.append({ condition: '', isChronic: true, notes: '' })}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </Button>
              </div>
              {conditionsField.fields.map((f, i) => (
                <div key={f.id} className="grid grid-cols-3 gap-2 mb-2">
                  <Input placeholder="Condition (e.g. Diabetes)" {...register(`conditions.${i}.condition`)} error={errors.conditions?.[i]?.condition?.message} />
                  <Input placeholder="Notes" {...register(`conditions.${i}.notes`)} />
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-sm flex-1">
                      <input type="checkbox" {...register(`conditions.${i}.isChronic`)} /> Chronic
                    </label>
                    <button type="button" onClick={() => conditionsField.remove(i)} className="p-2 text-destructive hover:bg-destructive/10 rounded">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Tags */}
            <div>
              <p className="text-sm font-medium mb-2">Tags</p>
              <TagInput tags={tags} onChange={t => setValue('tags', t)} placeholder="Add tag (press Enter)..." />
              <p className="text-xs text-muted-foreground mt-1">E.g. VIP, Senior, Diabetic, Follow-up needed</p>
            </div>

            <Textarea label="Notes" placeholder="Any additional notes about this patient..." rows={3} {...register('notes')} />
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="flex gap-3 justify-end">
          <Button type="button" variant="outline" onClick={() => router.back()}>Cancel</Button>
          <Button type="submit" loading={create.isPending || update.isPending}>
            <Save className="h-4 w-4" />
            {isEdit ? 'Save Changes' : 'Register Patient'}
          </Button>
        </div>
      </form>
    </div>
  );
}
