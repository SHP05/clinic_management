// tests/setup.ts
import { PrismaClient } from '@prisma/client';

process.env['NODE_ENV'] = 'test';
process.env['DATABASE_URL'] = 'postgresql://vaidyadesk:password@localhost:5432/vaidyadesk_test';
process.env['JWT_ACCESS_SECRET'] = 'test-access-secret-must-be-at-least-32-chars-long!!';
process.env['JWT_REFRESH_SECRET'] = 'test-refresh-secret-must-be-at-least-32-chars-long!!';
process.env['JWT_OTP_SECRET'] = 'test-otp-secret-must-be-at-least-32-chars-long!!!!!!';
process.env['BCRYPT_SALT_ROUNDS'] = '4';  // fast for tests
process.env['ENABLE_EMAIL'] = 'false';
process.env['ENABLE_SMS'] = 'false';
process.env['SMTP_USER'] = 'test@test.com';
process.env['SMTP_PASS'] = 'test';
process.env['FRONTEND_URL'] = 'http://localhost:3000';

jest.mock('../src/shared/utils/email.js', () => ({
  emailService: {
    sendMail: jest.fn().mockResolvedValue(true),
    templates: {
      otpVerification: jest.fn(() => ({ subject: 'OTP', html: '<p>OTP</p>' })),
      passwordReset: jest.fn(() => ({ subject: 'Reset', html: '<p>Reset</p>' })),
      welcomeClinic: jest.fn(() => ({ subject: 'Welcome', html: '<p>Welcome</p>' })),
      appointmentReminder: jest.fn(() => ({ subject: 'Reminder', html: '<p>Reminder</p>' })),
      subscriptionExpiry: jest.fn(() => ({ subject: 'Expiry', html: '<p>Expiry</p>' })),
    },
  },
}));

jest.mock('../src/config/cache.js', () => ({
  cache: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
    delPattern: jest.fn().mockResolvedValue(undefined),
    exists: jest.fn().mockResolvedValue(false),
  },
  cacheKeys: {
    user: (id: string) => `user:${id}`,
    tenant: (id: string) => `tenant:${id}`,
    refreshToken: (id: string) => `rt:${id}`,
    otpAttempts: (id: string) => `otp:${id}`,
    patientSearch: (tid: string, q: string) => `search:${tid}:${q}`,
    dashboardStats: (tid: string, d: string) => `stats:${tid}:${d}`,
  },
}));
