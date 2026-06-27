import { z } from 'zod';
import { Router, Request, Response } from 'express';
import { Prisma, AppointmentStatus } from '@prisma/client';
import { prisma } from '@vaidyadesk/database';
import { authenticate, loadContext, anyClinicStaff, doctorOrAbove, requireTenant } from '../../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../../middleware/validate.js';
import { response, buildPaginationMeta } from '../../shared/utils/response.js';
import { startOfDay, endOfDay } from '../../shared/utils/helpers.js';
import { NotFoundError, ValidationError } from '../../shared/types/errors.js';

// ── Validators ────────────────────────────────────────────────
const createAppointmentSchema = z.object({
  patientId: z.string().cuid(),
  doctorId: z.string().cuid(),
  appointmentDate: z.coerce.date(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Time must be HH:MM'),
  type: z.enum(['WALK_IN','SCHEDULED','FOLLOW_UP','EMERGENCY']).default('WALK_IN'),
  chiefComplaint: z.string().max(500).optional(),
  notes: z.string().max(1000).optional(),
  followUpForId: z.string().cuid().optional(),
});

const updateAppointmentSchema = z.object({
  status: z.enum(['SCHEDULED','WAITING','IN_PROGRESS','COMPLETED','CANCELLED','NO_SHOW','RESCHEDULED']).optional(),
  appointmentDate: z.coerce.date().optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  chiefComplaint: z.string().max(500).optional(),
  notes: z.string().max(1000).optional(),
  followUpDate: z.coerce.date().optional(),
  cancelReason: z.string().max(300).optional(),
  consultStartAt: z.coerce.date().optional(),
  consultEndAt: z.coerce.date().optional(),
});

const listQuerySchema = z.object({
  page: z.coerce.number().default(1),
  limit: z.coerce.number().default(20),
  date: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  status: z.string().optional(),
  doctorId: z.string().optional(),
  patientId: z.string().optional(),
  type: z.string().optional(),
  search: z.string().optional(),
  sortBy: z.enum(['appointmentDate','createdAt','tokenNumber']).default('appointmentDate'),
  sortOrder: z.enum(['asc','desc']).default('asc'),
});

const idParamSchema = z.object({ id: z.string().cuid() });

// ── Repository ────────────────────────────────────────────────
class AppointmentRepository {
  async getNextToken(tenantId: string, doctorId: string, date: Date): Promise<number> {
    const dayStart = startOfDay(date);
    const dayEnd = endOfDay(date);
    const max = await prisma.appointment.aggregate({
      where: {
        tenantId, doctorId,
        appointmentDate: { gte: dayStart, lte: dayEnd },
        deletedAt: null,
      },
      _max: { tokenNumber: true },
    });
    return (max._max.tokenNumber ?? 0) + 1;
  }

  async create(tenantId: string, data: z.infer<typeof createAppointmentSchema>, tokenNumber: number) {
    return prisma.appointment.create({
      data: {
        tenantId,
        patientId: data.patientId,
        doctorId: data.doctorId,
        appointmentDate: data.appointmentDate,
        startTime: data.startTime,
        type: data.type,
        status: data.type === 'WALK_IN' ? AppointmentStatus.WAITING : AppointmentStatus.SCHEDULED,
        chiefComplaint: data.chiefComplaint,
        notes: data.notes,
        tokenNumber,
        followUpForId: data.followUpForId,
      },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, phone: true, uhid: true } },
      },
    });
  }

  async findById(id: string, tenantId: string) {
    return prisma.appointment.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        patient: {
          select: {
            id: true, uhid: true, firstName: true, lastName: true,
            phone: true, gender: true, dateOfBirth: true, age: true,
            bloodGroup: true, allergies: true,
          },
        },
        prescription: {
          select: {
            id: true, prescriptionNo: true, status: true,
            diagnosis: true, followUpDate: true,
          },
        },
        vitalSigns: { orderBy: { recordedAt: 'desc' }, take: 1 },
      },
    });
  }

  async findAll(tenantId: string, query: z.infer<typeof listQuerySchema>) {
    const { page, limit, date, dateFrom, dateTo, status, doctorId, patientId, type } = query;
    const skip = (page - 1) * limit;

    let dateFilter: Prisma.DateTimeFilter | undefined;
    if (date) {
      const d = new Date(date);
      dateFilter = { gte: startOfDay(d), lte: endOfDay(d) };
    } else if (dateFrom || dateTo) {
      dateFilter = {
        ...(dateFrom && { gte: new Date(dateFrom) }),
        ...(dateTo && { lte: endOfDay(new Date(dateTo)) }),
      };
    }

    const where: Prisma.AppointmentWhereInput = {
      tenantId,
      deletedAt: null,
      ...(dateFilter && { appointmentDate: dateFilter }),
      ...(status && { status: status as AppointmentStatus }),
      ...(doctorId && { doctorId }),
      ...(patientId && { patientId }),
      ...(type && { type: type as never }),
    };

    const [items, total] = await prisma.$transaction([
      prisma.appointment.findMany({
        where, skip, take: limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: {
          patient: {
            select: { id: true, uhid: true, firstName: true, lastName: true, phone: true },
          },
        },
      }),
      prisma.appointment.count({ where }),
    ]);

    return { items, total };
  }

  async update(id: string, tenantId: string, data: Prisma.AppointmentUpdateInput) {
    return prisma.appointment.update({ where: { id }, data });
  }

  async getDailyQueue(tenantId: string, doctorId: string, date: Date) {
    return prisma.appointment.findMany({
      where: {
        tenantId, doctorId,
        appointmentDate: { gte: startOfDay(date), lte: endOfDay(date) },
        status: { in: ['WAITING', 'SCHEDULED', 'IN_PROGRESS'] },
        deletedAt: null,
      },
      orderBy: { tokenNumber: 'asc' },
      include: {
        patient: {
          select: { id: true, uhid: true, firstName: true, lastName: true, phone: true, gender: true },
        },
      },
    });
  }

  async getDayStats(tenantId: string, date: Date) {
    const dayStart = startOfDay(date);
    const dayEnd = endOfDay(date);
    return prisma.appointment.groupBy({
      by: ['status'],
      where: { tenantId, appointmentDate: { gte: dayStart, lte: dayEnd }, deletedAt: null },
      _count: { status: true },
    });
  }

  async checkConflict(tenantId: string, doctorId: string, date: Date, time: string, excludeId?: string): Promise<boolean> {
    const count = await prisma.appointment.count({
      where: {
        tenantId, doctorId,
        appointmentDate: { gte: startOfDay(date), lte: endOfDay(date) },
        startTime: time,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        deletedAt: null,
        ...(excludeId && { id: { not: excludeId } }),
      },
    });
    return count > 0;
  }
}

