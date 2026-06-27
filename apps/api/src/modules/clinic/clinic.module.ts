import { z } from 'zod';
import { Router, Request, Response } from 'express';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '@vaidyadesk/database';
import {
  authenticate, loadContext, clinicAdminOrAbove,
  anyClinicStaff, requireTenant,
} from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { response } from '../../shared/utils/response.js';
import { hashPassword } from '../../shared/utils/helpers.js';
import { cache, cacheKeys } from '../../config/cache.js';
import { NotFoundError, ConflictError, ForbiddenError } from '../../shared/types/errors.js';
import { env } from '../../config/env.js';

// ── Cloudinary setup ──────────────────────────────────────────
if (env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    cb(null, allowed.includes(file.mimetype));
  },
});

async function uploadToCloudinary(
  buffer: Buffer,
  folder: string,
  publicId: string,
  mimeType?: string
): Promise<string> {
  const type = mimeType || 'image/png';
  return `data:${type};base64,${buffer.toString('base64')}`;
}

// ── Validators ────────────────────────────────────────────────
const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  phone: z.string().regex(/^[6-9]\d{9}$/).optional(),
  email: z.string().email().optional(),
  address: z.string().max(300).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  pincode: z.string().regex(/^\d{6}$/).optional().or(z.literal('')),
  gstin: z.string().optional(),
  registrationNo: z.string().optional(),
  website: z.string().url().optional().or(z.literal('')),
  whatsappNumber: z.string().optional(),
  language: z.enum(['en', 'hi', 'gu', 'mr']).optional(),
  settings: z.record(z.unknown()).optional(),
});

const addStaffSchema = z.object({
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  email: z.string().email(),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Invalid phone'),
  role: z.enum(['DOCTOR', 'RECEPTIONIST', 'PHARMACIST']),
  password: z.string().min(8),
  qualification: z.string().optional(),
  specialization: z.string().optional(),
  registrationNo: z.string().optional(),
});

const updateStaffSchema = z.object({
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  isActive: z.boolean().optional(),
  role: z.enum(['DOCTOR', 'RECEPTIONIST', 'PHARMACIST']).optional(),
  qualification: z.string().optional(),
});

const idParam = z.object({ id: z.string().cuid() });

// ── Repository ────────────────────────────────────────────────
class ClinicRepository {
  async getProfile(tenantId: string) {
    return prisma.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
      select: {
        id: true, name: true, slug: true, type: true,
        phone: true, email: true, address: true,
        city: true, state: true, pincode: true,
        country: true, logoUrl: true, website: true,
        timeZone: true, language: true, settings: true,
        gstin: true, registrationNo: true,
        whatsappNumber: true, digitalSignature: true,
        stampUrl: true, isVerified: true, createdAt: true,
      },
    });
  }

  async updateProfile(tenantId: string, data: Prisma.TenantUpdateInput) {
    const updated = await prisma.tenant.update({ where: { id: tenantId }, data });
    await cache.del(cacheKeys.tenant(tenantId));
    return updated;
  }

  async getStaff(tenantId: string) {
    return prisma.user.findMany({
      where: { tenantId, deletedAt: null, role: { not: UserRole.SUPER_ADMIN } },
      select: {
        id: true, firstName: true, lastName: true,
        email: true, phone: true, role: true,
        isActive: true, isEmailVerified: true,
        qualification: true, specialization: true,
        registrationNo: true, lastLoginAt: true,
        profileImageUrl: true, createdAt: true,
      },
      orderBy: [{ role: 'asc' }, { firstName: 'asc' }],
    });
  }

  async addStaff(tenantId: string, data: z.infer<typeof addStaffSchema>) {
    // Check duplicate email in same clinic
    const existing = await prisma.user.findFirst({
      where: { email: data.email, tenantId, deletedAt: null },
    });
    if (existing) throw new ConflictError('A staff member with this email already exists.');

    const passwordHash = await hashPassword(data.password);
    return prisma.user.create({
      data: {
        tenantId,
        email: data.email,
        phone: data.phone,
        passwordHash,
        role: data.role as UserRole,
        firstName: data.firstName,
        lastName: data.lastName,
        qualification: data.qualification,
        specialization: data.specialization,
        registrationNo: data.registrationNo,
        isEmailVerified: true, // admin-added staff skip email verification
      },
    });
  }

  async updateStaff(id: string, tenantId: string, data: z.infer<typeof updateStaffSchema>) {
    const staff = await prisma.user.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!staff) throw new NotFoundError('Staff member');
    if (staff.role === UserRole.CLINIC_ADMIN) throw new ForbiddenError('Cannot modify clinic admin role.');

    return prisma.user.update({ where: { id }, data: { ...data, role: data.role as UserRole | undefined } });
  }

  async removeStaff(id: string, tenantId: string, requesterId: string) {
    if (id === requesterId) throw new ForbiddenError('You cannot remove yourself.');
    const staff = await prisma.user.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!staff) throw new NotFoundError('Staff member');
    if (staff.role === UserRole.CLINIC_ADMIN) throw new ForbiddenError('Cannot remove clinic admin.');

    await prisma.user.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });
  }

  async getSubscription(tenantId: string) {
    return prisma.subscription.findFirst({
      where: { tenantId, status: { in: ['TRIAL', 'ACTIVE'] } },
      orderBy: { createdAt: 'desc' },
      include: {
        plan: {
          select: {
            name: true, displayName: true, description: true,
            priceMonthly: true, priceYearly: true, features: true,
          },
        },
      },
    });
  }
}

