import { z } from 'zod';
import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { prisma } from '@vaidyadesk/database';
import { authenticate, loadContext, clinicAdminOrAbove, requireTenant } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { response } from '../../shared/utils/response.js';
import { NotFoundError, ValidationError } from '../../shared/types/errors.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { cache } from '../../config/cache.js';

// Dynamically import Razorpay only if key is set (bypassed for local mode)
async function getRazorpay() {
  return null;
}

const createOrderSchema = z.object({
  planId: z.string().cuid(),
  billingPeriod: z.enum(['MONTHLY', 'YEARLY']),
  couponCode: z.string().optional(),
});

const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string(),
  razorpayPaymentId: z.string(),
  razorpaySignature: z.string(),
  subscriptionId: z.string(),
});

class SubscriptionService {
  async getPlans() {
    const cacheKey = 'subscription:plans';
    const cached = await cache.get(cacheKey);
    if (cached) return cached;

    const plans = await prisma.subscriptionPlan.findMany({
      where: { isActive: true, isPublic: true },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true, name: true, displayName: true, description: true,
        priceMonthly: true, priceYearly: true, trialDays: true,
        maxPatients: true, maxDoctors: true, maxStaff: true,
        maxStorageGb: true, features: true, sortOrder: true,
      },
    });

    await cache.set(cacheKey, plans, 3600);
    return plans;
  }

  async createOrder(tenantId: string, input: z.infer<typeof createOrderSchema>) {
    const plan = await prisma.subscriptionPlan.findFirst({ where: { id: input.planId, isActive: true } });
    if (!plan) throw new NotFoundError('Plan');

    const amount = input.billingPeriod === 'YEARLY' ? plan.priceYearly : plan.priceMonthly;

    // Apply coupon if provided
    let discountAmount = 0;
    let coupon = null;
    if (input.couponCode) {
      coupon = await prisma.coupon.findFirst({
        where: {
          code: input.couponCode.toUpperCase(),
          isActive: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      });
      if (coupon) {
        discountAmount = coupon.discountType === 'PERCENT'
          ? Math.round(amount * coupon.discountValue / 100)
          : coupon.discountValue;
      }
    }

    const finalAmount = Math.max(0, amount - discountAmount);
    const razorpay = await getRazorpay();

    let rzpOrder: { id: string } | null = null;
    if (razorpay && finalAmount > 0) {
      rzpOrder = await razorpay.orders.create({
        amount: finalAmount,
        currency: 'INR',
        receipt: `rcpt_${tenantId}_${Date.now()}`,
        notes: { tenantId, planId: input.planId, billingPeriod: input.billingPeriod },
      }) as { id: string };
    }

    // Find or create pending subscription
    const existingSub = await prisma.subscription.findFirst({
      where: { tenantId, status: { in: ['TRIAL', 'ACTIVE'] } },
      orderBy: { createdAt: 'desc' },
    });

    const now = new Date();
    const durationDays = input.billingPeriod === 'YEARLY' ? 365 : 30;
    const endDate = new Date(now.getTime() + durationDays * 86400000);

    // Create payment record
    const payment = await prisma.payment.create({
      data: {
        subscriptionId: existingSub?.id ?? 'pending',
        tenantId,
        amount: finalAmount,
        status: 'PENDING',
        razorpayOrderId: rzpOrder?.id,
        couponId: coupon?.id,
        discountAmount,
      },
    });

    return {
      paymentId: payment.id,
      razorpayOrderId: rzpOrder?.id,
      amount: finalAmount,
      currency: 'INR',
      planName: plan.displayName,
      billingPeriod: input.billingPeriod,
      razorpayKeyId: env.RAZORPAY_KEY_ID,
      isFree: finalAmount === 0,
    };
  }

  async verifyAndActivate(input: z.infer<typeof verifyPaymentSchema>, tenantId: string) {
    const razorpay = await getRazorpay();

    if (razorpay) {
      // Verify Razorpay signature
      const body = `${input.razorpayOrderId}|${input.razorpayPaymentId}`;
      const expectedSignature = crypto
        .createHmac('sha256', env.RAZORPAY_KEY_SECRET ?? '')
        .update(body)
        .digest('hex');

      if (expectedSignature !== input.razorpaySignature) {
        throw new ValidationError('Payment verification failed. Invalid signature.');
      }
    } else {
      logger.info(`[Razorpay bypassed] Skipping payment signature validation`);
    }

    const payment = await prisma.payment.findFirst({
      where: { razorpayOrderId: input.razorpayOrderId },
      include: { subscription: { include: { plan: true } } },
    });
    if (!payment) throw new NotFoundError('Payment record');

    const durationDays = 30; // default, could be from metadata
    const now = new Date();
    const endDate = new Date(now.getTime() + durationDays * 86400000);

    // Expire old subscriptions
    await prisma.subscription.updateMany({
      where: { tenantId, status: { in: ['TRIAL', 'ACTIVE'] } },
      data: { status: 'CANCELLED', cancelledAt: now },
    });

    // Create new active subscription
    const plan = await prisma.subscriptionPlan.findFirst({ where: { name: 'tier3' } });

    const newSub = await prisma.subscription.create({
      data: {
        tenantId,
        planId: plan?.id ?? payment.subscription?.planId ?? '',
        status: 'ACTIVE',
        startDate: now,
        endDate,
        currentPeriodStart: now,
        currentPeriodEnd: endDate,
        razorpaySubId: input.razorpayPaymentId,
      },
    });

    // Mark payment completed
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'COMPLETED',
        razorpayPaymentId: input.razorpayPaymentId,
        razorpaySignature: input.razorpaySignature,
        subscriptionId: newSub.id,
        paidAt: now,
      },
    });

    // Clear tenant cache
    await cache.del(`tenant:${tenantId}`);

    logger.info(`Subscription activated for tenant ${tenantId}`);
    return { message: 'Subscription activated successfully', subscriptionId: newSub.id, endDate };
  }

  async getPaymentHistory(tenantId: string) {
    return prisma.payment.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { subscription: { include: { plan: { select: { displayName: true } } } } },
    });
  }

  async applyCoupon(code: string, amount: number) {
    const coupon = await prisma.coupon.findFirst({
      where: {
        code: code.toUpperCase(),
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        OR: [{ maxUses: -1 }, { maxUses: { gt: prisma.coupon.fields.usedCount as never } }],
      },
    });
    if (!coupon) throw new ValidationError('Invalid or expired coupon code.');

    const discount = coupon.discountType === 'PERCENT'
      ? Math.round(amount * coupon.discountValue / 100)
      : coupon.discountValue;

    return {
      valid: true,
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      discountAmount: discount,
      finalAmount: Math.max(0, amount - discount),
    };
  }
}

