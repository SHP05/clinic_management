import { Prisma, Tenant } from '@prisma/client';
import { prisma } from '@vaidyadesk/database';

export class ClinicRepository {
  async create(data: Prisma.TenantCreateInput): Promise<Tenant> {
    return prisma.tenant.create({ data });
  }

  async findById(id: string): Promise<Tenant | null> {
    return prisma.tenant.findFirst({ where: { id, deletedAt: null } });
  }

  async findBySlug(slug: string): Promise<Tenant | null> {
    return prisma.tenant.findFirst({ where: { slug, deletedAt: null } });
  }

  async slugExists(slug: string): Promise<boolean> {
    const count = await prisma.tenant.count({ where: { slug } });
    return count > 0;
  }

  async update(id: string, data: Prisma.TenantUpdateInput): Promise<Tenant> {
    return prisma.tenant.update({ where: { id }, data });
  }

  async assignSubscription(
    tenantId: string,
    planId: string,
    trialDays: number
  ): Promise<void> {
    const now = new Date();
    const endDate = new Date(now);
    endDate.setDate(endDate.getDate() + trialDays);

    await prisma.subscription.create({
      data: {
        tenantId,
        planId,
        status: 'TRIAL',
        startDate: now,
        endDate,
        trialEndsAt: endDate,
        currentPeriodStart: now,
        currentPeriodEnd: endDate,
      },
    });
  }

  async getActivePlan(tenantId: string) {
    return prisma.subscription.findFirst({
      where: {
        tenantId,
        status: { in: ['TRIAL', 'ACTIVE'] },
        endDate: { gte: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
  }

  async getDefaultPlan() {
    return prisma.subscriptionPlan.findFirst({
      where: { name: 'tier3', isActive: true },
    });
  }
}

export const clinicRepository = new ClinicRepository();
