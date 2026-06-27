import { Prisma, User, UserSession, OtpVerification, UserRole } from '@prisma/client';
import { prisma } from '@vaidyadesk/database';

export class AuthRepository {
  // ── User ─────────────────────────────────────────────────────
  async findUserByEmail(email: string, tenantId?: string | null): Promise<User | null> {
    return prisma.user.findFirst({
      where: {
        email,
        ...(tenantId !== undefined ? { tenantId } : {}),
        deletedAt: null,
      },
    });
  }

  async findUserById(id: string): Promise<User | null> {
    return prisma.user.findFirst({ where: { id, deletedAt: null } });
  }

  async createUser(data: Prisma.UserCreateInput): Promise<User> {
    return prisma.user.create({ data });
  }

  async updateUser(id: string, data: Prisma.UserUpdateInput): Promise<User> {
    return prisma.user.update({ where: { id }, data });
  }

  async incrementLoginCount(id: string, ip?: string): Promise<void> {
    await prisma.user.update({
      where: { id },
      data: {
        loginCount: { increment: 1 },
        lastLoginAt: new Date(),
        lastLoginIp: ip,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
  }

  async incrementFailedLogin(id: string): Promise<number> {
    const user = await prisma.user.update({
      where: { id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    return user.failedLoginCount;
  }

  async lockAccount(id: string, until: Date): Promise<void> {
    await prisma.user.update({
      where: { id },
      data: { lockedUntil: until },
    });
  }

  async unlockAccount(id: string): Promise<void> {
    await prisma.user.update({
      where: { id },
      data: { lockedUntil: null, failedLoginCount: 0 },
    });
  }

  async markEmailVerified(id: string): Promise<void> {
    await prisma.user.update({
      where: { id },
      data: { isEmailVerified: true, emailVerifiedAt: new Date() },
    });
  }

  async markPhoneVerified(id: string): Promise<void> {
    await prisma.user.update({
      where: { id },
      data: { isPhoneVerified: true, phoneVerifiedAt: new Date() },
    });
  }

  async countUsersByTenant(tenantId: string, role?: UserRole): Promise<number> {
    return prisma.user.count({
      where: {
        tenantId,
        ...(role ? { role } : {}),
        isActive: true,
        deletedAt: null,
      },
    });
  }

  // ── Sessions ─────────────────────────────────────────────────
  async createSession(data: Prisma.UserSessionCreateInput): Promise<UserSession> {
    return prisma.userSession.create({ data });
  }

  async findSession(refreshToken: string): Promise<UserSession | null> {
    return prisma.userSession.findFirst({
      where: { refreshToken, isActive: true },
    });
  }

  async findSessionById(id: string): Promise<UserSession | null> {
    return prisma.userSession.findFirst({ where: { id, isActive: true } });
  }

  async updateSession(id: string, data: Prisma.UserSessionUpdateInput): Promise<UserSession> {
    return prisma.userSession.update({ where: { id }, data });
  }

  async revokeSession(id: string): Promise<void> {
    await prisma.userSession.update({
      where: { id },
      data: { isActive: false, revokedAt: new Date() },
    });
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await prisma.userSession.updateMany({
      where: { userId, isActive: true },
      data: { isActive: false, revokedAt: new Date() },
    });
  }

  async cleanExpiredSessions(): Promise<number> {
    const result = await prisma.userSession.updateMany({
      where: { expiresAt: { lt: new Date() }, isActive: true },
      data: { isActive: false },
    });
    return result.count;
  }

  async listUserSessions(userId: string): Promise<UserSession[]> {
    return prisma.userSession.findMany({
      where: { userId, isActive: true },
      orderBy: { lastUsedAt: 'desc' },
      take: 10,
    });
  }

  // ── OTP ──────────────────────────────────────────────────────
  async createOtp(data: Prisma.OtpVerificationCreateInput): Promise<OtpVerification> {
    return prisma.otpVerification.create({ data });
  }

  async findValidOtp(identifier: string, purpose: string): Promise<OtpVerification | null> {
    return prisma.otpVerification.findFirst({
      where: {
        identifier,
        purpose,
        isUsed: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async markOtpUsed(id: string): Promise<void> {
    await prisma.otpVerification.update({
      where: { id },
      data: { isUsed: true, usedAt: new Date() },
    });
  }

  async incrementOtpAttempts(id: string): Promise<number> {
    const otp = await prisma.otpVerification.update({
      where: { id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    return otp.attempts;
  }

  async invalidateOldOtps(identifier: string, purpose: string): Promise<void> {
    await prisma.otpVerification.updateMany({
      where: { identifier, purpose, isUsed: false },
      data: { isUsed: true },
    });
  }

  async cleanExpiredOtps(): Promise<void> {
    await prisma.otpVerification.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
  }
}

export const authRepository = new AuthRepository();