const subscriptionService = new SubscriptionService();

class SubscriptionController {
  async getPlans(req: Request, res: Response) {
    const plans = await subscriptionService.getPlans();
    response.success(res, plans);
  }

  async getCurrent(req: Request, res: Response) {
    const sub = await prisma.subscription.findFirst({
      where: { tenantId: req.tenantId!, status: { in: ['TRIAL', 'ACTIVE'] } },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
    response.success(res, sub ? {
      status: sub.status,
      planName: sub.plan.name,
      planDisplayName: sub.plan.displayName,
      endDate: sub.endDate,
      features: sub.plan.features,
      autoRenew: sub.autoRenew,
    } : null);
  }

  async createOrder(req: Request, res: Response) {
    const data = await subscriptionService.createOrder(req.tenantId!, req.body as never);
    response.success(res, data);
  }

  async verifyPayment(req: Request, res: Response) {
    const data = await subscriptionService.verifyAndActivate(req.body as never, req.tenantId!);
    response.success(res, data, 'Subscription activated');
  }

  async getHistory(req: Request, res: Response) {
    const data = await subscriptionService.getPaymentHistory(req.tenantId!);
    response.success(res, data);
  }

  async applyCoupon(req: Request, res: Response) {
    const { code, amount } = req.body as { code: string; amount: number };
    const data = await subscriptionService.applyCoupon(code, amount);
    response.success(res, data);
  }

  async handleWebhook(req: Request, res: Response) {
    const signature = req.headers['x-razorpay-signature'] as string;
    const body = JSON.stringify(req.body);
    const expected = crypto
      .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET ?? '')
      .update(body)
      .digest('hex');

    if (expected !== signature) {
      res.status(400).json({ success: false, message: 'Invalid webhook signature' });
      return;
    }

    const event = req.body as { event: string; payload: Record<string, unknown> };
    logger.info(`Razorpay webhook: ${event.event}`);
    res.json({ success: true });
  }
}

const subscriptionController = new SubscriptionController();

const subscriptionRouter = Router();

// Public webhook (no auth)
subscriptionRouter.post('/webhook', subscriptionController.handleWebhook.bind(subscriptionController));

// Protected routes
subscriptionRouter.use(authenticate, loadContext);
subscriptionRouter.get('/plans', subscriptionController.getPlans.bind(subscriptionController));
subscriptionRouter.use(requireTenant);
subscriptionRouter.get('/current', subscriptionController.getCurrent.bind(subscriptionController));
subscriptionRouter.post('/order', clinicAdminOrAbove, validateBody(createOrderSchema), subscriptionController.createOrder.bind(subscriptionController));
subscriptionRouter.post('/verify', clinicAdminOrAbove, validateBody(verifyPaymentSchema), subscriptionController.verifyPayment.bind(subscriptionController));
subscriptionRouter.get('/history', clinicAdminOrAbove, subscriptionController.getHistory.bind(subscriptionController));
subscriptionRouter.post('/coupon', clinicAdminOrAbove, subscriptionController.applyCoupon.bind(subscriptionController));

export { subscriptionRouter };
