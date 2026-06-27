import { AuthService } from '../../src/modules/auth/auth.service.js';
import { authRepository } from '../../src/modules/auth/auth.repository.js';
import { clinicRepository } from '../../src/modules/clinic/clinic.repository.js';
import { hashPassword, comparePassword } from '../../src/shared/utils/helpers.js';
import { generateTokenPair } from '../../src/shared/utils/jwt.js';
import {
  UnauthorizedError, ConflictError, ValidationError, ForbiddenError,
} from '../../src/shared/types/errors.js';

jest.mock('../../src/modules/auth/auth.repository.js');
jest.mock('../../src/modules/clinic/clinic.repository.js');
jest.mock('../../src/shared/utils/jwt.js');
jest.mock('../../src/shared/utils/helpers.js', () => ({
  ...jest.requireActual('../../src/shared/utils/helpers.js'),
  hashPassword: jest.fn().mockResolvedValue('hashed_password'),
  comparePassword: jest.fn(),
  generateUniqueSlug: jest.fn().mockResolvedValue('test-clinic'),
  generateOtp: jest.fn().mockReturnValue('123456'),
  getOtpExpiry: jest.fn().mockReturnValue(new Date(Date.now() + 600000)),
}));

const mockAuthRepo = authRepository as jest.Mocked<typeof authRepository>;
const mockClinicRepo = clinicRepository as jest.Mocked<typeof clinicRepository>;
const mockGenerateTokenPair = generateTokenPair as jest.MockedFunction<typeof generateTokenPair>;

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    service = new AuthService();
    jest.clearAllMocks();

    mockGenerateTokenPair.mockReturnValue({
      accessToken: 'mock.access.token',
      refreshToken: 'mock.refresh.token',
      accessExpiresIn: 900,
      refreshExpiresIn: 604800,
      sessionId: 'mock-session-id',
    });
  });

  // ── Signup ──────────────────────────────────────────────────
  describe('signup', () => {
    const validInput = {
      firstName: 'Priya', lastName: 'Joshi',
      email: 'priya@clinic.com', phone: '9876543210',
      password: 'SecurePass@123', clinicName: 'Test Clinic',
      clinicType: 'HOMEOPATHY' as const, city: 'Anand', state: 'Gujarat', pincode: '388001',
    };

    it('should create a new clinic and user successfully', async () => {
      mockAuthRepo.findUserByEmail.mockResolvedValue(null);
      mockClinicRepo.slugExists.mockResolvedValue(false);
      mockClinicRepo.create.mockResolvedValue({ id: 'tenant-1', name: 'Test Clinic', slug: 'test-clinic' } as never);
      mockClinicRepo.getDefaultPlan.mockResolvedValue({ id: 'plan-1', trialDays: 30 } as never);
      mockClinicRepo.assignSubscription.mockResolvedValue(undefined);
      mockAuthRepo.createUser.mockResolvedValue({
        id: 'user-1', email: validInput.email, firstName: validInput.firstName,
        lastName: validInput.lastName, role: 'CLINIC_ADMIN', tenantId: 'tenant-1',
      } as never);
      mockAuthRepo.invalidateOldOtps.mockResolvedValue(undefined);
      mockAuthRepo.createOtp.mockResolvedValue({} as never);

      const result = await service.signup(validInput, '127.0.0.1');

      expect(result.email).toBe(validInput.email);
      expect(result.clinicId).toBe('tenant-1');
      expect(mockClinicRepo.create).toHaveBeenCalledTimes(1);
      expect(mockAuthRepo.createUser).toHaveBeenCalledTimes(1);
    });

    it('should throw ConflictError if email already exists', async () => {
      mockAuthRepo.findUserByEmail.mockResolvedValue({ id: 'existing' } as never);

      await expect(service.signup(validInput)).rejects.toThrow(ConflictError);
    });
  });

  // ── Login ───────────────────────────────────────────────────
  describe('login', () => {
    const mockUser = {
      id: 'user-1', email: 'priya@clinic.com',
      passwordHash: 'hashed_password', role: 'CLINIC_ADMIN',
      tenantId: 'tenant-1', firstName: 'Priya', lastName: 'Joshi',
      isActive: true, isEmailVerified: true,
      lockedUntil: null, failedLoginCount: 0,
    };

    it('should login successfully with valid credentials', async () => {
      mockAuthRepo.findUserByEmail.mockResolvedValue(mockUser as never);
      (comparePassword as jest.Mock).mockResolvedValue(true);
      mockAuthRepo.createSession.mockResolvedValue({} as never);
      mockAuthRepo.incrementLoginCount.mockResolvedValue(undefined);

      const result = await service.login(
        { email: 'priya@clinic.com', password: 'SecurePass@123', rememberMe: false },
        'TestAgent', '127.0.0.1'
      );

      expect(result.accessToken).toBe('mock.access.token');
      expect(result.user.email).toBe('priya@clinic.com');
      expect(mockAuthRepo.incrementLoginCount).toHaveBeenCalledWith('user-1', '127.0.0.1');
    });

    it('should throw UnauthorizedError for non-existent user', async () => {
      mockAuthRepo.findUserByEmail.mockResolvedValue(null);

      await expect(
        service.login({ email: 'bad@email.com', password: 'pass', rememberMe: false })
      ).rejects.toThrow(UnauthorizedError);
    });

    it('should throw UnauthorizedError for wrong password', async () => {
      mockAuthRepo.findUserByEmail.mockResolvedValue(mockUser as never);
      (comparePassword as jest.Mock).mockResolvedValue(false);
      mockAuthRepo.incrementFailedLogin.mockResolvedValue(1);

      await expect(
        service.login({ email: 'priya@clinic.com', password: 'wrong', rememberMe: false })
      ).rejects.toThrow(UnauthorizedError);
    });

    it('should throw ForbiddenError if account is locked', async () => {
      const lockedUser = { ...mockUser, lockedUntil: new Date(Date.now() + 1800000) };
      mockAuthRepo.findUserByEmail.mockResolvedValue(lockedUser as never);

      await expect(
        service.login({ email: 'priya@clinic.com', password: 'any', rememberMe: false })
      ).rejects.toThrow(ForbiddenError);
    });

    it('should lock account after 5 failed attempts', async () => {
      mockAuthRepo.findUserByEmail.mockResolvedValue(mockUser as never);
      (comparePassword as jest.Mock).mockResolvedValue(false);
      mockAuthRepo.incrementFailedLogin.mockResolvedValue(5);
      mockAuthRepo.lockAccount.mockResolvedValue(undefined);

      await expect(
        service.login({ email: 'priya@clinic.com', password: 'wrong', rememberMe: false })
      ).rejects.toThrow(ForbiddenError);

      expect(mockAuthRepo.lockAccount).toHaveBeenCalledWith('user-1', expect.any(Date));
    });

    it('should throw ForbiddenError if email not verified', async () => {
      const unverifiedUser = { ...mockUser, isEmailVerified: false };
      mockAuthRepo.findUserByEmail.mockResolvedValue(unverifiedUser as never);
      (comparePassword as jest.Mock).mockResolvedValue(true);
      mockAuthRepo.invalidateOldOtps.mockResolvedValue(undefined);
      mockAuthRepo.createOtp.mockResolvedValue({} as never);

      await expect(
        service.login({ email: 'priya@clinic.com', password: 'SecurePass@123', rememberMe: false })
      ).rejects.toThrow(ForbiddenError);
    });
  });

  // ── Verify Email ────────────────────────────────────────────
  describe('verifyEmail', () => {
    it('should verify email and return tokens', async () => {
      const mockOtp = {
        id: 'otp-1', otp: 'hashed_otp', attempts: 0,
        maxAttempts: 3, isUsed: false,
      };

      mockAuthRepo.findValidOtp.mockResolvedValue(mockOtp as never);
      (comparePassword as jest.Mock).mockResolvedValue(true);
      mockAuthRepo.markOtpUsed.mockResolvedValue(undefined);
      mockAuthRepo.findUserByEmail.mockResolvedValue({
        id: 'user-1', role: 'CLINIC_ADMIN', tenantId: 'tenant-1',
      } as never);
      mockAuthRepo.markEmailVerified.mockResolvedValue(undefined);
      mockAuthRepo.createSession.mockResolvedValue({} as never);

      const result = await service.verifyEmail({ email: 'test@test.com', otp: '123456' });

      expect(result.accessToken).toBe('mock.access.token');
      expect(mockAuthRepo.markEmailVerified).toHaveBeenCalledWith('user-1');
    });

    it('should throw ValidationError for expired OTP', async () => {
      mockAuthRepo.findValidOtp.mockResolvedValue(null);

      await expect(
        service.verifyEmail({ email: 'test@test.com', otp: '000000' })
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError for wrong OTP', async () => {
      mockAuthRepo.findValidOtp.mockResolvedValue({
        id: 'otp-1', otp: 'hashed', attempts: 0, maxAttempts: 3,
      } as never);
      (comparePassword as jest.Mock).mockResolvedValue(false);
      mockAuthRepo.incrementOtpAttempts.mockResolvedValue(1);

      await expect(
        service.verifyEmail({ email: 'test@test.com', otp: '999999' })
      ).rejects.toThrow(ValidationError);
    });
  });

  // ── Change Password ─────────────────────────────────────────
  describe('changePassword', () => {
    it('should change password successfully', async () => {
      mockAuthRepo.findUserById.mockResolvedValue({
        id: 'user-1', passwordHash: 'old_hash',
      } as never);
      (comparePassword as jest.Mock).mockResolvedValue(true);
      mockAuthRepo.updateUser.mockResolvedValue({} as never);
      mockAuthRepo.revokeAllUserSessions.mockResolvedValue(undefined);

      await expect(
        service.changePassword('user-1', {
          currentPassword: 'OldPass@123',
          newPassword: 'NewPass@123',
          confirmPassword: 'NewPass@123',
        })
      ).resolves.not.toThrow();

      expect(mockAuthRepo.revokeAllUserSessions).toHaveBeenCalledWith('user-1');
    });

    it('should throw ValidationError for wrong current password', async () => {
      mockAuthRepo.findUserById.mockResolvedValue({ id: 'user-1', passwordHash: 'hash' } as never);
      (comparePassword as jest.Mock).mockResolvedValue(false);

      await expect(
        service.changePassword('user-1', {
          currentPassword: 'wrong', newPassword: 'NewPass@123', confirmPassword: 'NewPass@123',
        })
      ).rejects.toThrow(ValidationError);
    });
  });
});
