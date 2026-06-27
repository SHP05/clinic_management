import request from 'supertest';
import express from 'express';
import { prisma } from '@vaidyadesk/database';
import { patientRouter } from '../../../src/modules/patient/patient.module.js';
import { errorHandler, notFoundHandler } from '../../../src/middleware/errorHandler.js';
import { sanitizeInput } from '../../../src/middleware/validate.js';
import { signAccessToken } from '../../../src/shared/utils/jwt.js';
import { UserRole } from '@prisma/client';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(sanitizeInput);
  app.use('/api/v1/patients', patientRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('Patient Integration Tests', () => {
  const app = buildApp();
  let doctorToken: string;
  let tenantId: string;
  let doctorId: string;
  let createdPatientId: string;

  beforeAll(async () => {
    // Create a test tenant + doctor
    const tenant = await prisma.tenant.create({
      data: {
        name: 'Integration Test Clinic',
        slug: `test-clinic-${Date.now()}`,
        phone: '9988776600',
        email: `clinic-${Date.now()}@test.com`,
      },
    });
    tenantId = tenant.id;

    const plan = await prisma.subscriptionPlan.findFirst({ where: { name: 'tier3' } });
    if (plan) {
      const endDate = new Date(Date.now() + 30 * 86400000);
      await prisma.subscription.create({
        data: {
          tenantId, planId: plan.id, status: 'ACTIVE',
          startDate: new Date(), endDate,
          currentPeriodStart: new Date(), currentPeriodEnd: endDate,
        },
      });
    }

    const doctor = await prisma.user.create({
      data: {
        tenantId, email: `doctor-${Date.now()}@test.com`,
        passwordHash: 'hashed', role: UserRole.CLINIC_ADMIN,
        firstName: 'Test', lastName: 'Doctor', isEmailVerified: true,
      },
    });
    doctorId = doctor.id;

    const { token } = signAccessToken(doctor.id, doctor.role, tenantId);
    doctorToken = token;
  });

  afterAll(async () => {
    if (createdPatientId) await prisma.patient.deleteMany({ where: { tenantId } });
    await prisma.subscription.deleteMany({ where: { tenantId } });
    await prisma.user.deleteMany({ where: { tenantId } });
    await prisma.tenant.deleteMany({ where: { id: tenantId } });
    await prisma.$disconnect();
  });

  // ── POST /patients ──────────────────────────────────────────
  describe('POST /api/v1/patients', () => {
    it('should create a new patient', async () => {
      const res = await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ firstName: 'Ramesh', lastName: 'Patel', gender: 'MALE', phone: '9876543210', city: 'Anand' })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.uhid).toBeDefined();
      expect(res.body.data.firstName).toBe('Ramesh');
      createdPatientId = res.body.data.id;
    });

    it('should reject without auth token', async () => {
      await request(app)
        .post('/api/v1/patients')
        .send({ firstName: 'Test', lastName: 'Patient', gender: 'MALE' })
        .expect(401);
    });

    it('should reject missing required fields', async () => {
      const res = await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ firstName: 'Only' }) // missing lastName, gender
        .expect(400);

      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  // ── GET /patients ───────────────────────────────────────────
  describe('GET /api/v1/patients', () => {
    it('should list patients with pagination', async () => {
      const res = await request(app)
        .get('/api/v1/patients')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.meta).toBeDefined();
      expect(res.body.meta.total).toBeGreaterThanOrEqual(1);
    });

    it('should search patients by name', async () => {
      const res = await request(app)
        .get('/api/v1/patients?search=Ramesh')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);

      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].firstName).toBe('Ramesh');
    });
  });

  // ── GET /patients/:id ───────────────────────────────────────
  describe('GET /api/v1/patients/:id', () => {
    it('should get patient by id', async () => {
      const res = await request(app)
        .get(`/api/v1/patients/${createdPatientId}`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);

      expect(res.body.data.id).toBe(createdPatientId);
      expect(res.body.data.allergies).toBeDefined();
    });

    it('should return 404 for non-existent patient', async () => {
      await request(app)
        .get('/api/v1/patients/clxxxxxxxxxxxxxxxxxxxxxxxxx')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(404);
    });
  });

  // ── PUT /patients/:id ───────────────────────────────────────
  describe('PUT /api/v1/patients/:id', () => {
    it('should update a patient', async () => {
      const res = await request(app)
        .put(`/api/v1/patients/${createdPatientId}`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ city: 'Surat', occupation: 'Farmer' })
        .expect(200);

      expect(res.body.data.city).toBe('Surat');
    });
  });

  // ── POST /patients/:id/vitals ───────────────────────────────
  describe('POST /api/v1/patients/:id/vitals', () => {
    it('should record vital signs', async () => {
      const res = await request(app)
        .post(`/api/v1/patients/${createdPatientId}/vitals`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ bloodPressureSystolic: 120, bloodPressureDiastolic: 80, pulseRate: 72, temperature: 98.6, weight: 70 })
        .expect(201);

      expect(res.body.data.bloodPressureSystolic).toBe(120);
    });
  });
});
