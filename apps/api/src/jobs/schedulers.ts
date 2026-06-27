// In-process job schedulers — replaces BullMQ + Redis queues
import { logger } from '../config/logger.js';
import { prisma } from '@vaidyadesk/database';
import { emailService } from '../shared/utils/email.js';
import { addDays } from '../shared/utils/helpers.js';

// ── Job types ─────────────────────────────────────────────────
interface AppointmentReminderJobData {
  appointmentId: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  doctorName: string;
  date: string;
  time: string;
  clinicName: string;
}

interface FollowUpReminderJobData {
  patientId: string;
  prescriptionId: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  followUpDate: string;
  clinicName: string;
}

// ── Cleanup tasks (run directly) ──────────────────────────────
async function cleanExpiredSessions(): Promise<void> {
  try {
    const { authRepository } = await import('../modules/auth/auth.repository.js');
    const count = await authRepository.cleanExpiredSessions();
    logger.info(`Cleaned ${count} expired sessions`);
  } catch (err) {
    logger.error('Failed to clean expired sessions:', err);
  }
}

async function cleanExpiredOtps(): Promise<void> {
  try {
    const { authRepository } = await import('../modules/auth/auth.repository.js');
    await authRepository.cleanExpiredOtps();
    logger.info('Cleaned expired OTPs');
  } catch (err) {
    logger.error('Failed to clean expired OTPs:', err);
  }
}

async function checkSubscriptionExpiry(): Promise<void> {
  try {
    const expiringIn3Days = addDays(new Date(), 3);
    const expiringSoon = await prisma.subscription.findMany({
      where: {
        status: { in: ['TRIAL', 'ACTIVE'] },
        endDate: { lte: expiringIn3Days, gte: new Date() },
      },
      include: { tenant: true, plan: true },
    });

    for (const sub of expiringSoon) {
      const renewUrl = `${process.env['FRONTEND_URL']}/settings/subscription`;
      const template = emailService.templates.subscriptionExpiry(
        sub.tenant.name,
        sub.endDate.toLocaleDateString('en-IN'),
        renewUrl
      );

      try {
        await emailService.sendMail({
          to: sub.tenant.email,
          subject: template.subject,
          html: template.html,
        });
      } catch (emailErr) {
        logger.error(`Failed to send expiry email for tenant ${sub.tenantId}:`, emailErr);
      }
    }

    logger.info(`Processed ${expiringSoon.length} subscription expiry reminders`);
  } catch (err) {
    logger.error('Failed to check subscription expiry:', err);
  }
}

async function updateAnalyticsSnapshots(): Promise<void> {
  try {
    const tenants = await prisma.tenant.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true },
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (const tenant of tenants) {
      const [totalPatients, todayAppts, completedAppts, todayPrescriptions] = await Promise.all([
        prisma.patient.count({ where: { tenantId: tenant.id, deletedAt: null } }),
        prisma.appointment.count({ where: { tenantId: tenant.id, appointmentDate: { gte: today }, deletedAt: null } }),
        prisma.appointment.count({ where: { tenantId: tenant.id, status: 'COMPLETED', appointmentDate: { gte: today }, deletedAt: null } }),
        prisma.prescription.count({ where: { tenantId: tenant.id, date: { gte: today }, deletedAt: null } }),
      ]);

      await prisma.analyticsSnapshot.upsert({
        where: { tenantId_date: { tenantId: tenant.id, date: today } },
        update: { totalPatients, totalAppointments: todayAppts, completedAppts, totalPrescriptions: todayPrescriptions },
        create: {
          tenantId: tenant.id, date: today,
          totalPatients, totalAppointments: todayAppts,
          completedAppts, totalPrescriptions: todayPrescriptions,
        },
      });
    }
    logger.info(`Updated analytics snapshots for ${tenants.length} tenants`);
  } catch (err) {
    logger.error('Failed to update analytics snapshots:', err);
  }
}

// ── Interval-based workers ────────────────────────────────────
const intervals: NodeJS.Timeout[] = [];

export function startNotificationWorker(): void {
  logger.info('Notification worker ready (in-process, direct email sending)');
}

export function startReminderWorker(): void {
  logger.info('Reminder worker ready (in-process, direct email sending)');
}

export function startCleanupWorker(): void {
  logger.info('Cleanup worker ready (in-process, interval-based)');
}

// ── Schedule recurring jobs via setInterval ───────────────────
export async function scheduleRecurringJobs(): Promise<void> {
  // Clean expired sessions every 24 hours
  intervals.push(setInterval(cleanExpiredSessions, 24 * 60 * 60 * 1000));

  // Clean expired OTPs every 24 hours (offset by 30 min)
  setTimeout(() => {
    intervals.push(setInterval(cleanExpiredOtps, 24 * 60 * 60 * 1000));
  }, 30 * 60 * 1000);

  // Check subscription expiry every 24 hours
  setTimeout(() => {
    intervals.push(setInterval(checkSubscriptionExpiry, 24 * 60 * 60 * 1000));
  }, 60 * 60 * 1000);

  // Update analytics snapshots every 24 hours
  setTimeout(() => {
    intervals.push(setInterval(updateAnalyticsSnapshots, 24 * 60 * 60 * 1000));
  }, 90 * 60 * 1000);

  // Run initial cleanup on startup (after 30 seconds to let DB warm up)
  setTimeout(async () => {
    await cleanExpiredSessions();
    await cleanExpiredOtps();
  }, 30_000);

  logger.info('✅ Recurring jobs scheduled (in-process intervals)');
}

// ── Helper: Send appointment reminder directly ────────────────
export async function queueAppointmentReminder(data: AppointmentReminderJobData, _delayMs: number): Promise<void> {
  // For delayed sends, use setTimeout; for immediate, send now
  const send = async () => {
    try {
      if (data.patientEmail) {
        const template = emailService.templates.appointmentReminder(
          data.patientName,
          data.doctorName,
          data.date,
          data.time
        );
        await emailService.sendMail({
          to: data.patientEmail,
          subject: template.subject,
          html: template.html,
        });
      }
      await prisma.appointment.update({
        where: { id: data.appointmentId },
        data: { reminderSentAt: new Date() },
      }).catch(() => null);

      logger.info(`Appointment reminder sent for ${data.appointmentId}`);
    } catch (err) {
      logger.error(`Failed to send appointment reminder:`, err);
    }
  };

  if (_delayMs > 0) {
    setTimeout(send, _delayMs);
  } else {
    await send();
  }
}

// ── Helper: Send follow-up reminder directly ──────────────────
export async function queueFollowUpReminder(data: FollowUpReminderJobData, _delayMs: number): Promise<void> {
  const send = async () => {
    try {
      if (data.patientEmail) {
        await emailService.sendMail({
          to: data.patientEmail,
          subject: `Follow-up Reminder — ${data.clinicName}`,
          html: `<p>Dear ${data.patientName}, your follow-up is scheduled for ${data.followUpDate}. Please visit ${data.clinicName}.</p>`,
        });
      }
      logger.info(`Follow-up reminder sent for patient ${data.patientId}`);
    } catch (err) {
      logger.error(`Failed to send follow-up reminder:`, err);
    }
  };

  if (_delayMs > 0) {
    setTimeout(send, _delayMs);
  } else {
    await send();
  }
}

// Cleanup intervals on shutdown
export function stopAllSchedulers(): void {
  for (const interval of intervals) {
    clearInterval(interval);
  }
  intervals.length = 0;
  logger.info('All schedulers stopped');
}
