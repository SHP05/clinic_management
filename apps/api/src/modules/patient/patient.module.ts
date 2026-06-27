// ============================================================
// PATIENT MODULE — Validators, Repository, Service, Controller, Routes
// ============================================================
import { z } from 'zod';
import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '@vaidyadesk/database';
import { authenticate, loadContext, doctorOrAbove, anyClinicStaff, requireTenant } from '../../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../../middleware/validate.js';
import { response, buildPaginationMeta } from '../../shared/utils/response.js';
import { parsePaginationParams, generateUHID } from '../../shared/utils/helpers.js';
import { cache, cacheKeys } from '../../config/cache.js';
import { NotFoundError, ForbiddenError, ValidationError } from '../../shared/types/errors.js';

// ── Validators ────────────────────────────────────────────────
const createPatientSchema = z.object({
  firstName: z.string().min(1).max(50).trim(),
  lastName: z.string().min(1).max(50).trim(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Invalid phone number').optional(),
  altPhone: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  dateOfBirth: z.coerce.date().optional(),
  age: z.number().int().min(0).max(150).optional(),
  bloodGroup: z.enum(['A_POSITIVE','A_NEGATIVE','B_POSITIVE','B_NEGATIVE',
    'AB_POSITIVE','AB_NEGATIVE','O_POSITIVE','O_NEGATIVE','UNKNOWN']).optional(),
  address: z.string().max(300).optional(),
  city: z.string().max(100).optional(),
  pincode: z.string().regex(/^\d{6}$/).optional().or(z.literal('')),
  occupation: z.string().max(100).optional(),
  maritalStatus: z.string().optional(),
  referredBy: z.string().max(100).optional(),
  emergencyContact: z.string().max(100).optional(),
  emergencyPhone: z.string().optional(),
  notes: z.string().max(1000).optional(),
  tags: z.array(z.string()).default([]),
  allergies: z.array(z.object({
    allergen: z.string().min(1),
    reaction: z.string().optional(),
    severity: z.string().optional(),
  })).optional(),
  conditions: z.array(z.object({
    condition: z.string().min(1),
    isChronic: z.boolean().default(false),
    diagnosedDate: z.coerce.date().optional(),
    notes: z.string().optional(),
  })).optional(),
});

const updatePatientSchema = createPatientSchema.partial();

const patientListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  gender: z.enum(['MALE','FEMALE','OTHER']).optional(),
  bloodGroup: z.string().optional(),
  tags: z.string().optional(),
  city: z.string().optional(),
  sortBy: z.enum(['createdAt','firstName','lastName','updatedAt']).default('createdAt'),
  sortOrder: z.enum(['asc','desc']).default('desc'),
});

const idParamSchema = z.object({ id: z.string().cuid() });

// ── Repository ────────────────────────────────────────────────
class PatientRepository {
  async getNextUhidSequence(tenantId: string): Promise<number> {
    const count = await prisma.patient.count({ where: { tenantId } });
    return count + 1;
  }

  async create(
    tenantId: string,
    data: z.infer<typeof createPatientSchema>,
    uhid: string,
    createdById: string
  ) {
    const { allergies, conditions, ...patientData } = data;
    return prisma.patient.create({
      data: {
        ...patientData,
        tenantId,
        uhid,
        createdById,
        email: patientData.email || null,
        ...(allergies?.length && {
          allergies: { create: allergies },
        }),
        ...(conditions?.length && {
          conditions: { create: conditions },
        }),
      },
      include: {
        allergies: true,
        conditions: true,
      },
    });
  }

