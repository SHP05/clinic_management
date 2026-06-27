import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '@vaidyadesk/database';
import { authenticate, loadContext, doctorOrAbove, requireTenant } from '../../middleware/auth.js';
import { validateQuery } from '../../middleware/validate.js';
import { response } from '../../shared/utils/response.js';
import { cache } from '../../config/cache.js';
import { startOfDay, endOfDay, startOfMonth, endOfMonth, addDays } from '../../shared/utils/helpers.js';

const analyticsQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  doctorId: z.string().optional(),
});

class AnalyticsService {
  async getDashboardStats(tenantId: string, doctorId?: string) {
    const cacheKey = `analytics:dashboard:${tenantId}:${doctorId ?? 'all'}:${new Date().toDateString()}`;
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const today = new Date();
    const todayStart = startOfDay(today);
    const todayEnd = endOfDay(today);
    const monthStart = startOfMonth(today);
    const monthEnd = endOfMonth(today);
    const yesterday = startOfDay(addDays(today, -1));
    const lastMonthStart = startOfMonth(addDays(today, -32));
    const lastMonthEnd = endOfMonth(addDays(today, -32));

    const baseWhere = { tenantId, ...(doctorId && { doctorId }), deletedAt: null };

    const [
      todayAppts, yesterdayAppts, monthAppts, lastMonthAppts,
      todayCompleted, monthCompleted,
      todayPatients, monthPatients, totalPatients,
      todayPrescriptions, monthPrescriptions,
      todayWaiting, inProgress,
    ] = await prisma.$transaction([
      prisma.appointment.count({ where: { ...baseWhere, appointmentDate: { gte: todayStart, lte: todayEnd } } }),
      prisma.appointment.count({ where: { ...baseWhere, appointmentDate: { gte: yesterday, lt: todayStart } } }),
      prisma.appointment.count({ where: { ...baseWhere, appointmentDate: { gte: monthStart, lte: monthEnd } } }),
      prisma.appointment.count({ where: { ...baseWhere, appointmentDate: { gte: lastMonthStart, lte: lastMonthEnd } } }),
      prisma.appointment.count({ where: { ...baseWhere, status: 'COMPLETED', appointmentDate: { gte: todayStart, lte: todayEnd } } }),
      prisma.appointment.count({ where: { ...baseWhere, status: 'COMPLETED', appointmentDate: { gte: monthStart, lte: monthEnd } } }),
      prisma.patient.count({ where: { tenantId, createdAt: { gte: todayStart, lte: todayEnd }, deletedAt: null } }),
      prisma.patient.count({ where: { tenantId, createdAt: { gte: monthStart, lte: monthEnd }, deletedAt: null } }),
      prisma.patient.count({ where: { tenantId, deletedAt: null } }),
      prisma.prescription.count({ where: { tenantId, ...(doctorId && { doctorId }), date: { gte: todayStart, lte: todayEnd }, deletedAt: null } }),
      prisma.prescription.count({ where: { tenantId, ...(doctorId && { doctorId }), date: { gte: monthStart, lte: monthEnd }, deletedAt: null } }),
      prisma.appointment.count({ where: { ...baseWhere, status: 'WAITING', appointmentDate: { gte: todayStart, lte: todayEnd } } }),
      prisma.appointment.count({ where: { ...baseWhere, status: 'IN_PROGRESS' } }),
    ]);

    const stats = {
      today: {
        appointments: todayAppts,
        completed: todayCompleted,
        waiting: todayWaiting,
        inProgress,
        newPatients: todayPatients,
        prescriptions: todayPrescriptions,
        completionRate: todayAppts > 0 ? Math.round((todayCompleted / todayAppts) * 100) : 0,
      },
      month: {
        appointments: monthAppts,
        completed: monthCompleted,
        newPatients: monthPatients,
        prescriptions: monthPrescriptions,
        vsLastMonth: {
          appointments: lastMonthAppts > 0
            ? Math.round(((monthAppts - lastMonthAppts) / lastMonthAppts) * 100)
            : 0,
        },
      },
      totals: { patients: totalPatients },
      trends: {
        appointmentsVsYesterday: yesterdayAppts > 0
          ? Math.round(((todayAppts - yesterdayAppts) / yesterdayAppts) * 100)
          : 0,
      },
    };

    await cache.set(cacheKey, stats, 300); // cache 5 min
    return stats;
  }

