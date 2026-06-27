import request from 'supertest';
import express from 'express';
import { prisma } from '@vaidyadesk/database';
import { authRouter } from '../../../src/modules/auth/auth.routes.js';
import { errorHandler, notFoundHandler } from '../../../src/middleware/errorHandler.js';
import { sanitizeInput } from '../../../src/middleware/validate.js';

// Build a minimal test app
function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(sanitizeInput);
  app.use('/api/v1/auth', authRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('Auth Integration Tests', () => {
  const app = buildApp();
  let createdUserId: string;
  let tenantId: string;

  const testUser = {
    firstName: 'Test', lastName: 'Doctor',
    email: `test-${Date.now()}@integration.com`,
    phone: '9988776655',
    password: 'TestPass@123',
    clinicName: `Test Clinic ${Date.now()}`,
    clinicType: 'HOMEOPATHY',
    city: 'Anand', state: 'Gujarat', pincode: '388001',
  };

  afterAll(async () => {
    // Cleanup test data
    if (createdUserId) {
      await prisma.user.deleteMany({ where: { email: testUser.email } });
    }
    if (tenantId) {
      await prisma.subscription.deleteMany({ where: { tenantId } });
      await prisma.tenant.deleteMany({ where: { id: tenantId } });
    }
    await prisma.$disconnect();
  });

  // ── POST /signup ────────────────────────────────────────────
  describe('POST /api/v1/auth/signup', () => {
    it('should register a new clinic and doctor', async () => {
      const res = await request(app)
        .post('/api/v1/auth/signup')
        .send(testUser)
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe(testUser.email);
      expect(res.body.data.clinicId).toBeDefined();

      createdUserId = res.body.data.userId;
      tenantId = res.body.data.clinicId;
    });

    it('should reject duplicate email', async () => {
      const res = await request(app)
        .post('/api/v1/auth/signup')
        .send(testUser)
        .expect(409);

      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('CONFLICT');
    });

    it('should reject invalid email', async () => {
      const res = await request(app)
        .post('/api/v1/auth/signup')
        .send({ ...testUser, email: 'not-an-email' })
        .expect(400);

      expect(res.body.success).toBe(false);
    });

    it('should reject weak password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/signup')
        .send({ ...testUser, email: 'new@test.com', password: '123456' })
        .expect(400);

      expect(res.body.success).toBe(false);
    });

    it('should reject invalid phone', async () => {
      const res = await request(app)
        .post('/api/v1/auth/signup')
        .send({ ...testUser, email: 'new2@test.com', phone: '1234567890' })
        .expect(400);

      expect(res.body.success).toBe(false);
    });
  });

  // ── POST /login ─────────────────────────────────────────────
  describe('POST /api/v1/auth/login', () => {
    it('should reject login if email not verified', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: testUser.password })
        .expect(403);

      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('EMAIL_NOT_VERIFIED');
    });

    it('should reject wrong password', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: 'WrongPass@123' })
        .expect(401);

      expect(res.body.success).toBe(false);
    });

    it('should reject non-existent user', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@test.com', password: 'Anything@123' })
        .expect(401);

      expect(res.body.success).toBe(false);
    });
  });

  // ── POST /forgot-password ───────────────────────────────────
  describe('POST /api/v1/auth/forgot-password', () => {
    it('should return 200 even for non-existent email (no enumeration)', async () => {
      const res = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'nobody@nowhere.com' })
        .expect(200);

      expect(res.body.success).toBe(true);
    });

    it('should reject invalid email format', async () => {
      const res = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'not-email' })
        .expect(400);

      expect(res.body.success).toBe(false);
    });
  });

  // ── POST /refresh ───────────────────────────────────────────
  describe('POST /api/v1/auth/refresh', () => {
    it('should reject request with no refresh token', async () => {
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .send({})
        .expect(401);

      expect(res.body.success).toBe(false);
    });

    it('should reject invalid refresh token', async () => {
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: 'invalid.token.here' })
        .expect(401);

      expect(res.body.success).toBe(false);
    });
  });
});
