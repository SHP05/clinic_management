'use client';
import { useState, useCallback } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { useRouter, useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useDebounce } from 'use-debounce';
import {
  Plus, Trash2, Search, Book, ChevronDown, ChevronUp,
  Save, Printer, ArrowLeft, Wand2, Copy, AlertCircle, Check,
} from 'lucide-react';
import {
  Button, Input, Textarea, Select, Card, CardHeader,
  CardTitle, CardContent, Badge, PageLoader, TagInput,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  useCreatePrescription, useUpdatePrescription, usePrintPrescription,
  useRepertorySearch, useRepertorize, useMedicineSearch, useTemplates,
  type Medicine, type Prescription,
} from '@/hooks/usePrescriptions';
import { usePatient } from '@/hooks/usePatients';

// ── Zod Schema ────────────────────────────────────────────────
const medicineSchema = z.object({
  medicineCatalogId: z.string().optional(),
  medicineName: z.string().min(1, 'Medicine name required'),
  potency: z.string().optional(),
  form: z.string().optional(),
  dose: z.string().min(1, 'Dose required'),
  frequency: z.string().default('TWICE_DAILY'),
  route: z.string().default('ORAL'),
  duration: z.coerce.number().int().min(1).max(365).default(7),
  instructions: z.string().optional(),
  isOptional: z.boolean().default(false),
  sortOrder: z.number().default(0),
});

const schema = z.object({
  patientId: z.string().min(1, 'Patient required'),
  chiefComplaints: z.array(z.string()).default([]),
  symptoms: z.array(z.string()).default([]),
  examinationNotes: z.string().optional(),
  investigations: z.string().optional(),
  diagnosis: z.string().optional(),
  differentialDx: z.array(z.string()).default([]),
  medicines: z.array(medicineSchema).default([]),
  advice: z.string().optional(),
  dietInstructions: z.string().optional(),
  lifestyleAdvice: z.string().optional(),
  followUpDate: z.string().optional(),
  followUpNotes: z.string().optional(),
  repertoryNotes: z.string().optional(),
  miasm: z.string().optional(),
  constitution: z.string().optional(),
  status: z.enum(['DRAFT', 'FINALIZED']).default('DRAFT'),
});

type FormData = z.infer<typeof schema>;

const FREQUENCIES = [
  { value: 'ONCE_DAILY', label: 'Once daily' },
  { value: 'TWICE_DAILY', label: 'Twice daily' },
  { value: 'THRICE_DAILY', label: 'Thrice daily' },
  { value: 'FOUR_TIMES_DAILY', label: '4 times daily' },
  { value: 'BEFORE_MEALS', label: 'Before meals' },
  { value: 'AFTER_MEALS', label: 'After meals' },
  { value: 'AT_BEDTIME', label: 'At bedtime' },
  { value: 'MORNING_ONLY', label: 'Morning only' },
  { value: 'EVENING_ONLY', label: 'Evening only' },
  { value: 'AS_NEEDED', label: 'As needed (SOS)' },
];

const POTENCIES = ['Q', '6C', '12C', '30C', '200C', '1M', '10M', '50M', 'CM', 'LM1', 'LM2', 'LM3'];
const FORMS = ['Globules', 'Liquid Drops', 'Tablet', 'Mother Tincture', 'Cream', 'Powder', 'Syrup'];

