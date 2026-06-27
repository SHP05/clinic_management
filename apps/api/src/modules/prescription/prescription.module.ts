import { z } from 'zod';
import { Router, Request, Response } from 'express';
import { Prisma, PrescriptionStatus } from '@prisma/client';
import { prisma } from '@vaidyadesk/database';
import { authenticate, loadContext, doctorOrAbove, anyClinicStaff, requireTenant } from '../../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../../middleware/validate.js';
import { response, buildPaginationMeta } from '../../shared/utils/response.js';
import { generatePrescriptionNo } from '../../shared/utils/helpers.js';
import { NotFoundError, ValidationError, ForbiddenError } from '../../shared/types/errors.js';

// ── Validators ────────────────────────────────────────────────
const medicineItemSchema = z.object({
  medicineCatalogId: z.string().optional(),
  medicineName: z.string().min(1).max(200),
  genericName: z.string().optional(),
  potency: z.string().max(20).optional(),
  form: z.string().optional(),
  dose: z.string().min(1).max(100),
  frequency: z.enum([
    'ONCE_DAILY','TWICE_DAILY','THRICE_DAILY','FOUR_TIMES_DAILY',
    'EVERY_4_HOURS','EVERY_6_HOURS','EVERY_8_HOURS','EVERY_12_HOURS',
    'ONCE_WEEKLY','TWICE_WEEKLY','AS_NEEDED','BEFORE_MEALS','AFTER_MEALS',
    'AT_BEDTIME','MORNING_ONLY','EVENING_ONLY','CUSTOM',
  ]).default('TWICE_DAILY'),
  frequencyCustom: z.string().optional(),
  route: z.enum(['ORAL','SUBLINGUAL','TOPICAL','INHALATION','NASAL','EAR_DROPS','EYE_DROPS','INJECTION']).default('ORAL'),
  duration: z.number().int().min(1).max(365),
  quantity: z.number().optional(),
  unit: z.string().optional(),
  instructions: z.string().max(300).optional(),
  isOptional: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
});

const createPrescriptionSchema = z.object({
  patientId: z.string().cuid(),
  appointmentId: z.string().cuid().optional(),
  date: z.coerce.date().optional(),
  chiefComplaints: z.array(z.string()).default([]),
  symptoms: z.array(z.string()).default([]),
  symptomDetails: z.record(z.unknown()).default({}),
  examinationNotes: z.string().max(2000).optional(),
  investigations: z.string().max(1000).optional(),
  diagnosis: z.string().max(500).optional(),
  differentialDx: z.array(z.string()).default([]),
  icdCode: z.string().optional(),
  medicines: z.array(medicineItemSchema).default([]),
  advice: z.string().max(1000).optional(),
  dietInstructions: z.string().max(500).optional(),
  lifestyleAdvice: z.string().max(500).optional(),
  followUpDate: z.coerce.date().optional(),
  followUpNotes: z.string().max(300).optional(),
  repertoryNotes: z.string().max(2000).optional(),
  miasm: z.string().optional(),
  constitution: z.string().optional(),
  status: z.enum(['DRAFT','FINALIZED']).default('DRAFT'),
});

const updatePrescriptionSchema = createPrescriptionSchema.partial();

const listQuerySchema = z.object({
  page: z.coerce.number().default(1),
  limit: z.coerce.number().default(20),
  patientId: z.string().optional(),
  status: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  search: z.string().optional(),
});

const repertorySearchSchema = z.object({
  query: z.string().min(2).max(200),
  chapterId: z.string().optional(),
  page: z.coerce.number().default(1),
  limit: z.coerce.number().default(30),
});

const repertorizationSchema = z.object({
  rubricIds: z.array(z.string()).min(1).max(20),
});

const templateSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  isGlobal: z.boolean().default(false),
  prescriptionId: z.string().cuid().optional(),
});

const idParamSchema = z.object({ id: z.string().cuid() });

// ── Repository ────────────────────────────────────────────────
class PrescriptionRepository {
  async getNextSequence(tenantId: string): Promise<number> {
    const year = new Date().getFullYear();
    const count = await prisma.prescription.count({
      where: {
        tenantId,
        date: {
          gte: new Date(`${year}-01-01`),
          lt: new Date(`${year + 1}-01-01`),
        },
      },
    });
    return count + 1;
  }