const appointmentRepository = new AppointmentRepository();

// ── Service ───────────────────────────────────────────────────
class AppointmentService {
  async create(tenantId: string, data: z.infer<typeof createAppointmentSchema>) {
    if (data.type === 'SCHEDULED') {
      const conflict = await appointmentRepository.checkConflict(
        tenantId, data.doctorId, data.appointmentDate, data.startTime
      );
      if (conflict) {
        throw new ValidationError('A scheduled appointment already exists at this time slot.');
      }
    }

    const tokenNumber = await appointmentRepository.getNextToken(
      tenantId, data.doctorId, data.appointmentDate
    );

    return appointmentRepository.create(tenantId, data, tokenNumber);
  }

  async getById(id: string, tenantId: string) {
    const appt = await appointmentRepository.findById(id, tenantId);
    if (!appt) throw new NotFoundError('Appointment');
    return appt;
  }

  async list(tenantId: string, query: z.infer<typeof listQuerySchema>) {
    const { items, total } = await appointmentRepository.findAll(tenantId, query);
    return { items, meta: buildPaginationMeta(total, query.page, query.limit) };
  }

  async update(id: string, tenantId: string, data: z.infer<typeof updateAppointmentSchema>) {
    const existing = await appointmentRepository.findById(id, tenantId);
    if (!existing) throw new NotFoundError('Appointment');

    if (existing.status === 'COMPLETED' && data.status !== 'COMPLETED') {
      throw new ValidationError('Completed appointments cannot be moved back.');
    }

    const updated = await appointmentRepository.update(id, tenantId, {
      ...data,
      ...(data.status === 'CANCELLED' && { cancelledAt: new Date() }),
      ...(data.status === 'NO_SHOW' && { noShowAt: new Date() }),
      ...(data.status === 'IN_PROGRESS' && !existing.consultStartAt && { consultStartAt: new Date() }),
      ...(data.status === 'COMPLETED' && { consultEndAt: new Date() }),
    });

    return updated;
  }

