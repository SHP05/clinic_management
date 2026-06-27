import { UserRole } from '@prisma/client';
import { authRepository } from './auth.repository.js';
import { clinicRepository } from '../clinic/clinic.repository.js';
import { generateTokenPair, verifyRefreshToken, getRefreshTokenExpiry } from '../../shared/utils/jwt.js';
import {
  hashPassword, comparePassword, generateOtp,
  getOtpExpiry, generateUniqueSlug,
} from '../../shared/utils/helpers.js';
import { emailService } from '../../shared/utils/email.js';
import { cache, cacheKeys } from '../../config/cache.js';
import {
  UnauthorizedError, ConflictError, NotFoundError,
  ValidationError, ForbiddenError,
} from '../../shared/types/errors.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import type {
  SignupInput, LoginInput, VerifyEmailInput,
  ForgotPasswordInput, ResetPasswordInput,
  ChangePasswordInput, UpdateProfileInput,
} from './auth.validators.js';

const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 30;

export class AuthService {
  // ── Signup ────────────────────────────────────────────────────
  async signup(input: SignupInput, ip?: string) {
    // Check email not already used globally
    const existing = await authRepository.findUserByEmail(input.email, null);
    // Also check within any tenant
    const existingInTenant = await authRepository.findUserByEmail(input.email);
    if (existing || existingInTenant) {
      throw new ConflictError('An account with this email already exists.');
    }

    // Create the clinic (tenant) first
    const slug = await generateUniqueSlug(
      input.clinicName,
      (s) => clinicRepository.slugExists(s)
    );

    const tenant = await clinicRepository.create({
      name: input.clinicName,
      slug,
      type: input.clinicType as never,
      phone: input.phone,
      email: input.email,
      city: input.city,
      state: input.state,
      pincode: input.pincode,
    });

    // Assign default trial plan
    const defaultPlan = await clinicRepository.getDefaultPlan();
    if (defaultPlan) {
      await clinicRepository.assignSubscription(tenant.id, defaultPlan.id, defaultPlan.trialDays);
    }

    // Create clinic admin user
    const passwordHash = await hashPassword(input.password);
    const user = await authRepository.createUser({
      email: input.email,
      phone: input.phone,
      passwordHash,
      role: UserRole.CLINIC_ADMIN,
      firstName: input.firstName,
      lastName: input.lastName,
      tenant: { connect: { id: tenant.id } },
    });

    if (env.ENABLE_EMAIL && emailService.isEmailConfigured()) {
      // Send OTP for email verification
      try {
        await this.sendEmailOtp(user.id, user.email, user.firstName, 'EMAIL_VERIFY');
      } catch (err) {
        logger.warn(`Failed to send verification email to ${user.email}, continuing signup:`, err);
      }
    } else {
      // Auto-verify email when email service is disabled or unconfigured
      await authRepository.markEmailVerified(user.id);
      logger.info(`Email disabled or unconfigured — auto-verified user ${user.email}`);
    }

    logger.info(`New clinic signup: ${tenant.name} (${user.email}) from IP: ${ip}`);

    return {
      userId: user.id,
      email: user.email,
      clinicId: tenant.id,
      clinicSlug: tenant.slug,
      message: (env.ENABLE_EMAIL && emailService.isEmailConfigured())
        ? 'Account created. Please verify your email with the OTP sent.'
        : 'Account created successfully. You can now login.',
    };
  }

