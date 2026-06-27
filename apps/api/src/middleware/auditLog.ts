import { Request, Response, NextFunction } from 'express';
import { prisma } from '@vaidyadesk/database';
import { logger } from '../config/logger.js';

const AUDITED_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const RESOURCE_MAP: Record<string, string> = {
  '/patients': 'Patient',
  '/appointments': 'Appointment',
  '/prescriptions': 'Prescription',
  '/users': 'User',
  '/clinics': 'Clinic',
  '/inventory': 'Inventory',
  '/subscriptions': 'Subscription',
};

function resolveResource(path: string): string {
  for (const [key, resource] of Object.entries(RESOURCE_MAP)) {
    if (path.includes(key)) return resource;
  }
  return 'Unknown';
}

function resolveAction(method: string): string {
  switch (method) {
    case 'POST': return 'CREATE';
    case 'PUT':
    case 'PATCH': return 'UPDATE';
    case 'DELETE': return 'DELETE';
    default: return method;
  }
}

export function auditLog(req: Request, res: Response, next: NextFunction): void {
  if (!AUDITED_METHODS.has(req.method)) {
    return next();
  }

  const originalJson = res.json.bind(res);

  res.json = function (body: unknown) {
    // Fire-and-forget audit log (non-blocking)
    if (req.userId && (res.statusCode < 400)) {
      const resource = resolveResource(req.path);
      const action = resolveAction(req.method);
      const resourceId =
        (req.params['id'] as string) ??
        ((body as Record<string, unknown>)?.['data'] as Record<string, unknown>)?.['id'] as string ?? undefined;

      prisma.auditLog
        .create({
          data: {
            tenantId: req.tenantId,
            userId: req.userId,
            action,
            resource,
            resourceId,
            ipAddress: req.ip,
            userAgent: req.get('user-agent'),
            metadata: {
              method: req.method,
              path: req.path,
              statusCode: res.statusCode,
            },
          },
        })
        .catch((err: unknown) => logger.error('Audit log failed:', err));
    }

    return originalJson(body);
  };

  next();
}