  async getQueue(tenantId: string, doctorId: string, date?: string) {
    const d = date ? new Date(date) : new Date();
    return appointmentRepository.getDailyQueue(tenantId, doctorId, d);
  }

  async getDayStats(tenantId: string, date?: string) {
    const d = date ? new Date(date) : new Date();
    return appointmentRepository.getDayStats(tenantId, d);
  }

  async checkIn(id: string, tenantId: string) {
    const existing = await appointmentRepository.findById(id, tenantId);
    if (!existing) throw new NotFoundError('Appointment');
    if (existing.status !== 'SCHEDULED') {
      throw new ValidationError('Only scheduled appointments can be checked in.');
    }
    return appointmentRepository.update(id, tenantId, {
      status: 'WAITING',
      checkedInAt: new Date(),
    });
  }

  async cancel(id: string, tenantId: string, reason?: string) {
    const existing = await appointmentRepository.findById(id, tenantId);
    if (!existing) throw new NotFoundError('Appointment');
    if (['COMPLETED', 'CANCELLED'].includes(existing.status)) {
      throw new ValidationError('This appointment is already completed or cancelled.');
    }
    return appointmentRepository.update(id, tenantId, {
      status: 'CANCELLED',
      cancelReason: reason,
      cancelledAt: new Date(),
    });
  }
}

const appointmentService = new AppointmentService();

// ── Controller ────────────────────────────────────────────────
class AppointmentController {
  async create(req: Request, res: Response) {
    const appt = await appointmentService.create(req.tenantId!, req.body);
    response.created(res, appt, 'Appointment booked successfully');
  }
  async list(req: Request, res: Response) {
    const data = await appointmentService.list(req.tenantId!, req.query as never);
    response.paginated(res, data.items, data.meta);
  }
  async getById(req: Request, res: Response) {
    const appt = await appointmentService.getById(req.params['id']!, req.tenantId!);
    response.success(res, appt);
  }
  async update(req: Request, res: Response) {
    const appt = await appointmentService.update(req.params['id']!, req.tenantId!, req.body);
    response.success(res, appt, 'Appointment updated');
  }
  async checkIn(req: Request, res: Response) {
    const appt = await appointmentService.checkIn(req.params['id']!, req.tenantId!);
    response.success(res, appt, 'Patient checked in');
  }
  async cancel(req: Request, res: Response) {
    const appt = await appointmentService.cancel(
      req.params['id']!, req.tenantId!,
      (req.body as Record<string, string>)['reason']
    );
    response.success(res, appt, 'Appointment cancelled');
  }
  async getQueue(req: Request, res: Response) {
    const { doctorId, date } = req.query as Record<string, string>;
    if (!doctorId) { res.status(400).json({ success: false, message: 'doctorId required' }); return; }
    const queue = await appointmentService.getQueue(req.tenantId!, doctorId, date);
    response.success(res, queue);
  }
  async getDayStats(req: Request, res: Response) {
    const { date } = req.query as Record<string, string>;
    const stats = await appointmentService.getDayStats(req.tenantId!, date);
    response.success(res, stats);
  }
}

const appointmentController = new AppointmentController();

// ── Routes ────────────────────────────────────────────────────
const appointmentRouter = Router();
appointmentRouter.use(authenticate, loadContext, requireTenant, anyClinicStaff);

appointmentRouter.post('/', validateBody(createAppointmentSchema), appointmentController.create.bind(appointmentController));
appointmentRouter.get('/', validateQuery(listQuerySchema), appointmentController.list.bind(appointmentController));
appointmentRouter.get('/queue', appointmentController.getQueue.bind(appointmentController));
appointmentRouter.get('/stats/day', appointmentController.getDayStats.bind(appointmentController));
appointmentRouter.get('/:id', validateParams(idParamSchema), appointmentController.getById.bind(appointmentController));
appointmentRouter.put('/:id', validateParams(idParamSchema), validateBody(updateAppointmentSchema), appointmentController.update.bind(appointmentController));
appointmentRouter.patch('/:id/check-in', validateParams(idParamSchema), appointmentController.checkIn.bind(appointmentController));
appointmentRouter.patch('/:id/cancel', validateParams(idParamSchema), appointmentController.cancel.bind(appointmentController));

export { appointmentRouter };
