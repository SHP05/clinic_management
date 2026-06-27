export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly code?: string;
  public readonly details?: unknown;

  constructor(
    message: string,
    statusCode = 500,
    code?: string,
    details?: unknown,
    isOperational = true
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden — insufficient permissions') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(resource = 'Resource') {
    super(`${resource} not found`, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, 'CONFLICT');
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests. Please try again later.') {
    super(message, 429, 'RATE_LIMIT_EXCEEDED');
  }
}

export class TenantSuspendedError extends AppError {
  constructor() {
    super('Your clinic account has been suspended. Please contact support.', 403, 'TENANT_SUSPENDED');
  }
}

export class SubscriptionExpiredError extends AppError {
  constructor() {
    super('Your subscription has expired. Please renew to continue.', 402, 'SUBSCRIPTION_EXPIRED');
  }
}

export class FeatureNotAvailableError extends AppError {
  constructor(feature: string) {
    super(
      `The feature "${feature}" is not available on your current plan. Please upgrade.`,
      402,
      'FEATURE_NOT_AVAILABLE'
    );
  }
}

export class DatabaseError extends AppError {
  constructor(message = 'A database error occurred') {
    super(message, 500, 'DATABASE_ERROR', undefined, false);
  }
}

export class ExternalServiceError extends AppError {
  constructor(service: string, message?: string) {
    super(
      message ?? `${service} service is unavailable. Please try again.`,
      502,
      'EXTERNAL_SERVICE_ERROR'
    );
  }
}
