import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { env } from '../config/env.js';

const createLimiter = (windowMs: number, max: number, message: string) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    keyGenerator: (req: Request) =>
      (req.ip ?? req.headers['x-forwarded-for'] ?? 'unknown') as string,
    handler: (_req: Request, res: Response) => {
      res.status(429).json({ success: false, message, code: 'RATE_LIMIT_EXCEEDED' });
    },
  });

export const globalRateLimit = createLimiter(
  env.RATE_LIMIT_WINDOW_MS,
  env.RATE_LIMIT_MAX,
  'Too many requests. Please slow down.'
);

export const authRateLimit = createLimiter(
  15 * 60 * 1000,
  env.RATE_LIMIT_AUTH_MAX,
  'Too many authentication attempts. Try again in 15 minutes.'
);

export const otpRateLimit = createLimiter(
  10 * 60 * 1000,
  5,
  'Too many OTP requests. Try again in 10 minutes.'
);

export const uploadRateLimit = createLimiter(
  60 * 1000,
  20,
  'Too many upload requests. Please wait a moment.'
);