  // ── Login ─────────────────────────────────────────────────────
  async login(input: LoginInput, deviceInfo?: string, ip?: string) {
    const user = await authRepository.findUserByEmail(input.email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    // Account lock check
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutesLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenError(
        `Account locked due to multiple failed attempts. Try again in ${minutesLeft} minutes.`
      );
    }

    if (!user.isActive) {
      throw new ForbiddenError('Your account has been deactivated. Contact support.');
    }

    const isPasswordValid = await comparePassword(input.password, user.passwordHash);
    if (!isPasswordValid) {
      const attempts = await authRepository.incrementFailedLogin(user.id);
      if (attempts >= MAX_LOGIN_ATTEMPTS) {
        const lockUntil = new Date(Date.now() + LOCK_DURATION_MINUTES * 60 * 1000);
        await authRepository.lockAccount(user.id, lockUntil);
        throw new ForbiddenError(
          `Too many failed attempts. Account locked for ${LOCK_DURATION_MINUTES} minutes.`
        );
      }
      throw new UnauthorizedError(
        `Invalid email or password. ${MAX_LOGIN_ATTEMPTS - attempts} attempts remaining.`
      );
    }

    if (!user.isEmailVerified) {
      if (!env.ENABLE_EMAIL || !emailService.isEmailConfigured()) {
        // Email is disabled or unconfigured — auto-verify and continue login
        await authRepository.markEmailVerified(user.id);
        logger.info(`Email disabled or unconfigured — auto-verified user ${user.email} during login`);
      } else {
        // Resend OTP and ask to verify
        try {
          await this.sendEmailOtp(user.id, user.email, user.firstName, 'EMAIL_VERIFY');
        } catch (err) {
          logger.warn(`Failed to resend verification OTP to ${user.email}:`, err);
        }
        throw new ForbiddenError(
          'EMAIL_NOT_VERIFIED: Please verify your email. A new OTP has been sent.'
        );
      }
    }

    // Generate tokens and create session
    const tokens = generateTokenPair(user.id, user.role, user.tenantId);
    await authRepository.createSession({
      user: { connect: { id: user.id } },
      refreshToken: tokens.refreshToken,
      deviceInfo,
      ipAddress: ip,
      expiresAt: getRefreshTokenExpiry(),
    });

    await authRepository.incrementLoginCount(user.id, ip);

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.accessExpiresIn,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        tenantId: user.tenantId,
        isEmailVerified: user.isEmailVerified,
      },
    };
  }

  // ── Refresh Token ─────────────────────────────────────────────
  async refreshToken(token: string, deviceInfo?: string, ip?: string) {
    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token. Please login again.');
    }

    const session = await authRepository.findSession(token);
    if (!session || !session.isActive) {
      throw new UnauthorizedError('Session expired or revoked. Please login again.');
    }

    if (session.expiresAt < new Date()) {
      await authRepository.revokeSession(session.id);
      throw new UnauthorizedError('Session expired. Please login again.');
    }

    const user = await authRepository.findUserById(payload.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('User not found or inactive.');
    }

    // Rotate: revoke old session, create new
    await authRepository.revokeSession(session.id);
    const tokens = generateTokenPair(user.id, user.role, user.tenantId);
    await authRepository.createSession({
      user: { connect: { id: user.id } },
      refreshToken: tokens.refreshToken,
      deviceInfo: deviceInfo ?? session.deviceInfo,
      ipAddress: ip ?? session.ipAddress,
      expiresAt: getRefreshTokenExpiry(),
    });

    // Bust user cache
    await cache.del(cacheKeys.user(user.id));

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.accessExpiresIn,
    };
  }

  // ── Logout ────────────────────────────────────────────────────
  async logout(refreshToken: string, userId: string): Promise<void> {
    const session = await authRepository.findSession(refreshToken);
    if (session) {
      await authRepository.revokeSession(session.id);
    }
    await cache.del(cacheKeys.user(userId));
  }

  async logoutAll(userId: string): Promise<void> {
    await authRepository.revokeAllUserSessions(userId);
    await cache.del(cacheKeys.user(userId));
  }

  // ── Email OTP ─────────────────────────────────────────────────
  async sendEmailOtp(
    userId: string,
    email: string,
    name: string,
    purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET'
  ): Promise<void> {
    // Invalidate previous OTPs
    await authRepository.invalidateOldOtps(email, purpose);

    const otp = generateOtp(6);
    const expiresAt = getOtpExpiry(10);

    await authRepository.createOtp({
      user: userId ? { connect: { id: userId } } : undefined,
      identifier: email,
      otp: await hashPassword(otp), // store hashed OTP
      purpose,
      expiresAt,
    });

    // Send email
    const template =
      purpose === 'EMAIL_VERIFY'
        ? emailService.templates.otpVerification(otp, name)
        : emailService.templates.passwordReset(otp, name);

    await emailService.sendMail({ to: email, ...template });
  }

  // ── Verify Email ──────────────────────────────────────────────
  async verifyEmail(input: VerifyEmailInput): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
    const otpRecord = await authRepository.findValidOtp(input.email, 'EMAIL_VERIFY');
    if (!otpRecord) {
      throw new ValidationError('OTP is invalid or has expired. Request a new one.');
    }

    if (otpRecord.attempts >= otpRecord.maxAttempts) {
      throw new ValidationError('Too many incorrect attempts. Request a new OTP.');
    }

    const isValid = await comparePassword(input.otp, otpRecord.otp);
    if (!isValid) {
      await authRepository.incrementOtpAttempts(otpRecord.id);
      const remaining = otpRecord.maxAttempts - otpRecord.attempts - 1;
      throw new ValidationError(`Incorrect OTP. ${remaining} attempts remaining.`);
    }

    await authRepository.markOtpUsed(otpRecord.id);

    // Find and verify user
    const user = await authRepository.findUserByEmail(input.email);
    if (!user) throw new NotFoundError('User');

    await authRepository.markEmailVerified(user.id);

    // Auto-login after verification
    const tokens = generateTokenPair(user.id, user.role, user.tenantId);
    await authRepository.createSession({
      user: { connect: { id: user.id } },
      refreshToken: tokens.refreshToken,
      expiresAt: getRefreshTokenExpiry(),
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.accessExpiresIn,
    };
  }

  // ── Forgot Password ───────────────────────────────────────────
  async forgotPassword(input: ForgotPasswordInput): Promise<void> {
    const user = await authRepository.findUserByEmail(input.email);
    if (!user) {
      // Don't reveal whether email exists
      return;
    }
    try {
      await this.sendEmailOtp(user.id, user.email, user.firstName, 'PASSWORD_RESET');
    } catch (err) {
      logger.warn(`Failed to send password reset OTP to ${user.email}:`, err);
      // Don't throw — still return success to not reveal email existence
    }
  }

  // ── Reset Password ────────────────────────────────────────────
  async resetPassword(input: ResetPasswordInput): Promise<void> {
    const otpRecord = await authRepository.findValidOtp(input.email, 'PASSWORD_RESET');
    if (!otpRecord) {
      throw new ValidationError('OTP is invalid or has expired.');
    }

    if (otpRecord.attempts >= otpRecord.maxAttempts) {
      throw new ValidationError('Too many incorrect attempts. Request a new OTP.');
    }

    const isValid = await comparePassword(input.otp, otpRecord.otp);
    if (!isValid) {
      await authRepository.incrementOtpAttempts(otpRecord.id);
      throw new ValidationError('Incorrect OTP.');
    }

    await authRepository.markOtpUsed(otpRecord.id);

    const user = await authRepository.findUserByEmail(input.email);
    if (!user) throw new NotFoundError('User');

    const passwordHash = await hashPassword(input.newPassword);
    await authRepository.updateUser(user.id, { passwordHash });
    await authRepository.revokeAllUserSessions(user.id);
    await cache.del(cacheKeys.user(user.id));
  }

  // ── Change Password ───────────────────────────────────────────
  async changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const user = await authRepository.findUserById(userId);
    if (!user) throw new NotFoundError('User');

    const isCurrentValid = await comparePassword(input.currentPassword, user.passwordHash);
    if (!isCurrentValid) {
      throw new ValidationError('Current password is incorrect.');
    }

    const passwordHash = await hashPassword(input.newPassword);
    await authRepository.updateUser(userId, { passwordHash });
    await authRepository.revokeAllUserSessions(userId);
    await cache.del(cacheKeys.user(userId));
  }

  // ── Update Profile ────────────────────────────────────────────
  async updateProfile(userId: string, input: UpdateProfileInput) {
    const user = await authRepository.updateUser(userId, {
      ...(input.firstName && { firstName: input.firstName }),
      ...(input.lastName && { lastName: input.lastName }),
      ...(input.gender && { gender: input.gender as never }),
      ...(input.qualification && { qualification: input.qualification }),
      ...(input.registrationNo && { registrationNo: input.registrationNo }),
      ...(input.specialization && { specialization: input.specialization }),
      ...(input.bio && { bio: input.bio }),
    });

    await cache.del(cacheKeys.user(userId));
    return user;
  }

  // ── Get Sessions ──────────────────────────────────────────────
  async getSessions(userId: string) {
    return authRepository.listUserSessions(userId);
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const session = await authRepository.findSessionById(sessionId);
    if (!session || session.userId !== userId) {
      throw new ForbiddenError('Session not found or does not belong to you.');
    }
    await authRepository.revokeSession(sessionId);
  }

  // ── Get My Profile ────────────────────────────────────────────
  async getMyProfile(userId: string) {
    const user = await authRepository.findUserById(userId);
    if (!user) throw new NotFoundError('User');

    const { passwordHash: _, ...safeUser } = user;
    return safeUser;
  }
}

export const authService = new AuthService();