  async create(
    tenantId: string,
    doctorId: string,
    data: z.infer<typeof createPrescriptionSchema>,
    prescriptionNo: string
  ) {
    const { medicines, ...prescriptionData } = data;

    return prisma.prescription.create({
      data: {
        tenantId,
        doctorId,
        patientId: prescriptionData.patientId,
        appointmentId: prescriptionData.appointmentId,
        prescriptionNo,
        status: prescriptionData.status,
        date: prescriptionData.date ?? new Date(),
        chiefComplaints: prescriptionData.chiefComplaints,
        symptoms: prescriptionData.symptoms,
        symptomDetails: prescriptionData.symptomDetails,
        examinationNotes: prescriptionData.examinationNotes,
        investigations: prescriptionData.investigations,
        diagnosis: prescriptionData.diagnosis,
        differentialDx: prescriptionData.differentialDx,
        icdCode: prescriptionData.icdCode,
        advice: prescriptionData.advice,
        dietInstructions: prescriptionData.dietInstructions,
        lifestyleAdvice: prescriptionData.lifestyleAdvice,
        followUpDate: prescriptionData.followUpDate,
        followUpNotes: prescriptionData.followUpNotes,
        repertoryNotes: prescriptionData.repertoryNotes,
        miasm: prescriptionData.miasm,
        constitution: prescriptionData.constitution,
        ...(prescriptionData.status === 'FINALIZED' && { finalizedAt: new Date() }),
        medicines: {
          create: medicines.map((m, idx) => ({
            ...m,
            sortOrder: m.sortOrder ?? idx,
          })),
        },
      },
      include: {
        medicines: { orderBy: { sortOrder: 'asc' } },
        patient: {
          select: {
            id: true, uhid: true, firstName: true, lastName: true,
            dateOfBirth: true, age: true, gender: true, phone: true,
          },
        },
        doctor: {
          select: {
            id: true, firstName: true, lastName: true,
            qualification: true, registrationNo: true, specialization: true,
          },
        },
      },
    });
  }

