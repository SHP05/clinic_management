import request from 'supertest';
import express from 'express';
import { prisma } from '@vaidyadesk/database';
import { prescriptionRouter } from '../../../src/modules/prescription/prescription.module.js';
import { errorHandler, notFoundHandler } from '../../../src/middleware/errorHandler.js';
import { sanitizeInput } from '../../../src/middleware/validate.js';
import { signAccessToken } from '../../../src/shared/utils/jwt.js';
import { UserRole } from '@prisma/client';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(sanitizeInput);
  app.use('/api/v1/prescriptions', prescriptionRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('Prescription Integration Tests', () => {
  const app = buildApp();
  let doctorToken: string;
  let tenantId: string;
  let patientId: string;
  let prescriptionId: string;

  beforeAll(async () => {
    const tenant = await prisma.tenant.create({
      data: {
        name: 'Rx Test Clinic',
        slug: `rx-test-${Date.now()}`,
        phone: '9900112233',
        email: `rx-${Date.now()}@test.com`,
      },
    });
    tenantId = tenant.id;

    const plan = await prisma.subscriptionPlan.findFirst({ where: { name: 'tier3' } });
    if (plan) {
      const endDate = new Date(Date.now() + 30 * 86400000);
      await prisma.subscription.create({
        data: { tenantId, planId: plan.id, status: 'ACTIVE', startDate: new Date(), endDate, currentPeriodStart: new Date(), currentPeriodEnd: endDate },
      });
    }

    const doctor = await prisma.user.create({
      data: {
        tenantId, email: `rxdoctor-${Date.now()}@test.com`,
        passwordHash: 'hashed', role: UserRole.DOCTOR,
        firstName: 'Rx', lastName: 'Doctor', isEmailVerified: true,
      },
    });

    const patient = await prisma.patient.create({
      data: {
        tenantId, uhid: `TST-${Date.now()}-0001`,
        firstName: 'Test', lastName: 'Patient',
        gender: 'MALE', createdById: doctor.id,
      },
    });
    patientId = patient.id;

    const { token } = signAccessToken(doctor.id, doctor.role, tenantId);
    doctorToken = token;
  });

  afterAll(async () => {
    await prisma.prescriptionMedicine.deleteMany({ where: { prescription: { tenantId } } });
    await prisma.prescription.deleteMany({ where: { tenantId } });
    await prisma.patient.deleteMany({ where: { tenantId } });
    await prisma.subscription.deleteMany({ where: { tenantId } });
    await prisma.user.deleteMany({ where: { tenantId } });
    await prisma.tenant.deleteMany({ where: { id: tenantId } });
    await prisma.$disconnect();
  });

  // ── GET /prescriptions/repertory/chapters ───────────────────
  describe('GET /api/v1/prescriptions/repertory/chapters', () => {
    it('should return repertory chapters', async () => {
      const res = await request(app)
        .get('/api/v1/prescriptions/repertory/chapters')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });

  // ── GET /prescriptions/medicines/search ─────────────────────
  describe('GET /api/v1/prescriptions/medicines/search', () => {
    it('should search medicines by name', async () => {
      const res = await request(app)
        .get('/api/v1/prescriptions/medicines/search?q=Nux')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should require search query', async () => {
      await request(app)
        .get('/api/v1/prescriptions/medicines/search')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(400);
    });
  });

  // ── POST /prescriptions ─────────────────────────────────────
  describe('POST /api/v1/prescriptions', () => {
    it('should create a new prescription draft', async () => {
      const res = await request(app)
        .post('/api/v1/prescriptions')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          patientId,
          chiefComplaints: ['Headache', 'Acidity'],
          symptoms: ['Burning sensation', 'Restlessness'],
          diagnosis: 'Chronic gastritis with headache',
          medicines: [
            {
              medicineName: 'Nux Vomica',
              potency: '30C',
              form: 'Globules',
              dose: '5 pills',
              frequency: 'TWICE_DAILY',
              route: 'ORAL',
              duration: 7,
              instructions: '15 min before food',
              isOptional: false,
              sortOrder: 0,
            },
          ],
          advice: 'Avoid spicy food. Sleep by 10 PM.',
          followUpDate: new Date(Date.now() + 7 * 86400000).toISOString(),
          status: 'DRAFT',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.prescriptionNo).toBeDefined();
      expect(res.body.data.medicines).toHaveLength(1);
      expect(res.body.data.status).toBe('DRAFT');
      prescriptionId = res.body.data.id;
    });

    it('should reject prescription without patientId', async () => {
      const res = await request(app)
        .post('/api/v1/prescriptions')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ chiefComplaints: ['Cough'], medicines: [] })
        .expect(400);

      expect(res.body.success).toBe(false);
    });

    it('should reject unauthenticated requests', async () => {
      await request(app)
        .post('/api/v1/prescriptions')
        .send({ patientId, medicines: [] })
        .expect(401);
    });
  });

  // ── GET /prescriptions ──────────────────────────────────────
  describe('GET /api/v1/prescriptions', () => {
    it('should list prescriptions', async () => {
      const res = await request(app)
        .get('/api/v1/prescriptions')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.meta).toBeDefined();
    });

    it('should filter by patientId', async () => {
      const res = await request(app)
        .get(`/api/v1/prescriptions?patientId=${patientId}`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);

      expect(res.body.data.every((p: { patientId: string }) => p.patientId === patientId)).toBe(true);
    });
  });

  // ── GET /prescriptions/:id ──────────────────────────────────
  describe('GET /api/v1/prescriptions/:id', () => {
    it('should get prescription with full details', async () => {
      const res = await request(app)
        .get(`/api/v1/prescriptions/${prescriptionId}`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);

      expect(res.body.data.id).toBe(prescriptionId);
      expect(res.body.data.patient).toBeDefined();
      expect(res.body.data.doctor).toBeDefined();
      expect(res.body.data.medicines).toHaveLength(1);
    });
  });

  // ── PUT /prescriptions/:id ──────────────────────────────────
  describe('PUT /api/v1/prescriptions/:id', () => {
    it('should update and finalize prescription', async () => {
      const res = await request(app)
        .put(`/api/v1/prescriptions/${prescriptionId}`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ status: 'FINALIZED', advice: 'Updated advice', medicines: [] })
        .expect(200);

      expect(res.body.data.status).toBe('FINALIZED');
    });
  });

  // ── POST /prescriptions/:id/repeat ─────────────────────────
  describe('POST /api/v1/prescriptions/:id/repeat', () => {
    it('should repeat a prescription', async () => {
      const res = await request(app)
        .post(`/api/v1/prescriptions/${prescriptionId}/repeat`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(201);

      expect(res.body.data.status).toBe('DRAFT');
      expect(res.body.data.id).not.toBe(prescriptionId);
    });
  });

  // ── POST /prescriptions/repertory/repertorize ───────────────
  describe('POST /api/v1/prescriptions/repertory/repertorize', () => {
    it('should return repertorization results', async () => {
      const chapters = await prisma.repertoryChapter.findFirst();
      const rubric = await prisma.repertoryRubric.findFirst({
        where: chapters ? { chapterId: chapters.id } : {},
      });

      if (!rubric) { console.log('No rubrics in DB, skipping'); return; }

      const res = await request(app)
        .post('/api/v1/prescriptions/repertory/repertorize')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ rubricIds: [rubric.id] })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });
  });
});
