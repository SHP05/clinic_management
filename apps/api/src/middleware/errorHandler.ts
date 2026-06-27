import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { JsonWebTokenError, TokenExpiredError } from 'jsonwebtoken';
import { AppError, UnauthorizedError, ValidationError } from '../shared/types/errors.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Log the error
  if (err instanceof AppError && err.isOperational) {
    logger.warn(`[${req.method}] ${req.path} → ${err.statusCode} ${err.message}`, {
      code: err.code,
      userId: (req as Record<string, unknown>)['userId'],
      tenantId: (req as Record<string, unknown>)['tenantId'],
    });
  } else {
    logger.error(`[${req.method}] ${req.path} → Unhandled error`, {
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
      userId: (req as Record<string, unknown>)['userId'],
      tenantId: (req as Record<string, unknown>)['tenantId'],
    });
  }

  // Handle known error types
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code,
      ...(err.details ? { errors: err.details } : {}),
      ...(env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
    });
    return;
  }

  // Zod validation errors
  if (err instanceof ZodError) {
    const validationError = new ValidationError('Validation failed', err.errors);
    res.status(400).json({
      success: false,
      message: validationError.message,
      code: validationError.code,
      errors: err.errors.map(e => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  // JWT errors
  if (err instanceof TokenExpiredError) {
    const jwtErr = new UnauthorizedError('Token has expired. Please login again.');
    res.status(401).json({ success: false, message: jwtErr.message, code: 'TOKEN_EXPIRED' });
    return;
  }

  if (err instanceof JsonWebTokenError) {
    const jwtErr = new UnauthorizedError('Invalid token.');
    res.status(401).json({ success: false, message: jwtErr.message, code: 'INVALID_TOKEN' });
    return;
  }

  // Prisma errors
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const fields = (err.meta?.['target'] as string[])?.join(', ') ?? 'field';
      res.status(409).json({
        success: false,
        message: `A record with this ${fields} already exists.`,
        code: 'DUPLICATE_ENTRY',
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        success: false,
        message: 'Record not found.',
        code: 'NOT_FOUND',
      });
      return;
    }
    if (err.code === 'P2003') {
      res.status(409).json({
        success: false,
        message: 'This record is referenced by other data and cannot be deleted.',
        code: 'FOREIGN_KEY_CONSTRAINT',
      });
      return;
    }
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    res.status(400).json({
      success: false,
      message: 'Invalid data provided.',
      details: err.message,
      code: 'DATABASE_VALIDATION_ERROR',
    });
    return;
  }

  // Multer errors
  if (err instanceof Error && err.name === 'MulterError') {
    res.status(400).json({
      success: false,
      message: err.message,
      code: 'FILE_UPLOAD_ERROR',
    });
    return;
  }

  // Unhandled errors — don't expose internals in production
  const message = env.NODE_ENV === 'production'
    ? 'An internal server error occurred. Please try again later.'
    : (err instanceof Error ? err.message : 'Unknown error');

  res.status(500).json({
    success: false,
    message,
    code: 'INTERNAL_SERVER_ERROR',
    ...(env.NODE_ENV === 'development' && err instanceof Error
      ? { stack: err.stack }
      : {}),
  });
}

// 404 handler for unknown routes
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found.`,
    code: 'ROUTE_NOT_FOUND',
  });
}