  async findById(id: string, tenantId: string) {
    return prisma.prescription.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        medicines: {
          orderBy: { sortOrder: 'asc' },
          include: { medicineCatalog: { select: { id: true, name: true, keynotes: true } } },
        },
        patient: {
          select: {
            id: true, uhid: true, firstName: true, lastName: true,
            dateOfBirth: true, age: true, gender: true, phone: true, bloodGroup: true,
            allergies: true,
          },
        },
        doctor: {
          select: {
            id: true, firstName: true, lastName: true, qualification: true,
            registrationNo: true, specialization: true,
          },
        },
        appointment: {
          select: { id: true, appointmentDate: true, tokenNumber: true },
        },
        tenant: {
          select: {
            id: true, name: true, phone: true, address: true, city: true,
            logoUrl: true, digitalSignature: true, stampUrl: true,
            registrationNo: true,
          },
        },
      },
    });
  }

  async findAll(tenantId: string, query: z.infer<typeof listQuerySchema>) {
    const { page, limit, patientId, status, dateFrom, dateTo, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.PrescriptionWhereInput = {
      tenantId,
      deletedAt: null,
      ...(patientId && { patientId }),
      ...(status && { status: status as PrescriptionStatus }),
      ...((dateFrom || dateTo) && {
        date: {
          ...(dateFrom && { gte: new Date(dateFrom) }),
          ...(dateTo && { lte: new Date(dateTo) }),
        },
      }),
      ...(search && {
        OR: [
          { prescriptionNo: { contains: search, mode: 'insensitive' } },
          { diagnosis: { contains: search, mode: 'insensitive' } },
          { patient: { firstName: { contains: search, mode: 'insensitive' } } },
          { patient: { lastName: { contains: search, mode: 'insensitive' } } },
        ],
      }),
    };

    const [items, total] = await prisma.$transaction([
      prisma.prescription.findMany({
        where, skip, take: limit,
        orderBy: { date: 'desc' },
        select: {
          id: true, prescriptionNo: true, status: true, date: true,
          diagnosis: true, followUpDate: true, chiefComplaints: true,
          isSentToPatient: true, isPrinted: true,
          patient: {
            select: { id: true, uhid: true, firstName: true, lastName: true, phone: true },
          },
          doctor: {
            select: { id: true, firstName: true, lastName: true },
          },
          _count: { select: { medicines: true } },
        },
      }),
      prisma.prescription.count({ where }),
    ]);

    return { items, total };
  }

  async update(id: string, tenantId: string, data: z.infer<typeof updatePrescriptionSchema>) {
    const { medicines, ...prescriptionData } = data;

    return prisma.$transaction(async (tx) => {
      // Update prescription
      const updated = await tx.prescription.update({
        where: { id },
        data: {
          ...prescriptionData,
          ...(prescriptionData.status === 'FINALIZED' && { finalizedAt: new Date() }),
        },
      });

      // Replace medicines if provided
      if (medicines !== undefined) {
        await tx.prescriptionMedicine.deleteMany({ where: { prescriptionId: id } });
        if (medicines.length > 0) {
          await tx.prescriptionMedicine.createMany({
            data: medicines.map((m, idx) => ({
              prescriptionId: id,
              ...m,
              sortOrder: m.sortOrder ?? idx,
            })),
          });
        }
      }

      return tx.prescription.findUnique({
        where: { id },
        include: {
          medicines: { orderBy: { sortOrder: 'asc' } },
          patient: { select: { id: true, firstName: true, lastName: true, phone: true } },
        },
      });
    });
  }

  async softDelete(id: string): Promise<void> {
    await prisma.prescription.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  async markPrinted(id: string): Promise<void> {
    await prisma.prescription.update({
      where: { id },
      data: { isPrinted: true, printedAt: new Date() },
    });
  }

  async markSent(id: string): Promise<void> {
    await prisma.prescription.update({
      where: { id },
      data: { isSentToPatient: true, sentAt: new Date() },
    });
  }

  // ── Repertory ──────────────────────────────────────────────
  async searchRubrics(query: string, chapterId?: string, skip = 0, take = 30) {
    const where: Prisma.RepertoryRubricWhereInput = {
      ...(chapterId && { chapterId }),
      OR: [
        { rubric: { contains: query, mode: 'insensitive' } },
        { shortRubric: { contains: query, mode: 'insensitive' } },
        { path: { contains: query, mode: 'insensitive' } },
      ],
    };

    const [items, total] = await prisma.$transaction([
      prisma.repertoryRubric.findMany({
        where, skip, take,
        orderBy: { remedyCount: 'desc' },
        include: {
          chapter: { select: { name: true, displayName: true } },
          medicines: {
            orderBy: { grade: 'desc' },
            take: 5,
            include: { medicine: { select: { name: true, abbreviation: true } } },
          },
        },
      }),
      prisma.repertoryRubric.count({ where }),
    ]);

    return { items, total };
  }

  async getChapters() {
    return prisma.repertoryChapter.findMany({
      orderBy: { sortOrder: 'asc' },
      include: { _count: { select: { rubrics: true } } },
    });
  }

  async getRubricsByChapter(chapterId: string, parentId?: string) {
    return prisma.repertoryRubric.findMany({
      where: { chapterId, parentId: parentId ?? null },
      orderBy: { rubric: 'asc' },
      include: {
        _count: { select: { children: true, medicines: true } },
      },
    });
  }

  async repertorize(rubricIds: string[]) {
    const rubricMedicines = await prisma.repertoryRubricMedicine.findMany({
      where: { rubricId: { in: rubricIds } },
      include: {
        medicine: { select: { id: true, name: true, abbreviation: true, keynotes: true } },
        rubric: { select: { id: true, rubric: true } },
      },
    });

    // Aggregate scores: grade × occurrence count
    const scoreMap = new Map<string, {
      medicine: { id: string; name: string; abbreviation: string | null; keynotes: string[] };
      totalScore: number;
      rubricCount: number;
      rubrics: Array<{ rubric: string; grade: number }>;
    }>();

    for (const rm of rubricMedicines) {
      const key = rm.medicineId;
      const existing = scoreMap.get(key);
      if (existing) {
        existing.totalScore += rm.grade;
        existing.rubricCount += 1;
        existing.rubrics.push({ rubric: rm.rubric.rubric, grade: rm.grade });
      } else {
        scoreMap.set(key, {
          medicine: rm.medicine as never,
          totalScore: rm.grade,
          rubricCount: 1,
          rubrics: [{ rubric: rm.rubric.rubric, grade: rm.grade }],
        });
      }
    }

    return Array.from(scoreMap.values())
      .sort((a, b) => b.totalScore - a.totalScore || b.rubricCount - a.rubricCount)
      .slice(0, 20);
  }

  // ── Medicine search ────────────────────────────────────────
  async searchMedicines(query: string, category?: string) {
    return prisma.medicineCatalog.findMany({
      where: {
        isActive: true,
        ...(category && { category: category as never }),
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { abbreviation: { contains: query, mode: 'insensitive' } },
          { commonName: { contains: query, mode: 'insensitive' } },
          { keynotes: { hasSome: [query] } },
        ],
      },
      take: 20,
      select: {
        id: true, name: true, abbreviation: true, commonName: true,
        category: true, availablePotencies: true, keynotes: true,
      },
    });
  }

  // ── Templates ──────────────────────────────────────────────
  async createTemplate(
    tenantId: string, doctorId: string,
    data: z.infer<typeof templateSchema>,
    prescriptionId?: string
  ) {
    let medicines: unknown[] = [];
    if (prescriptionId) {
      const rx = await this.findById(prescriptionId, tenantId);
      if (rx) {
        medicines = rx.medicines.map(m => ({
          medicineName: m.medicineName,
          potency: m.potency,
          form: m.form,
          dose: m.dose,
          frequency: m.frequency,
          duration: m.duration,
          instructions: m.instructions,
        }));
      }
    }

    return prisma.prescriptionTemplate.create({
      data: {
        tenantId, doctorId,
        name: data.name,
        description: data.description,
        isGlobal: data.isGlobal,
        sourceId: prescriptionId,
        medicines,
      },
    });
  }

  async getTemplates(tenantId: string, doctorId: string) {
    return prisma.prescriptionTemplate.findMany({
      where: {
        tenantId,
        OR: [{ doctorId }, { isGlobal: true }],
      },
      orderBy: [{ usageCount: 'desc' }, { name: 'asc' }],
    });
  }

  async incrementTemplateUsage(id: string): Promise<void> {
    await prisma.prescriptionTemplate.update({
      where: { id },
      data: { usageCount: { increment: 1 } },
    });
  }
}