// ── Repertory Search Panel ────────────────────────────────────
function RepertoryPanel({ onSelect }: { onSelect: (rubricId: string, rubric: string) => void }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [debouncedQ] = useDebounce(query, 400);
  const { data: rubrics, isLoading } = useRepertorySearch(debouncedQ);
  const repertorize = useRepertorize();

  const toggleSelect = (id: string, rubric: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else { next.add(id); onSelect(id, rubric); }
      return next;
    });
  };

  const gradeColors = ['', 'text-gray-600', 'text-blue-600 font-medium', 'text-green-700 font-bold'];

  return (
    <div className="space-y-3">
      <Input
        placeholder="Search Kent's Repertory (e.g. anxiety, headache, acidity...)"
        leftIcon={<Search className="h-4 w-4" />}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />

      {selected.size > 0 && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={repertorize.isPending}
          onClick={() => repertorize.mutate(Array.from(selected))}
          className="w-full border-primary text-primary"
        >
          <Wand2 className="h-4 w-4" />
          Repertorize {selected.size} rubric{selected.size > 1 ? 's' : ''} →
        </Button>
      )}

      {repertorize.data && (
        <div className="border rounded-lg overflow-hidden">
          <div className="bg-primary/5 px-3 py-2 border-b">
            <p className="text-xs font-semibold text-primary">Repertorization Results — Top Remedies</p>
          </div>
          <div className="divide-y max-h-48 overflow-y-auto">
            {repertorize.data.map(r => (
              <div key={r.medicine.id} className="flex items-center justify-between px-3 py-2 hover:bg-muted/50 text-sm">
                <div>
                  <span className="font-semibold">{r.medicine.name}</span>
                  {r.medicine.abbreviation && <span className="text-muted-foreground ml-1">({r.medicine.abbreviation})</span>}
                  <p className="text-xs text-muted-foreground">{r.medicine.keynotes.slice(0, 2).join(' · ')}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-primary">{r.totalScore}</p>
                  <p className="text-xs text-muted-foreground">{r.rubricCount} rubrics</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {debouncedQ.length >= 2 && (
        <div className="border rounded-lg overflow-hidden max-h-64 overflow-y-auto">
          {isLoading ? (
            <div className="text-center py-4 text-sm text-muted-foreground">Searching...</div>
          ) : rubrics?.length === 0 ? (
            <div className="text-center py-4 text-sm text-muted-foreground">No rubrics found for "{debouncedQ}"</div>
          ) : rubrics?.map(r => (
            <div key={r.id}
              className={cn('flex items-start gap-2 px-3 py-2.5 cursor-pointer hover:bg-muted/50 border-b last:border-0 text-sm', selected.has(r.id) && 'bg-primary/5')}
              onClick={() => toggleSelect(r.id, r.rubric)}>
              <div className={cn('h-4 w-4 rounded border-2 flex-shrink-0 mt-0.5 flex items-center justify-center', selected.has(r.id) ? 'bg-primary border-primary' : 'border-border')}>
                {selected.has(r.id) && <Check className="h-2.5 w-2.5 text-white" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-xs text-muted-foreground">{r.chapter.displayName}</p>
                <p className="text-sm">{r.rubric}</p>
                <div className="flex flex-wrap gap-1 mt-1">
                  {r.medicines.slice(0, 5).map(m => (
                    <span key={m.medicine.name} className={cn('text-xs', gradeColors[m.grade] ?? '')}>
                      {m.medicine.abbreviation ?? m.medicine.name}
                    </span>
                  ))}
                  {r.remedyCount > 5 && <span className="text-xs text-muted-foreground">+{r.remedyCount - 5}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Medicine Row ──────────────────────────────────────────────
function MedicineRow({ index, register, errors, remove, setValue }: {
  index: number;
  register: ReturnType<typeof useForm<FormData>>['register'];
  errors: ReturnType<typeof useForm<FormData>>['formState']['errors'];
  remove: () => void;
  setValue: ReturnType<typeof useForm<FormData>>['setValue'];
}) {
  const [medQuery, setMedQuery] = useState('');
  const [debouncedMedQ] = useDebounce(medQuery, 300);
  const { data: medResults } = useMedicineSearch(debouncedMedQ);
  const [showSuggestions, setShowSuggestions] = useState(false);

  return (
    <div className="border rounded-lg p-3 bg-muted/20 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground">Medicine #{index + 1}</span>
        <button type="button" onClick={remove} className="p-1 text-destructive hover:bg-destructive/10 rounded">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {/* Medicine name with autocomplete */}
        <div className="col-span-2 relative">
          <Input
            placeholder="Medicine name (type to search catalog)"
            error={errors.medicines?.[index]?.medicineName?.message}
            {...register(`medicines.${index}.medicineName`)}
            onChange={e => { register(`medicines.${index}.medicineName`).onChange(e); setMedQuery(e.target.value); setShowSuggestions(true); }}
          />
          {showSuggestions && medResults && medResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 z-20 bg-background border rounded-lg shadow-lg max-h-40 overflow-y-auto mt-1">
              {medResults.map(m => (
                <div key={m.id} className="px-3 py-2 hover:bg-muted cursor-pointer text-sm"
                  onMouseDown={() => {
                    setValue(`medicines.${index}.medicineName`, m.name);
                    setValue(`medicines.${index}.medicineCatalogId`, m.id);
                    if (m.availablePotencies[0]) setValue(`medicines.${index}.potency`, m.availablePotencies[0]);
                    setMedQuery(''); setShowSuggestions(false);
                  }}>
                  <span className="font-medium">{m.name}</span>
                  {m.abbreviation && <span className="text-muted-foreground ml-1">({m.abbreviation})</span>}
                </div>
              ))}
            </div>
          )}
        </div>

        <Select
          options={POTENCIES.map(p => ({ value: p, label: p }))}
          placeholder="Potency"
          {...register(`medicines.${index}.potency`)}
        />
        <Select
          options={FORMS.map(f => ({ value: f, label: f }))}
          placeholder="Form"
          {...register(`medicines.${index}.form`)}
        />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Input placeholder="Dose (e.g. 5 pills)" error={errors.medicines?.[index]?.dose?.message} {...register(`medicines.${index}.dose`)} />
        <Select options={FREQUENCIES} {...register(`medicines.${index}.frequency`)} />
        <div className="flex items-center gap-1">
          <Input type="number" placeholder="Days" min={1} max={365} {...register(`medicines.${index}.duration`)} />
          <span className="text-xs text-muted-foreground whitespace-nowrap">days</span>
        </div>
        <Input placeholder="Special instructions" {...register(`medicines.${index}.instructions`)} />
      </div>
    </div>
  );
}

// ── Main Prescription Writer ──────────────────────────────────
export function PrescriptionWriter({ prescription, patientIdProp }: { prescription?: Prescription; patientIdProp?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const patientId = patientIdProp ?? searchParams.get('patientId') ?? prescription?.patientId ?? '';
  const isEdit = !!prescription;

  const [showRepertory, setShowRepertory] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [selectedRubrics, setSelectedRubrics] = useState<string[]>([]);

  const { data: patient } = usePatient(patientId);
  const { data: templates } = useTemplates();
  const create = useCreatePrescription();
  const update = useUpdatePrescription(prescription?.id ?? '');
  const print = usePrintPrescription(prescription?.id ?? '');

  const { register, handleSubmit, watch, setValue, control, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      patientId,
      chiefComplaints: prescription?.chiefComplaints ?? [],
      symptoms: prescription?.symptoms ?? [],
      diagnosis: prescription?.diagnosis ?? '',
      examinationNotes: prescription?.examinationNotes ?? '',
      differentialDx: prescription?.differentialDx ?? [],
      medicines: (prescription?.medicines ?? []).map(m => ({
        medicineCatalogId: m.medicineCatalogId, medicineName: m.medicineName,
        potency: m.potency ?? '', form: m.form ?? '', dose: m.dose,
        frequency: m.frequency, route: m.route, duration: m.duration,
        instructions: m.instructions ?? '', isOptional: m.isOptional, sortOrder: m.sortOrder,
      })),
      advice: prescription?.advice ?? '',
      dietInstructions: prescription?.dietInstructions ?? '',
      lifestyleAdvice: prescription?.lifestyleAdvice ?? '',
      followUpDate: prescription?.followUpDate?.slice(0, 10) ?? '',
      followUpNotes: prescription?.followUpNotes ?? '',
      repertoryNotes: prescription?.repertoryNotes ?? '',
      miasm: prescription?.miasm ?? '',
      constitution: prescription?.constitution ?? '',
      status: 'DRAFT',
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'medicines' });
  const chiefComplaints = watch('chiefComplaints');
  const symptoms = watch('symptoms');

  const addMedicine = useCallback(() => {
    append({ medicineName: '', potency: '30C', form: 'Globules', dose: '5 pills', frequency: 'TWICE_DAILY', route: 'ORAL', duration: 7, instructions: '', isOptional: false, sortOrder: fields.length });
  }, [append, fields.length]);

  const applyTemplate = (tmpl: { medicines: Medicine[] }) => {
    tmpl.medicines.forEach((m, i) => append({ ...m, sortOrder: fields.length + i }));
    setShowTemplates(false);
  };

  const onSave = async (data: FormData, finalize = false) => {
    const payload = { ...data, status: finalize ? 'FINALIZED' : 'DRAFT' as const };
    if (isEdit) await update.mutateAsync(payload);
    else {
      console.log("Finalize : ", payload)
      const created = await create.mutateAsync(payload);
      router.push(`/dashboard/prescriptions/${created.id}`);
    }
  };

  const handlePrint = async () => {
    if (!prescription?.id) { alert('Save the prescription first.'); return; }
    const html = await print.mutateAsync();
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    document.body.appendChild(iframe);
    iframe.contentWindow?.document.open();
    iframe.contentWindow?.document.write(html);
    iframe.contentWindow?.document.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => document.body.removeChild(iframe), 1000);
    }, 500);
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => router.back()}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <h1 className="text-xl font-bold">{isEdit ? `Edit Prescription` : 'New Prescription'}</h1>
            {patient && <p className="text-sm text-muted-foreground">Patient: {patient.firstName} {patient.lastName} · {patient.uhid}</p>}
          </div>
        </div>
        <div className="flex gap-2">
          {prescription?.id && (
            <Button type="button" variant="outline" size="sm" onClick={handlePrint} loading={print.isPending}>
              <Printer className="h-4 w-4" /> Print
            </Button>
          )}
          <Button type="button" variant="outline" onClick={handleSubmit(d => onSave(d, false), (errs) => { console.error('Validation errors:', errs); })} loading={create.isPending || update.isPending}>
            <Save className="h-4 w-4" /> Save Draft
          </Button>
          <Button type="button" onClick={handleSubmit(d => onSave(d, true), (errs) => { console.error('Validation errors:', errs); })} loading={create.isPending || update.isPending}>
            <Check className="h-4 w-4" /> Finalize
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main form — 2/3 */}
        <div className="lg:col-span-2 space-y-4">
          {/* Patient info banner */}
          {patient && (
            <div className="flex items-center gap-3 p-3 bg-primary/5 border border-primary/20 rounded-lg text-sm">
              <div className="grid grid-cols-4 gap-3 flex-1">
                {[
                  { label: 'Patient', value: `${patient.firstName} ${patient.lastName}` },
                  { label: 'Age/Sex', value: `${patient.age ?? '?'}Y / ${patient.gender[0]}` },
                  { label: 'UHID', value: patient.uhid },
                  { label: 'Blood Group', value: patient.bloodGroup?.replace('_POSITIVE', '+').replace('_NEGATIVE', '-') ?? '??' },
                ].map(f => (
                  <div key={f.label}>
                    <p className="text-xs text-muted-foreground">{f.label}</p>
                    <p className="font-medium">{f.value}</p>
                  </div>
                ))}
              </div>
              {(patient.allergies as unknown[])?.length > 0 && (
                <div className="flex items-center gap-1 text-orange-600">
                  <AlertCircle className="h-4 w-4" />
                  <span className="text-xs font-medium">{(patient.allergies as unknown[]).length} allerg{(patient.allergies as unknown[]).length > 1 ? 'ies' : 'y'}</span>
                </div>
              )}
            </div>
          )}

          {/* Chief complaints & symptoms */}
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-sm">Chief Complaints & Symptoms</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Chief Complaints</p>
                <TagInput tags={chiefComplaints} onChange={t => setValue('chiefComplaints', t)} placeholder="Type complaint and press Enter (e.g. Headache, Acidity)" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Symptoms</p>
                <TagInput tags={symptoms} onChange={t => setValue('symptoms', t)} placeholder="Add symptoms (e.g. Burning, Anxiety, Thirstless)" />
              </div>
              <Textarea label="Examination notes" placeholder="Physical examination findings..." rows={2} {...register('examinationNotes')} />
              <Input label="Investigations" placeholder="Lab tests ordered or results..." {...register('investigations')} />
            </CardContent>
          </Card>

          {/* Diagnosis */}
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-sm">Diagnosis</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Input label="Primary diagnosis" placeholder="e.g. Chronic headache with acidity, Irritable Bowel Syndrome" {...register('diagnosis')} />
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Differential Diagnosis</p>
                <TagInput tags={watch('differentialDx')} onChange={t => setValue('differentialDx', t)} placeholder="Add differential..." />
              </div>
            </CardContent>
          </Card>

          {/* Medicines */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">℞ Medicines ({fields.length})</CardTitle>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowTemplates(!showTemplates)}>
                    <Copy className="h-3.5 w-3.5" /> Templates
                  </Button>
                  <Button type="button" size="sm" onClick={addMedicine}>
                    <Plus className="h-3.5 w-3.5" /> Add Medicine
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {showTemplates && templates && templates.length > 0 && (
                <div className="border rounded-lg divide-y">
                  {templates.map(t => (
                    <div key={t.id} className="flex items-center justify-between px-3 py-2 hover:bg-muted/50">
                      <div>
                        <p className="text-sm font-medium">{t.name}</p>
                        <p className="text-xs text-muted-foreground">{t.medicines.length} medicines</p>
                      </div>
                      <Button type="button" size="sm" variant="outline" onClick={() => applyTemplate(t)}>Apply</Button>
                    </div>
                  ))}
                </div>
              )}

              {fields.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground border-2 border-dashed rounded-lg">
                  <p className="text-sm">No medicines added yet</p>
                  <Button type="button" size="sm" variant="outline" className="mt-3" onClick={addMedicine}>
                    <Plus className="h-4 w-4" /> Add first medicine
                  </Button>
                </div>
              ) : (
                fields.map((f, i) => (
                  <MedicineRow key={f.id} index={i} register={register} errors={errors} remove={() => remove(i)} setValue={setValue} />
                ))
              )}
            </CardContent>
          </Card>

          {/* Advice & follow-up */}
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-sm">Advice & Follow-up</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Textarea label="Advice & general instructions" placeholder="Lifestyle advice, precautions..." rows={2} {...register('advice')} />
              <Textarea label="Diet instructions" placeholder="Food to avoid, dietary guidelines..." rows={2} {...register('dietInstructions')} />
              <div className="grid grid-cols-2 gap-3">
                <Input label="Follow-up date" type="date" {...register('followUpDate')} />
                <Input label="Follow-up notes" placeholder="Review after 7 days..." {...register('followUpNotes')} />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar — 1/3 */}
        <div className="space-y-4">
          {/* Homeopathy specific */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Book className="h-4 w-4 text-primary" /> Homeopathy Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input label="Miasm" placeholder="Psora / Sycosis / Syphilis" {...register('miasm')} />
              <Input label="Constitution" placeholder="Calcarea / Sulphur / Nux..." {...register('constitution')} />
              <Textarea label="Repertory notes" placeholder="Rubrics selected, keynotes observed..." rows={3} {...register('repertoryNotes')} />
            </CardContent>
          </Card>

          {/* Digital Repertory */}
          <Card>
            <CardHeader className="pb-3">
              <button className="flex items-center justify-between w-full" type="button" onClick={() => setShowRepertory(!showRepertory)}>
                <CardTitle className="text-sm flex items-center gap-2">
                  <Book className="h-4 w-4 text-primary" /> Kent's Repertory
                </CardTitle>
                {showRepertory ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
            </CardHeader>
            {showRepertory && (
              <CardContent>
                <RepertoryPanel onSelect={(id, rubric) => {
                  setSelectedRubrics(prev => [...prev, id]);
                  const current = watch('repertoryNotes') ?? '';
                  setValue('repertoryNotes', current + (current ? '\n' : '') + '• ' + rubric);
                }} />
              </CardContent>
            )}
          </Card>

          {/* Status info */}
          {prescription && (
            <Card>
              <CardContent className="p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Rx No:</span>
                  <span className="font-mono font-medium">{prescription.prescriptionNo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status:</span>
                  <Badge variant={prescription.status === 'FINALIZED' ? 'success' : 'warning'}>{prescription.status}</Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Printed:</span>
                  <span>{prescription.isPrinted ? 'Yes' : 'No'}</span>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
