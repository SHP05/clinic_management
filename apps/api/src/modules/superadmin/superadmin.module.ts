import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '@vaidyadesk/database';
import { authenticate, loadContext, superAdminOnly } from '../../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../../middleware/validate.js';
import { response, buildPaginationMeta } from '../../shared/utils/response.js';
import { cache } from '../../config/cache.js';
import { startOfMonth, endOfMonth } from '../../shared/utils/helpers.js';
import { NotFoundError } from '../../shared/types/errors.js';

const listTenantsSchema = z.object({
  page: z.coerce.number().default(1),
  limit: z.coerce.number().default(20),
  search: z.string().optional(),
  status: z.string().optional(),
  plan: z.string().optional(),
  sortBy: z.enum(['createdAt', 'name', 'updatedAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

const updateTenantSchema = z.object({
  isActive: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  name: z.string().optional(),
});

const assignPlanSchema = z.object({
  planId: z.string().cuid(),
  durationDays: z.number().int().min(1),
  status: z.enum(['TRIAL', 'ACTIVE']).default('ACTIVE'),
});

const featureToggleSchema = z.object({
  feature: z.string(),
  enabled: z.boolean(),
});

const idParam = z.object({ id: z.string().cuid() });

class SuperAdminService {
  async getSaasStats() {
    const cacheKey = 'superadmin:stats';
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const now = new Date();
    const monthStart = startOfMonth(now);
    const monthEnd = endOfMonth(now);

    const [
      totalClinics, activeClinics, trialClinics,
      totalUsers, totalPatients, totalPrescriptions,
      newClinicsThisMonth,
    ] = await prisma.$transaction([
      prisma.tenant.count({ where: { deletedAt: null } }),
      prisma.tenant.count({ where: { isActive: true, deletedAt: null } }),
      prisma.subscription.count({ where: { status: 'TRIAL' } }),
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.patient.count({ where: { deletedAt: null } }),
      prisma.prescription.count({ where: { deletedAt: null } }),
      prisma.tenant.count({ where: { createdAt: { gte: monthStart, lte: monthEnd }, deletedAt: null } }),
    ]);

    const stats = {
      clinics: { total: totalClinics, active: activeClinics, trial: trialClinics, newThisMonth: newClinicsThisMonth },
      users: { total: totalUsers },
      patients: { total: totalPatients },
      prescriptions: { total: totalPrescriptions },
    };

    await cache.set(cacheKey, stats, 120);
    return stats;
  }

  async listTenants(query: z.infer<typeof listTenantsSchema>) {
    const { page, limit, search, sortBy, sortOrder } = query;
    const skip = (page - 1) * limit;

    const where = {
      deletedAt: null,
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' as const } },
          { email: { contains: search, mode: 'insensitive' as const } },
          { slug: { contains: search, mode: 'insensitive' as const } },
          { phone: { contains: search } },
        ],
      }),
    };

    const [items, total] = await prisma.$transaction([
      prisma.tenant.findMany({
        where, skip, take: limit,
        orderBy: { [sortBy]: sortOrder },
        select: {
          id: true, name: true, slug: true, type: true,
          email: true, phone: true, city: true, state: true,
          isActive: true, isVerified: true, createdAt: true,
          subscriptions: {
            where: { status: { in: ['TRIAL', 'ACTIVE'] } },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { status: true, endDate: true, plan: { select: { name: true, displayName: true } } },
          },
          _count: { select: { users: true, patients: true, prescriptions: true } },
        },
      }),
      prisma.tenant.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(total, page, limit) };
  }

  async getTenantDetail(id: string) {
    const tenant = await prisma.tenant.findFirst({
      where: { id, deletedAt: null },
      include: {
        subscriptions: {
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        users: {
          where: { deletedAt: null },
          select: {
            id: true, firstName: true, lastName: true,
            email: true, role: true, isActive: true, lastLoginAt: true,
          },
        },
        _count: {
          select: { patients: true, appointments: true, prescriptions: true },
        },
      },
    });

    if (!tenant) throw new NotFoundError('Clinic');
    return tenant;
  }

  async updateTenant(id: string, data: z.infer<typeof updateTenantSchema>) {
    const tenant = await prisma.tenant.update({
      where: { id },
      data: {
        ...data,
        ...(data.isVerified && { verifiedAt: new Date() }),
      },
    });
    await cache.del(`tenant:${id}`);
    return tenant;
  }

  async assignPlan(tenantId: string, input: z.infer<typeof assignPlanSchema>) {
    // Expire existing active subscriptions
    await prisma.subscription.updateMany({
      where: { tenantId, status: { in: ['TRIAL', 'ACTIVE'] } },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });

    const now = new Date();
    const endDate = new Date(now.getTime() + input.durationDays * 86400000);

    const subscription = await prisma.subscription.create({
      data: {
        tenantId,
        planId: input.planId,
        status: input.status,
        startDate: now,
        endDate,
        currentPeriodStart: now,
        currentPeriodEnd: endDate,
      },
      include: { plan: true },
    });

    await cache.del(`tenant:${tenantId}`);
    return subscription;
  }

  async getPlans() {
    return prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async toggleFeature(tenantId: string, input: z.infer<typeof featureToggleSchema>) {
    // Update the tenant's active subscription features
    const subscription = await prisma.subscription.findFirst({
      where: { tenantId, status: { in: ['TRIAL', 'ACTIVE'] } },
      include: { plan: true },
    });

    if (!subscription) throw new NotFoundError('Active subscription');

    const currentFeatures = subscription.plan.features as Record<string, boolean>;
    currentFeatures[input.feature] = input.enabled;

    await prisma.subscriptionPlan.update({
      where: { id: subscription.planId },
      data: { features: currentFeatures },
    });

    await cache.del(`tenant:${tenantId}`);
    return { feature: input.feature, enabled: input.enabled };
  }

  async getAllUsers(page: number, limit: number, search?: string) {
    const skip = (page - 1) * limit;
    const where = {
      deletedAt: null,
      ...(search && {
        OR: [
          { email: { contains: search, mode: 'insensitive' as const } },
          { firstName: { contains: search, mode: 'insensitive' as const } },
          { lastName: { contains: search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({
        where, skip, take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, email: true, firstName: true, lastName: true,
          role: true, isActive: true, isEmailVerified: true,
          lastLoginAt: true, loginCount: true, createdAt: true,
          tenant: { select: { id: true, name: true, slug: true } },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(total, page, limit) };
  }

  async getAuditLogs(tenantId?: string, page = 1, limit = 50) {
    const skip = (page - 1) * limit;
    const where = { ...(tenantId && { tenantId }) };

    const [items, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where, skip, take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
          tenant: { select: { id: true, name: true, slug: true } },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(total, page, limit) };
  }
}

const superAdminService = new SuperAdminService();

class SuperAdminController {
  async getStats(req: Request, res: Response) {
    const data = await superAdminService.getSaasStats();
    response.success(res, data);
  }
  async listTenants(req: Request, res: Response) {
    const { items, meta } = await superAdminService.listTenants(req.query as never);
    response.paginated(res, items, meta);
  }
  async getTenant(req: Request, res: Response) {
    const data = await superAdminService.getTenantDetail(req.params['id']!);
    response.success(res, data);
  }
  async updateTenant(req: Request, res: Response) {
    const data = await superAdminService.updateTenant(req.params['id']!, req.body as never);
    response.success(res, data, 'Clinic updated');
  }
  async assignPlan(req: Request, res: Response) {
    const data = await superAdminService.assignPlan(req.params['id']!, req.body as never);
    response.success(res, data, 'Plan assigned');
  }
  async getPlans(req: Request, res: Response) {
    const data = await superAdminService.getPlans();
    response.success(res, data);
  }
  async toggleFeature(req: Request, res: Response) {
    const data = await superAdminService.toggleFeature(req.params['id']!, req.body as never);
    response.success(res, data, 'Feature toggled');
  }
  async getUsers(req: Request, res: Response) {
    const q = req.query as Record<string, string>;
    const data = await superAdminService.getAllUsers(
      parseInt(q['page'] ?? '1', 10),
      parseInt(q['limit'] ?? '20', 10),
      q['search']
    );
    response.paginated(res, data.items, data.meta);
  }
  async getAuditLogs(req: Request, res: Response) {
    const q = req.query as Record<string, string>;
    const data = await superAdminService.getAuditLogs(
      q['tenantId'],
      parseInt(q['page'] ?? '1', 10),
      parseInt(q['limit'] ?? '50', 10)
    );
    response.paginated(res, data.items, data.meta);
  }
}

const superAdminController = new SuperAdminController();

const superAdminRouter = Router();
superAdminRouter.use(authenticate, loadContext, superAdminOnly);

superAdminRouter.get('/stats', superAdminController.getStats.bind(superAdminController));
superAdminRouter.get('/clinics', validateQuery(listTenantsSchema), superAdminController.listTenants.bind(superAdminController));
superAdminRouter.get('/clinics/:id', validateParams(idParam), superAdminController.getTenant.bind(superAdminController));
superAdminRouter.patch('/clinics/:id', validateParams(idParam), validateBody(updateTenantSchema), superAdminController.updateTenant.bind(superAdminController));
superAdminRouter.post('/clinics/:id/plan', validateParams(idParam), validateBody(assignPlanSchema), superAdminController.assignPlan.bind(superAdminController));
superAdminRouter.post('/clinics/:id/features', validateParams(idParam), validateBody(featureToggleSchema), superAdminController.toggleFeature.bind(superAdminController));
superAdminRouter.get('/plans', superAdminController.getPlans.bind(superAdminController));
superAdminRouter.get('/users', superAdminController.getUsers.bind(superAdminController));
superAdminRouter.get('/audit-logs', superAdminController.getAuditLogs.bind(superAdminController));

export { superAdminRouter };