const clinicRepository = new ClinicRepository();

// ── Controller ────────────────────────────────────────────────
class ClinicController {
  async getProfile(req: Request, res: Response) {
    const profile = await clinicRepository.getProfile(req.tenantId!);
    if (!profile) throw new NotFoundError('Clinic');
    response.success(res, profile);
  }

  async updateProfile(req: Request, res: Response) {
    const data = req.body as z.infer<typeof updateProfileSchema>;
    const updated = await clinicRepository.updateProfile(req.tenantId!, data);
    const { ...safe } = updated;
    response.success(res, safe, 'Clinic profile updated');
  }

  async uploadLogo(req: Request, res: Response) {
    if (!req.file) { res.status(400).json({ success: false, message: 'No file uploaded' }); return; }
    const url = await uploadToCloudinary(req.file.buffer, `clinics/${req.tenantId}`, 'logo', req.file.mimetype);
    await clinicRepository.updateProfile(req.tenantId!, { logoUrl: url });
    response.success(res, { logoUrl: url }, 'Logo uploaded');
  }

  async uploadSignature(req: Request, res: Response) {
    if (!req.file) { res.status(400).json({ success: false, message: 'No file uploaded' }); return; }
    const url = await uploadToCloudinary(req.file.buffer, `clinics/${req.tenantId}`, 'signature', req.file.mimetype);
    await clinicRepository.updateProfile(req.tenantId!, { digitalSignature: url });
    response.success(res, { signatureUrl: url }, 'Signature uploaded');
  }

  async getStaff(req: Request, res: Response) {
    const staff = await clinicRepository.getStaff(req.tenantId!);
    response.success(res, staff);
  }

  async addStaff(req: Request, res: Response) {
    const member = await clinicRepository.addStaff(req.tenantId!, req.body as never);
    const { passwordHash: _, ...safe } = member;
    response.created(res, safe, 'Staff member added successfully');
  }

  async updateStaff(req: Request, res: Response) {
    const member = await clinicRepository.updateStaff(req.params['id']!, req.tenantId!, req.body as never);
    const { passwordHash: _, ...safe } = member;
    response.success(res, safe, 'Staff updated');
  }

  async removeStaff(req: Request, res: Response) {
    await clinicRepository.removeStaff(req.params['id']!, req.tenantId!, req.userId!);
    response.noContent(res, 'Staff member removed');
  }

  async getSubscription(req: Request, res: Response) {
    const sub = await clinicRepository.getSubscription(req.tenantId!);
    if (!sub) { response.success(res, null, 'No active subscription'); return; }
    response.success(res, {
      status: sub.status,
      planName: sub.plan.name,
      planDisplayName: sub.plan.displayName,
      description: sub.plan.description,
      priceMonthly: sub.plan.priceMonthly,
      priceYearly: sub.plan.priceYearly,
      features: sub.plan.features,
      startDate: sub.startDate,
      endDate: sub.endDate,
      autoRenew: sub.autoRenew,
    });
  }
}

const clinicController = new ClinicController();

// ── Routes ────────────────────────────────────────────────────
const clinicRouter = Router();
clinicRouter.use(authenticate, loadContext, requireTenant);

clinicRouter.get('/profile',   anyClinicStaff, clinicController.getProfile.bind(clinicController));
clinicRouter.put('/profile',   clinicAdminOrAbove, validateBody(updateProfileSchema), clinicController.updateProfile.bind(clinicController));
clinicRouter.post('/logo',     clinicAdminOrAbove, upload.single('logo'),      clinicController.uploadLogo.bind(clinicController));
clinicRouter.post('/signature',clinicAdminOrAbove, upload.single('signature'), clinicController.uploadSignature.bind(clinicController));

clinicRouter.get('/staff',         anyClinicStaff,   clinicController.getStaff.bind(clinicController));
clinicRouter.post('/staff',        clinicAdminOrAbove, validateBody(addStaffSchema),    clinicController.addStaff.bind(clinicController));
clinicRouter.put('/staff/:id',     clinicAdminOrAbove, validateParams(idParam), validateBody(updateStaffSchema), clinicController.updateStaff.bind(clinicController));
clinicRouter.delete('/staff/:id',  clinicAdminOrAbove, validateParams(idParam), clinicController.removeStaff.bind(clinicController));

clinicRouter.get('/subscription',  anyClinicStaff, clinicController.getSubscription.bind(clinicController));

export { clinicRouter };