const prescriptionRepository = new PrescriptionRepository();

// ── PDF Generator (inline HTML → string for client-side print) ─
function generatePrescriptionHtml(rx: Awaited<ReturnType<PrescriptionRepository['findById']>>) {
  if (!rx) return '';

  const formatDate = (d?: Date | null) =>
    d ? new Date(d).toLocaleDateString('en-IN') : '—';

  const freqLabel: Record<string, string> = {
    ONCE_DAILY: 'Once daily', TWICE_DAILY: 'Twice daily',
    THRICE_DAILY: 'Thrice daily', FOUR_TIMES_DAILY: '4 times daily',
    BEFORE_MEALS: 'Before meals', AFTER_MEALS: 'After meals',
    AT_BEDTIME: 'At bedtime', MORNING_ONLY: 'Morning only',
    EVENING_ONLY: 'Evening only', AS_NEEDED: 'As needed',
  };

  const patientName = `${rx.patient.firstName} ${rx.patient.lastName}`;
  const doctorName = `Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}`;
  const age = rx.patient.age ?? (rx.patient.dateOfBirth
    ? Math.floor((Date.now() - new Date(rx.patient.dateOfBirth).getTime()) / 3.156e10)
    : '—');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Prescription — ${rx.prescriptionNo}</title>
<style>
  @page { size: A5; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #1a1a1a; background: #fff; }
  .header { border-bottom: 2px solid #16a34a; padding-bottom: 10px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: flex-start; }
  .clinic-name { font-size: 16px; font-weight: 700; color: #15803d; }
  .clinic-sub { font-size: 10px; color: #555; margin-top: 2px; }
  .doctor-info { text-align: right; font-size: 10px; color: #333; }
  .doctor-name { font-size: 13px; font-weight: 700; color: #1a1a1a; }
  .patient-row { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 4px; padding: 6px 10px; margin-bottom: 8px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
  .pf { font-size: 10px; }
  .pf-label { color: #6b7280; text-transform: uppercase; font-size: 9px; letter-spacing: .03em; }
  .pf-value { font-weight: 600; }
  .section-title { font-size: 10px; font-weight: 700; color: #15803d; text-transform: uppercase; letter-spacing: .05em; margin: 8px 0 4px; border-bottom: 1px solid #e5e7eb; padding-bottom: 2px; }
  .vitals-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-bottom: 6px; }
  .vital { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 3px; padding: 4px 6px; text-align: center; }
  .vital-val { font-size: 12px; font-weight: 700; }
  .vital-lbl { font-size: 9px; color: #6b7280; }
  .rx-symbol { font-size: 22px; font-weight: 700; color: #15803d; float: left; margin-right: 6px; line-height: 1; }
  .med-table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  .med-table th { font-size: 9px; color: #6b7280; text-transform: uppercase; padding: 3px 4px; border-bottom: 1px solid #e5e7eb; text-align: left; }
  .med-table td { padding: 4px; border-bottom: 1px dotted #e5e7eb; font-size: 10px; vertical-align: top; }
  .med-name { font-weight: 600; font-size: 11px; }
  .med-potency { font-size: 9px; color: #6b7280; }
  .advice-box { background: #fefce8; border: 1px solid #fef08a; border-radius: 3px; padding: 6px 8px; font-size: 10px; line-height: 1.6; }
  .footer-row { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 8px; padding-top: 8px; border-top: 1px solid #e5e7eb; }
  .followup { font-size: 11px; font-weight: 600; color: #15803d; }
  .signature { text-align: right; font-size: 10px; color: #374151; }
  .sig-line { border-top: 1px solid #374151; width: 100px; margin: 16px 0 2px auto; }
  .rx-no { font-size: 9px; color: #9ca3af; }
  .complaints { font-size: 11px; color: #374151; line-height: 1.5; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>
<div class="header">
  <div>
    ${rx.tenant.logoUrl ? `<img src="${rx.tenant.logoUrl}" alt="Logo" style="height:36px;margin-bottom:4px">` : ''}
    <div class="clinic-name">${rx.tenant.name}</div>
    <div class="clinic-sub">${[rx.tenant.address, rx.tenant.city].filter(Boolean).join(', ')}</div>
    <div class="clinic-sub">📞 ${rx.tenant.phone}${rx.tenant.registrationNo ? ` · Reg: ${rx.tenant.registrationNo}` : ''}</div>
  </div>
  <div class="doctor-info">
    <div class="doctor-name">${doctorName}</div>
    <div>${rx.doctor.qualification ?? ''}</div>
    ${rx.doctor.registrationNo ? `<div>Reg. No: ${rx.doctor.registrationNo}</div>` : ''}
    ${rx.doctor.specialization ? `<div>${rx.doctor.specialization}</div>` : ''}
  </div>
</div>

<div class="patient-row">
  <div class="pf"><div class="pf-label">Patient</div><div class="pf-value">${patientName}</div></div>
  <div class="pf"><div class="pf-label">Age/Sex</div><div class="pf-value">${age}Y / ${rx.patient.gender.charAt(0)}</div></div>
  <div class="pf"><div class="pf-label">UHID</div><div class="pf-value">${rx.patient.uhid}</div></div>
  <div class="pf"><div class="pf-label">Date</div><div class="pf-value">${formatDate(rx.date)}</div></div>
</div>

${rx.chiefComplaints.length > 0 ? `
<div class="section-title">Chief Complaints</div>
<div class="complaints">${rx.chiefComplaints.join(' · ')}</div>` : ''}

${rx.diagnosis ? `
<div class="section-title">Diagnosis</div>
<div class="complaints" style="font-weight:600">${rx.diagnosis}</div>` : ''}

${rx.medicines.length > 0 ? `
<div class="section-title">
  <span class="rx-symbol">℞</span> Medicines
</div>
<table class="med-table">
  <thead>
    <tr>
      <th>#</th><th>Medicine</th><th>Potency/Dose</th>
      <th>Frequency</th><th>Duration</th><th>Instructions</th>
    </tr>
  </thead>
  <tbody>
    ${rx.medicines.map((m, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>
        <div class="med-name">${m.medicineName}</div>
        ${m.form ? `<div class="med-potency">${m.form}</div>` : ''}
      </td>
      <td>${m.potency ? `<strong>${m.potency}</strong><br>` : ''}${m.dose}</td>
      <td>${freqLabel[m.frequency] ?? m.frequencyCustom ?? m.frequency}</td>
      <td>${m.duration} day${m.duration > 1 ? 's' : ''}</td>
      <td>${m.instructions ?? '—'}</td>
    </tr>`).join('')}
  </tbody>
</table>` : ''}

${rx.advice || rx.dietInstructions ? `
<div class="section-title">Advice & Diet</div>
<div class="advice-box">
  ${rx.advice ? `<div>${rx.advice}</div>` : ''}
  ${rx.dietInstructions ? `<div style="margin-top:4px;font-style:italic">Diet: ${rx.dietInstructions}</div>` : ''}
</div>` : ''}

<div class="footer-row">
  <div>
    ${rx.followUpDate ? `<div class="followup">Follow-up: ${formatDate(rx.followUpDate)}</div>` : ''}
    ${rx.followUpNotes ? `<div style="font-size:10px;color:#6b7280">${rx.followUpNotes}</div>` : ''}
    <div class="rx-no" style="margin-top:6px">Rx No: ${rx.prescriptionNo}</div>
  </div>
  <div class="signature">
    ${rx.tenant.digitalSignature ? `<img src="${rx.tenant.digitalSignature}" style="height:30px;margin-bottom:2px">` : '<div class="sig-line"></div>'}
    <div>${doctorName}</div>
    <div style="font-size:9px">${rx.doctor.qualification ?? ''}</div>
    ${rx.tenant.stampUrl ? `<img src="${rx.tenant.stampUrl}" style="height:24px;margin-top:2px">` : ''}
  </div>
</div>
</body></html>`;
}

// ── Service ───────────────────────────────────────────────────
class PrescriptionService {
  async create(tenantId: string, doctorId: string, data: z.infer<typeof createPrescriptionSchema>) {
    const seq = await prescriptionRepository.getNextSequence(tenantId);
    const prescriptionNo = generatePrescriptionNo(
      tenantId.slice(0, 4).toUpperCase(),
      new Date().getFullYear(),
      seq
    );

    return prescriptionRepository.create(tenantId, doctorId, data, prescriptionNo);
  }

  async getById(id: string, tenantId: string) {
    const rx = await prescriptionRepository.findById(id, tenantId);
    if (!rx) throw new NotFoundError('Prescription');
    return rx;
  }

  async list(tenantId: string, query: z.infer<typeof listQuerySchema>) {
    const { items, total } = await prescriptionRepository.findAll(tenantId, query);
    return { items, meta: buildPaginationMeta(total, query.page, query.limit) };
  }

  async update(id: string, tenantId: string, doctorId: string, data: z.infer<typeof updatePrescriptionSchema>) {
    const existing = await prescriptionRepository.findById(id, tenantId);
    if (!existing) throw new NotFoundError('Prescription');
    if (existing.status === 'FINALIZED' && existing.doctorId !== doctorId) {
      throw new ForbiddenError('Only the prescribing doctor can edit a finalized prescription.');
    }
    return prescriptionRepository.update(id, tenantId, data);
  }

  async delete(id: string, tenantId: string, doctorId: string): Promise<void> {
    const existing = await prescriptionRepository.findById(id, tenantId);
    if (!existing) throw new NotFoundError('Prescription');
    if (existing.status === 'FINALIZED') {
      throw new ValidationError('Finalized prescriptions cannot be deleted. Cancel instead.');
    }
    if (existing.doctorId !== doctorId) {
      throw new ForbiddenError('Only the prescribing doctor can delete this prescription.');
    }
    await prescriptionRepository.softDelete(id);
  }

  async getPrintHtml(id: string, tenantId: string) {
    const rx = await prescriptionRepository.findById(id, tenantId);
    if (!rx) throw new NotFoundError('Prescription');
    await prescriptionRepository.markPrinted(id);
    return generatePrescriptionHtml(rx);
  }

  async searchRepertory(query: z.infer<typeof repertorySearchSchema>) {
    const skip = (query.page - 1) * query.limit;
    const { items, total } = await prescriptionRepository.searchRubrics(
      query.query, query.chapterId, skip, query.limit
    );
    return { items, meta: buildPaginationMeta(total, query.page, query.limit) };
  }

  async getRepertoryChapters() {
    return prescriptionRepository.getChapters();
  }

  async getRubricsByChapter(chapterId: string, parentId?: string) {
    return prescriptionRepository.getRubricsByChapter(chapterId, parentId);
  }

  async repertorize(input: z.infer<typeof repertorizationSchema>) {
    return prescriptionRepository.repertorize(input.rubricIds);
  }

  async searchMedicines(q: string, category?: string) {
    return prescriptionRepository.searchMedicines(q, category);
  }

  async createTemplate(tenantId: string, doctorId: string, data: z.infer<typeof templateSchema>) {
    return prescriptionRepository.createTemplate(tenantId, doctorId, data, data.prescriptionId);
  }

  async getTemplates(tenantId: string, doctorId: string) {
    return prescriptionRepository.getTemplates(tenantId, doctorId);
  }

  async repeatPrescription(id: string, tenantId: string, doctorId: string) {
    const original = await prescriptionRepository.findById(id, tenantId);
    if (!original) throw new NotFoundError('Prescription');

    const seq = await prescriptionRepository.getNextSequence(tenantId);
    const prescriptionNo = generatePrescriptionNo(
      tenantId.slice(0, 4).toUpperCase(),
      new Date().getFullYear(),
      seq
    );

    return prescriptionRepository.create(tenantId, doctorId, {
      patientId: original.patientId,
      chiefComplaints: original.chiefComplaints,
      symptoms: original.symptoms,
      symptomDetails: original.symptomDetails as Record<string, unknown>,
      diagnosis: original.diagnosis ?? undefined,
      differentialDx: original.differentialDx,
      advice: original.advice ?? undefined,
      dietInstructions: original.dietInstructions ?? undefined,
      repertoryNotes: original.repertoryNotes ?? undefined,
      medicines: original.medicines.map(m => ({
        medicineCatalogId: m.medicineCatalogId ?? undefined,
        medicineName: m.medicineName,
        genericName: m.genericName ?? undefined,
        potency: m.potency ?? undefined,
        form: m.form ?? undefined,
        dose: m.dose,
        frequency: m.frequency,
        route: m.route,
        duration: m.duration,
        instructions: m.instructions ?? undefined,
        sortOrder: m.sortOrder,
        isOptional: m.isOptional,
      })),
      status: 'DRAFT',
    }, prescriptionNo);
  }
}

const prescriptionService = new PrescriptionService();

// ── Controller ────────────────────────────────────────────────
class PrescriptionController {
  async create(req: Request, res: Response) {
    const rx = await prescriptionService.create(req.tenantId!, req.userId!, req.body);
    response.created(res, rx, 'Prescription created');
  }
  async list(req: Request, res: Response) {
    const data = await prescriptionService.list(req.tenantId!, req.query as never);
    response.paginated(res, data.items, data.meta);
  }
  async getById(req: Request, res: Response) {
    const rx = await prescriptionService.getById(req.params['id']!, req.tenantId!);
    response.success(res, rx);
  }
  async update(req: Request, res: Response) {
    const rx = await prescriptionService.update(req.params['id']!, req.tenantId!, req.userId!, req.body);
    response.success(res, rx, 'Prescription updated');
  }
  async remove(req: Request, res: Response) {
    await prescriptionService.delete(req.params['id']!, req.tenantId!, req.userId!);
    response.noContent(res, 'Prescription deleted');
  }
  async getPrint(req: Request, res: Response) {
    const html = await prescriptionService.getPrintHtml(req.params['id']!, req.tenantId!);
    res.setHeader('Content-Type', 'text/html');
    res.send(html);
  }
  async repeat(req: Request, res: Response) {
    const rx = await prescriptionService.repeatPrescription(req.params['id']!, req.tenantId!, req.userId!);
    response.created(res, rx, 'Prescription repeated');
  }
  async searchRepertory(req: Request, res: Response) {
    const data = await prescriptionService.searchRepertory(req.query as never);
    response.paginated(res, data.items, data.meta);
  }
  async getChapters(req: Request, res: Response) {
    const data = await prescriptionService.getRepertoryChapters();
    response.success(res, data);
  }
  async getChapterRubrics(req: Request, res: Response) {
    const { parentId } = req.query as Record<string, string>;
    const data = await prescriptionService.getRubricsByChapter(req.params['chapterId']!, parentId);
    response.success(res, data);
  }
  async repertorize(req: Request, res: Response) {
    const data = await prescriptionService.repertorize(req.body as never);
    response.success(res, data);
  }
  async searchMedicines(req: Request, res: Response) {
    const { q, category } = req.query as Record<string, string>;
    if (!q) { res.status(400).json({ success: false, message: 'q is required' }); return; }
    const data = await prescriptionService.searchMedicines(q, category);
    response.success(res, data);
  }
  async createTemplate(req: Request, res: Response) {
    const tmpl = await prescriptionService.createTemplate(req.tenantId!, req.userId!, req.body as never);
    response.created(res, tmpl);
  }
  async getTemplates(req: Request, res: Response) {
    const data = await prescriptionService.getTemplates(req.tenantId!, req.userId!);
    response.success(res, data);
  }
}

const prescriptionController = new PrescriptionController();

// ── Routes ────────────────────────────────────────────────────
const prescriptionRouter = Router();
prescriptionRouter.use(authenticate, loadContext, requireTenant);

// Repertory & medicine catalog (any clinic staff can access)
prescriptionRouter.get('/repertory/chapters', anyClinicStaff, prescriptionController.getChapters.bind(prescriptionController));
prescriptionRouter.get('/repertory/chapters/:chapterId/rubrics', anyClinicStaff, prescriptionController.getChapterRubrics.bind(prescriptionController));
prescriptionRouter.get('/repertory/search', anyClinicStaff, validateQuery(repertorySearchSchema), prescriptionController.searchRepertory.bind(prescriptionController));
prescriptionRouter.post('/repertory/repertorize', anyClinicStaff, validateBody(repertorizationSchema), prescriptionController.repertorize.bind(prescriptionController));
prescriptionRouter.get('/medicines/search', anyClinicStaff, prescriptionController.searchMedicines.bind(prescriptionController));

// Templates
prescriptionRouter.get('/templates', doctorOrAbove, prescriptionController.getTemplates.bind(prescriptionController));
prescriptionRouter.post('/templates', doctorOrAbove, validateBody(templateSchema), prescriptionController.createTemplate.bind(prescriptionController));

// Prescription CRUD (doctors only)
prescriptionRouter.post('/', doctorOrAbove, validateBody(createPrescriptionSchema), prescriptionController.create.bind(prescriptionController));
prescriptionRouter.get('/', anyClinicStaff, validateQuery(listQuerySchema), prescriptionController.list.bind(prescriptionController));
prescriptionRouter.get('/:id', validateParams(idParamSchema), anyClinicStaff, prescriptionController.getById.bind(prescriptionController));
prescriptionRouter.put('/:id', validateParams(idParamSchema), doctorOrAbove, validateBody(updatePrescriptionSchema), prescriptionController.update.bind(prescriptionController));
prescriptionRouter.delete('/:id', validateParams(idParamSchema), doctorOrAbove, prescriptionController.remove.bind(prescriptionController));
prescriptionRouter.get('/:id/print', validateParams(idParamSchema), anyClinicStaff, prescriptionController.getPrint.bind(prescriptionController));
prescriptionRouter.post('/:id/repeat', validateParams(idParamSchema), doctorOrAbove, prescriptionController.repeat.bind(prescriptionController));

export { prescriptionRouter };