  async getAppointmentTrend(tenantId: string, from: Date, to: Date) {
    const days: Array<{ date: string; total: number; completed: number; cancelled: number; noShow: number }> = [];
    let current = new Date(from);

    while (current <= to) {
      const dayStart = startOfDay(current);
      const dayEnd = endOfDay(current);

      const [total, completed, cancelled, noShow] = await Promise.all([
        prisma.appointment.count({ where: { tenantId, appointmentDate: { gte: dayStart, lte: dayEnd }, deletedAt: null } }),
        prisma.appointment.count({ where: { tenantId, appointmentDate: { gte: dayStart, lte: dayEnd }, status: 'COMPLETED', deletedAt: null } }),
        prisma.appointment.count({ where: { tenantId, appointmentDate: { gte: dayStart, lte: dayEnd }, status: 'CANCELLED', deletedAt: null } }),
        prisma.appointment.count({ where: { tenantId, appointmentDate: { gte: dayStart, lte: dayEnd }, status: 'NO_SHOW', deletedAt: null } }),
      ]);

      days.push({
        date: dayStart.toISOString().slice(0, 10),
        total, completed, cancelled, noShow,
      });

      current = addDays(current, 1);
    }

    return days;
  }

  async getPatientGrowth(tenantId: string, from: Date, to: Date) {
    const months: Array<{ month: string; newPatients: number; total: number }> = [];
    let current = new Date(from.getFullYear(), from.getMonth(), 1);

    while (current <= to) {
      const mStart = startOfMonth(current);
      const mEnd = endOfMonth(current);

      const [newPatients, total] = await Promise.all([
        prisma.patient.count({ where: { tenantId, createdAt: { gte: mStart, lte: mEnd }, deletedAt: null } }),
        prisma.patient.count({ where: { tenantId, createdAt: { lte: mEnd }, deletedAt: null } }),
      ]);

      months.push({
        month: mStart.toISOString().slice(0, 7),
        newPatients,
        total,
      });

      current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
    }

    return months;
  }

