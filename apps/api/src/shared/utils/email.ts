import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

interface MailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    pool: true,
    maxConnections: 5,
  });
  return transporter;
}

async function sendMail(opts: MailOptions): Promise<boolean> {
  logger.info(`[Email bypassed] To: ${opts.to} | Subject: ${opts.subject}`);
  const otpMatch = opts.html.match(/class="otp-code">(\d+)<\/div>/);
  if (otpMatch && otpMatch[1]) {
    logger.info(`👉 [Email OTP code]: ${otpMatch[1]}`);
  }
  return true;
}

export function isEmailConfigured(): boolean {
  return false;
}

// ── Email Templates ───────────────────────────────────────────
const baseTemplate = (content: string, title: string) => `
<!DOCTYPE html><html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;margin:0;padding:0;background:#f4f4f5}
  .wrapper{max-width:560px;margin:40px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)}
  .header{background:#16a34a;padding:28px 32px;text-align:center}
  .header h1{color:#fff;margin:0;font-size:22px;font-weight:600}
  .header p{color:#bbf7d0;margin:6px 0 0;font-size:13px}
  .body{padding:32px}
  .body p{color:#374151;line-height:1.7;margin:0 0 16px;font-size:15px}
  .otp-box{background:#f0fdf4;border:2px solid #16a34a;border-radius:8px;padding:20px;text-align:center;margin:24px 0}
  .otp-code{font-size:36px;font-weight:700;color:#16a34a;letter-spacing:10px}
  .otp-expiry{color:#6b7280;font-size:13px;margin-top:8px}
  .btn{display:inline-block;background:#16a34a;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;font-size:15px;margin:8px 0}
  .footer{background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb}
  .footer p{color:#9ca3af;font-size:12px;margin:0}
</style></head><body>
<div class="wrapper">
  <div class="header"><h1>VaidyaDesk</h1><p>Clinic Management for AYUSH Doctors</p></div>
  <div class="body">${content}</div>
  <div class="footer"><p>© ${new Date().getFullYear()} VaidyaDesk · vaidyadesk.in</p><p style="margin-top:4px">This is an automated email. Please do not reply.</p></div>
</div></body></html>`;

export const emailTemplates = {
  otpVerification: (otp: string, name: string) => ({
    subject: `${otp} — Email Verification | VaidyaDesk`,
    html: baseTemplate(`
      <p>Dear ${name},</p>
      <p>Use the OTP below to verify your email address. It is valid for <strong>10 minutes</strong>.</p>
      <div class="otp-box">
        <div class="otp-code">${otp}</div>
        <div class="otp-expiry">Expires in 10 minutes · Do not share with anyone</div>
      </div>
      <p>If you did not request this, please ignore this email.</p>`, 'Email Verification'),
  }),

  passwordReset: (otp: string, name: string) => ({
    subject: `Reset Password OTP — VaidyaDesk`,
    html: baseTemplate(`
      <p>Dear ${name},</p>
      <p>You requested to reset your password. Use the OTP below. It expires in <strong>10 minutes</strong>.</p>
      <div class="otp-box">
        <div class="otp-code">${otp}</div>
        <div class="otp-expiry">Expires in 10 minutes</div>
      </div>
      <p>If you did not request this, your account is safe — no changes were made.</p>`, 'Reset Password'),
  }),

  welcomeClinic: (clinicName: string, adminName: string, loginUrl: string) => ({
    subject: `Welcome to VaidyaDesk, ${clinicName}!`,
    html: baseTemplate(`
      <p>Dear Dr. ${adminName},</p>
      <p>Welcome to <strong>VaidyaDesk</strong> — your digital clinic assistant!</p>
      <p>Your clinic <strong>${clinicName}</strong> is now set up. You have <strong>30 days free trial</strong> to explore all features.</p>
      <p style="margin-top:24px">
        <a href="${loginUrl}" class="btn">Start Using VaidyaDesk →</a>
      </p>
      <p style="color:#6b7280;font-size:13px;margin-top:24px">Need help? Reply to this email or contact support.</p>`, 'Welcome'),
  }),

  appointmentReminder: (patientName: string, doctorName: string, date: string, time: string) => ({
    subject: `Appointment Reminder — ${date} at ${time}`,
    html: baseTemplate(`
      <p>Dear ${patientName},</p>
      <p>This is a reminder for your appointment:</p>
      <div class="otp-box" style="text-align:left">
        <p style="margin:0"><strong>Doctor:</strong> Dr. ${doctorName}</p>
        <p style="margin:8px 0 0"><strong>Date:</strong> ${date}</p>
        <p style="margin:8px 0 0"><strong>Time:</strong> ${time}</p>
      </div>
      <p>Please arrive 10 minutes early. Carry any previous prescriptions or reports.</p>`, 'Appointment Reminder'),
  }),

  subscriptionExpiry: (clinicName: string, expiryDate: string, renewUrl: string) => ({
    subject: `Subscription Expiring Soon — VaidyaDesk`,
    html: baseTemplate(`
      <p>Dear ${clinicName} Team,</p>
      <p>Your VaidyaDesk subscription expires on <strong>${expiryDate}</strong>.</p>
      <p>Renew now to avoid interruption to patient records and prescriptions.</p>
      <p><a href="${renewUrl}" class="btn">Renew Subscription →</a></p>`, 'Subscription Expiry'),
  }),
};

export const emailService = { sendMail, templates: emailTemplates, isEmailConfigured };