  async findById(id: string, tenantId: string) {
    return prisma.patient.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        allergies: true,
        conditions: true,
        familyHistory: true,
        vitalSigns: { orderBy: { recordedAt: 'desc' }, take: 5 },
        appointments: {
          where: { deletedAt: null },
          orderBy: { appointmentDate: 'desc' },
          take: 10,
          select: {
            id: true,
            appointmentDate: true,
            status: true,
            type: true,
            chiefComplaint: true,
          },
        },
        prescriptions: {
          where: { deletedAt: null },
          orderBy: { date: 'desc' },
          take: 5,
          select: {
            id: true,
            prescriptionNo: true,
            date: true,
            status: true,
            diagnosis: true,
            followUpDate: true,
          },
        },
        reports: { orderBy: { reportDate: 'desc' }, take: 10 },
        _count: { select: { appointments: true, prescriptions: true } },
      },
    });
  }

  async findAll(tenantId: string, query: z.infer<typeof patientListQuerySchema>) {
    const { page, limit, search, gender, bloodGroup, tags, city, sortBy, sortOrder } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.PatientWhereInput = {
      tenantId,
      deletedAt: null,
      isActive: true,
      ...(gender && { gender }),
      ...(bloodGroup && { bloodGroup: bloodGroup as never }),
      ...(city && { city: { contains: city, mode: 'insensitive' } }),
      ...(tags && { tags: { hasSome: tags.split(',') } }),
      ...(search && {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search } },
          { uhid: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await prisma.$transaction([
      prisma.patient.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        select: {
          id: true, uhid: true, firstName: true, lastName: true,
          gender: true, phone: true, email: true, dateOfBirth: true,
          age: true, bloodGroup: true, city: true, tags: true,
          isActive: true, createdAt: true, updatedAt: true,
          _count: { select: { appointments: true, prescriptions: true } },
        },
      }),
      prisma.patient.count({ where }),
    ]);

    return { items, total };
  }

  async update(id: string, tenantId: string, data: Prisma.PatientUpdateInput) {
    return prisma.patient.update({
      where: { id },
      data: { ...data, updatedAt: new Date() },
      include: { allergies: true, conditions: true },
    });
  }

  async softDelete(id: string, tenantId: string): Promise<void> {
    await prisma.patient.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
  }

  async getTimeline(patientId: string, tenantId: string) {
    const [appointments, prescriptions, reports, vitals] = await prisma.$transaction([
      prisma.appointment.findMany({
        where: { patientId, tenantId, deletedAt: null },
        orderBy: { appointmentDate: 'desc' },
        take: 50,
      }),
      prisma.prescription.findMany({
        where: { patientId, tenantId, deletedAt: null },
        orderBy: { date: 'desc' },
        take: 50,
        include: { medicines: true },
      }),
      prisma.patientReport.findMany({
        where: { patientId, tenantId },
        orderBy: { reportDate: 'desc' },
        take: 20,
      }),
      prisma.vitalSign.findMany({
        where: { patientId, tenantId },
        orderBy: { recordedAt: 'desc' },
        take: 20,
      }),
    ]);

    return { appointments, prescriptions, reports, vitals };
  }

  async addVital(patientId: string, tenantId: string, data: Prisma.VitalSignCreateManyInput) {
    return prisma.vitalSign.create({ data: { ...data, patientId, tenantId } });
  }

  async addReport(data: Prisma.PatientReportCreateInput) {
    return prisma.patientReport.create({ data });
  }

  async uhidExists(tenantId: string, uhid: string): Promise<boolean> {
    const count = await prisma.patient.count({ where: { tenantId, uhid } });
    return count > 0;
  }
}

const patientRepository = new PatientRepository();

// ── Service ───────────────────────────────────────────────────
class PatientService {
  async createPatient(tenantId: string, data: z.infer<typeof createPatientSchema>, userId: string) {
    const seq = await patientRepository.getNextUhidSequence(tenantId);
    const prefix = tenantId.slice(0, 3).toUpperCase();
    const uhid = generateUHID(prefix, seq);

    const patient = await patientRepository.create(tenantId, data, uhid, userId);
    await cache.del(`patients:${tenantId}:*`);
    return patient;
  }

  async getPatient(id: string, tenantId: string) {
    const patient = await patientRepository.findById(id, tenantId);
    if (!patient) throw new NotFoundError('Patient');
    return patient;
  }

  async listPatients(tenantId: string, query: z.infer<typeof patientListQuerySchema>) {
    const { items, total } = await patientRepository.findAll(tenantId, query);
    return {
      items,
      meta: buildPaginationMeta(total, query.page, query.limit),
    };
  }