  async getTopDiagnoses(tenantId: string, from: Date, to: Date) {
    const prescriptions = await prisma.prescription.findMany({
      where: {
        tenantId,
        date: { gte: from, lte: to },
        diagnosis: { not: null },
        deletedAt: null,
      },
      select: { diagnosis: true },
    });

    const counts: Record<string, number> = {};
    for (const rx of prescriptions) {
      if (rx.diagnosis) {
        counts[rx.diagnosis] = (counts[rx.diagnosis] ?? 0) + 1;
      }
    }

    return Object.entries(counts)
      .map(([diagnosis, count]) => ({ diagnosis, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }

  async getTopMedicines(tenantId: string, from: Date, to: Date) {
    const medicines = await prisma.prescriptionMedicine.findMany({
      where: {
        prescription: {
          tenantId,
          date: { gte: from, lte: to },
          deletedAt: null,
        },
      },
      select: { medicineName: true, potency: true },
    });

    const counts: Record<string, number> = {};
    for (const m of medicines) {
      const key = `${m.medicineName}${m.potency ? ` ${m.potency}` : ''}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }

    return Object.entries(counts)
      .map(([medicine, count]) => ({ medicine, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);
  }

  async getAppointmentByStatus(tenantId: string, from: Date, to: Date) {
    return prisma.appointment.groupBy({
      by: ['status'],
      where: { tenantId, appointmentDate: { gte: from, lte: to }, deletedAt: null },
      _count: { status: true },
    });
  }

  async getPatientRetention(tenantId: string, from: Date, to: Date) {
    const returningPatients = await prisma.appointment.findMany({
      where: {
        tenantId,
        appointmentDate: { gte: from, lte: to },
        status: 'COMPLETED',
        deletedAt: null,
      },
      select: { patientId: true },
      distinct: ['patientId'],
    });

    const firstVisitInPeriod = await Promise.all(
      returningPatients.map(async (p) => {
        const firstAppt = await prisma.appointment.findFirst({
          where: { tenantId, patientId: p.patientId, status: 'COMPLETED', deletedAt: null },
          orderBy: { appointmentDate: 'asc' },
          select: { appointmentDate: true },
        });
        return firstAppt && firstAppt.appointmentDate < from;
      })
    );

    const returning = firstVisitInPeriod.filter(Boolean).length;
    const total = returningPatients.length;
    const newInPeriod = total - returning;

    return {
      total,
      returning,
      newInPeriod,
      retentionRate: total > 0 ? Math.round((returning / total) * 100) : 0,
    };
  }
}

const analyticsService = new AnalyticsService();

class AnalyticsController {
  async getDashboard(req: Request, res: Response) {
    const { doctorId } = req.query as Record<string, string>;
    const data = await analyticsService.getDashboardStats(req.tenantId!, doctorId);
    response.success(res, data);
  }

  async getAppointmentTrend(req: Request, res: Response) {
    const q = req.query as Record<string, string>;
    const from = q['from'] ? new Date(q['from']) : addDays(new Date(), -30);
    const to = q['to'] ? new Date(q['to']) : new Date();
    const data = await analyticsService.getAppointmentTrend(req.tenantId!, from, to);
    response.success(res, data);
  }

  async getPatientGrowth(req: Request, res: Response) {
    const q = req.query as Record<string, string>;
    const from = q['from'] ? new Date(q['from']) : addDays(new Date(), -180);
    const to = q['to'] ? new Date(q['to']) : new Date();
    const data = await analyticsService.getPatientGrowth(req.tenantId!, from, to);
    response.success(res, data);
  }

  async getTopDiagnoses(req: Request, res: Response) {
    const q = req.query as Record<string, string>;
    const from = q['from'] ? new Date(q['from']) : startOfMonth(new Date());
    const to = q['to'] ? new Date(q['to']) : new Date();
    const data = await analyticsService.getTopDiagnoses(req.tenantId!, from, to);
    response.success(res, data);
  }

  async getTopMedicines(req: Request, res: Response) {
    const q = req.query as Record<string, string>;
    const from = q['from'] ? new Date(q['from']) : startOfMonth(new Date());
    const to = q['to'] ? new Date(q['to']) : new Date();
    const data = await analyticsService.getTopMedicines(req.tenantId!, from, to);
    response.success(res, data);
  }

  async getAppointmentStatus(req: Request, res: Response) {
    const q = req.query as Record<string, string>;
    const from = q['from'] ? new Date(q['from']) : startOfMonth(new Date());
    const to = q['to'] ? new Date(q['to']) : endOfMonth(new Date());
    const data = await analyticsService.getAppointmentByStatus(req.tenantId!, from, to);
    response.success(res, data);
  }

  async getRetention(req: Request, res: Response) {
    const q = req.query as Record<string, string>;
    const from = q['from'] ? new Date(q['from']) : startOfMonth(new Date());
    const to = q['to'] ? new Date(q['to']) : endOfMonth(new Date());
    const data = await analyticsService.getPatientRetention(req.tenantId!, from, to);
    response.success(res, data);
  }
}

const analyticsController = new AnalyticsController();

const analyticsRouter = Router();
analyticsRouter.use(authenticate, loadContext, requireTenant, doctorOrAbove);

analyticsRouter.get('/dashboard', analyticsController.getDashboard.bind(analyticsController));
analyticsRouter.get('/appointments/trend', validateQuery(analyticsQuerySchema), analyticsController.getAppointmentTrend.bind(analyticsController));
analyticsRouter.get('/patients/growth', validateQuery(analyticsQuerySchema), analyticsController.getPatientGrowth.bind(analyticsController));
analyticsRouter.get('/patients/retention', validateQuery(analyticsQuerySchema), analyticsController.getRetention.bind(analyticsController));
analyticsRouter.get('/prescriptions/diagnoses', validateQuery(analyticsQuerySchema), analyticsController.getTopDiagnoses.bind(analyticsController));
analyticsRouter.get('/prescriptions/medicines', validateQuery(analyticsQuerySchema), analyticsController.getTopMedicines.bind(analyticsController));
analyticsRouter.get('/appointments/status', validateQuery(analyticsQuerySchema), analyticsController.getAppointmentStatus.bind(analyticsController));

export { analyticsRouter };
