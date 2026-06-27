import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../config/env.js';
import { cache, cacheKeys } from '../config/cache.js';
import { prisma } from '@vaidyadesk/database';
import {
  UnauthorizedError,
  ForbiddenError,
  TenantSuspendedError,
  SubscriptionExpiredError,
  FeatureNotAvailableError,
} from '../shared/types/errors.js';

// Extend Express request with auth context
declare global {
  namespace Express {
    interface Request {
      userId?: string;
      tenantId?: string;
      userRole?: UserRole;
      user?: AuthUser;
      tenant?: AuthTenant;
    }
  }
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  tenantId: string | null;
  firstName: string;
  lastName: string;
}

export interface AuthTenant {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  features: Record<string, boolean>;
  subscription: {
    status: string;
    planName: string;
  } | null;
}

export interface JwtAccessPayload {
  sub: string;       // userId
  tid: string | null; // tenantId
  role: UserRole;
  jti: string;       // JWT ID for revocation
  iat: number;
  exp: number;
}

// ── Core auth middleware ────────────────────────────────────────
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    throw new UnauthorizedError('No authorization token provided.');
  }

  const token = authHeader.split(' ')[1]!;

  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtAccessPayload;

    req.userId = payload.sub;
    req.tenantId = payload.tid ?? undefined;
    req.userRole = payload.role;

    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Access token has expired. Please refresh your token.');
    }
    throw new UnauthorizedError('Invalid access token.');
  }
}

// ── Load full user & tenant context ────────────────────────────
export async function loadContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.userId) {
    throw new UnauthorizedError();
  }

  // Try cache first
  const cachedUser = await cache.get<AuthUser>(cacheKeys.user(req.userId));
  if (cachedUser) {
    req.user = cachedUser;
    if (cachedUser.tenantId && req.tenantId) {
      const cachedTenant = await cache.get<AuthTenant>(cacheKeys.tenant(req.tenantId));
      if (cachedTenant) {
        req.tenant = cachedTenant;
      }
    }
    if (req.user && (req.tenant || !req.tenantId)) {
      return next();
    }
  }

  // Load from DB
  const user = await prisma.user.findFirst({
    where: { id: req.userId, isActive: true, deletedAt: null },
    select: {
      id: true,
      email: true,
      role: true,
      tenantId: true,
      firstName: true,
      lastName: true,
      isActive: true,
    },
  });

  if (!user) {
    throw new UnauthorizedError('User account not found or inactive.');
  }

  req.user = {
    id: user.id,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId,
    firstName: user.firstName,
    lastName: user.lastName,
  };

  // Cache user for 5 minutes
  await cache.set(cacheKeys.user(req.userId), req.user, 300);

  // Load tenant if applicable
  if (user.tenantId) {
    const tenant = await prisma.tenant.findFirst({
      where: { id: user.tenantId, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        isActive: true,
        subscriptions: {
          where: { status: { in: ['TRIAL', 'ACTIVE'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            status: true,
            endDate: true,
            plan: {
              select: { name: true, features: true },
            },
          },
        },
      },
    });

    if (!tenant) {
      throw new UnauthorizedError('Clinic not found.');
    }

    if (!tenant.isActive) {
      throw new TenantSuspendedError();
    }

    const activeSub = tenant.subscriptions[0];

    // Check subscription expiry (bypassed for local mode)
    // if (activeSub && new Date(activeSub.endDate) < new Date()) {
    //   throw new SubscriptionExpiredError();
    // }

    req.tenant = {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      isActive: tenant.isActive,
      // Always return true for any feature check to bypass plans and gates
      features: new Proxy((activeSub?.plan.features as Record<string, boolean>) || {}, {
        get: (target, prop) => {
          if (typeof prop === 'string') return true;
          return Reflect.get(target, prop);
        }
      }) as unknown as Record<string, boolean>,
      subscription: activeSub
        ? { status: activeSub.status, planName: activeSub.plan.name }
        : null,
    };

    // Cache tenant for 5 minutes
    await cache.set(cacheKeys.tenant(tenant.id), req.tenant, 300);
  }

  next();
}

// ── Role-based access control ───────────────────────────────────
export function authorize(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.userRole) {
      throw new UnauthorizedError();
    }
    if (!roles.includes(req.userRole)) {
      throw new ForbiddenError(
        `This action requires one of: ${roles.join(', ')}`
      );
    }
    next();
  };
}

// ── Feature gate middleware ─────────────────────────────────────
export function requireFeature(feature: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    // Super admin bypasses feature checks
    if (req.userRole === UserRole.SUPER_ADMIN) {
      return next();
    }

    if (!req.tenant?.features[feature]) {
      throw new FeatureNotAvailableError(feature);
    }
    next();
  };
}

// ── Tenant isolation guard ─────────────────────────────────────
export function requireTenant(req: Request, _res: Response, next: NextFunction): void {
  if (req.userRole === UserRole.SUPER_ADMIN) {
    return next();
  }
  if (!req.tenantId) {
    throw new ForbiddenError('This action requires a clinic account.');
  }
  next();
}

// ── Super admin only ───────────────────────────────────────────
export const superAdminOnly = authorize(UserRole.SUPER_ADMIN);

// ── Clinic admin or above ──────────────────────────────────────
export const clinicAdminOrAbove = authorize(
  UserRole.SUPER_ADMIN,
  UserRole.CLINIC_ADMIN
);

// ── Doctor or above ───────────────────────────────────────────
export const doctorOrAbove = authorize(
  UserRole.SUPER_ADMIN,
  UserRole.CLINIC_ADMIN,
  UserRole.DOCTOR
);

// ── Any authenticated clinic staff ────────────────────────────
export const anyClinicStaff = authorize(
  UserRole.SUPER_ADMIN,
  UserRole.CLINIC_ADMIN,
  UserRole.DOCTOR,
  UserRole.RECEPTIONIST,
  UserRole.PHARMACIST
);