  async updatePatient(
    id: string, tenantId: string,
    data: z.infer<typeof updatePatientSchema>,
    userId: string
  ) {
    const existing = await patientRepository.findById(id, tenantId);
    if (!existing) throw new NotFoundError('Patient');

    const { allergies, conditions, ...patientFields } = data;

    const updated = await patientRepository.update(id, tenantId, {
      ...patientFields,
      email: patientFields.email || null,
      updatedById: userId,
    });

    await cache.del(cacheKeys.patientSearch(tenantId, ''));
    return updated;
  }

  async deletePatient(id: string, tenantId: string): Promise<void> {
    const existing = await patientRepository.findById(id, tenantId);
    if (!existing) throw new NotFoundError('Patient');
    if (existing._count.appointments > 0 || existing._count.prescriptions > 0) {
      throw new ValidationError(
        'Cannot delete a patient with existing appointments or prescriptions. Deactivate instead.'
      );
    }
    await patientRepository.softDelete(id, tenantId);
  }

  async getTimeline(patientId: string, tenantId: string) {
    const patient = await patientRepository.findById(patientId, tenantId);
    if (!patient) throw new NotFoundError('Patient');
    return patientRepository.getTimeline(patientId, tenantId);
  }

  async addVitalSigns(patientId: string, tenantId: string, data: Record<string, unknown>) {
    const patient = await patientRepository.findById(patientId, tenantId);
    if (!patient) throw new NotFoundError('Patient');
    return patientRepository.addVital(patientId, tenantId, data as never);
  }
}

const patientService = new PatientService();

// ── Controller ────────────────────────────────────────────────
class PatientController {
  async create(req: Request, res: Response) {
    const patient = await patientService.createPatient(
      req.tenantId!, req.body, req.userId!
    );
    response.created(res, patient, 'Patient registered successfully');
  }

  async list(req: Request, res: Response) {
    const query = req.query as z.infer<typeof patientListQuerySchema>;
    const data = await patientService.listPatients(req.tenantId!, query);
    response.paginated(res, data.items, data.meta);
  }

  async getById(req: Request, res: Response) {
    const patient = await patientService.getPatient(req.params['id']!, req.tenantId!);
    response.success(res, patient);
  }

  async update(req: Request, res: Response) {
    const patient = await patientService.updatePatient(
      req.params['id']!, req.tenantId!, req.body, req.userId!
    );
    response.success(res, patient, 'Patient updated successfully');
  }

  async remove(req: Request, res: Response) {
    await patientService.deletePatient(req.params['id']!, req.tenantId!);
    response.noContent(res, 'Patient deleted');
  }

  async getTimeline(req: Request, res: Response) {
    const data = await patientService.getTimeline(req.params['id']!, req.tenantId!);
    response.success(res, data);
  }

  async addVitals(req: Request, res: Response) {
    const data = await patientService.addVitalSigns(
      req.params['id']!, req.tenantId!, req.body
    );
    response.created(res, data, 'Vital signs recorded');
  }
}

const patientController = new PatientController();

// ── Routes ────────────────────────────────────────────────────
const patientRouter = Router();
patientRouter.use(authenticate, loadContext, requireTenant);

patientRouter.post('/',
  anyClinicStaff,
  validateBody(createPatientSchema),
  patientController.create.bind(patientController));

patientRouter.get('/',
  anyClinicStaff,
  validateQuery(patientListQuerySchema),
  patientController.list.bind(patientController));

patientRouter.get('/:id',
  validateParams(idParamSchema),
  anyClinicStaff,
  patientController.getById.bind(patientController));

patientRouter.put('/:id',
  validateParams(idParamSchema),
  anyClinicStaff,
  validateBody(updatePatientSchema),
  patientController.update.bind(patientController));

patientRouter.delete('/:id',
  validateParams(idParamSchema),
  doctorOrAbove,
  patientController.remove.bind(patientController));

patientRouter.get('/:id/timeline',
  validateParams(idParamSchema),
  anyClinicStaff,
  patientController.getTimeline.bind(patientController));

patientRouter.post('/:id/vitals',
  validateParams(idParamSchema),
  anyClinicStaff,
  patientController.addVitals.bind(patientController));

export { patientRouter };
