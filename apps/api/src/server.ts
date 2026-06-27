import 'express-async-errors';
import express from 'express';
import { createServer } from 'http';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import { logger, httpLogStream } from './config/logger.js';

import { prisma } from '@vaidyadesk/database';
import { globalRateLimit } from './middleware/rateLimiter.js';
import { sanitizeInput } from './middleware/validate.js';
import { auditLog } from './middleware/auditLog.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { initializeSocket } from './sockets/socket.server.js';
import { startNotificationWorker, startReminderWorker, startCleanupWorker, scheduleRecurringJobs } from './jobs/schedulers.js';
import { authRouter }         from './modules/auth/auth.routes.js';
import { patientRouter }      from './modules/patient/patient.module.js';
import { appointmentRouter }  from './modules/appointment/appointment.module.js';
import { prescriptionRouter } from './modules/prescription/prescription.module.js';
import { analyticsRouter }    from './modules/analytics/analytics.module.js';
import { inventoryRouter }    from './modules/inventory/inventory.module.js';
import { clinicRouter }       from './modules/clinic/clinic.module.js';
import { subscriptionRouter } from './modules/subscription/subscription.module.js';
import { superAdminRouter }   from './modules/superadmin/superadmin.module.js';

async function bootstrap() {
  logger.info('Starting VaidyaDesk API...');
  await prisma.$connect();



  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false }));
  app.use(cors({ origin: env.CORS_ORIGINS.split(',').map(s => s.trim()), credentials: true, methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'] }));
  app.use(compression());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(cookieParser());
  app.use(morgan('combined', { stream: httpLogStream }));
  app.use(globalRateLimit);
  app.use(sanitizeInput);
  app.use(auditLog);
  app.set('trust proxy', 1);

  app.get('/health', async (_req, res) => {
    try { await prisma.$queryRaw`SELECT 1`; res.json({ status: 'ok', timestamp: new Date().toISOString() }); }
    catch { res.status(503).json({ status: 'error' }); }
  });

  const base = `/api/${env.API_VERSION}`;
  app.use(`${base}/auth`,          authRouter);
  app.use(`${base}/patients`,      patientRouter);
  app.use(`${base}/appointments`,  appointmentRouter);
  app.use(`${base}/prescriptions`, prescriptionRouter);
  app.use(`${base}/analytics`,     analyticsRouter);
  app.use(`${base}/inventory`,     inventoryRouter);
  app.use(`${base}/clinic`,        clinicRouter);
  app.use(`${base}/subscription`,  subscriptionRouter);
  app.use(`${base}/admin`,         superAdminRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  const httpServer = createServer(app);
  initializeSocket(httpServer);

  if (env.NODE_ENV !== 'test') {
    startNotificationWorker(); startReminderWorker(); startCleanupWorker();
    await scheduleRecurringJobs();
  }

  httpServer.listen(env.PORT, () => logger.info(`API running on port ${env.PORT}`));

  const shutdown = async (sig: string) => {
    logger.info(`${sig} received`);
    httpServer.close(async () => { await prisma.$disconnect(); process.exit(0); });
    setTimeout(() => process.exit(1), 15000);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));
  process.on('uncaughtException', err => { logger.error('Uncaught:', err); shutdown('error'); });
}

bootstrap().catch(err => { logger.error('Failed:', err); process.exit(1); });
