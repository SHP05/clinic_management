import {
  hashPassword, comparePassword, generateOtp, generateUHID,
  generatePrescriptionNo, generateSlug, maskEmail, maskPhone,
  parsePaginationParams, calculateAge, titleCase, paiseToRupees,
} from '../../../src/shared/utils/helpers.js';

describe('Helper Utilities', () => {
  // ── Password utilities ────────────────────────────────────
  describe('hashPassword / comparePassword', () => {
    it('should hash a password and verify correctly', async () => {
      const plain = 'TestPassword@123';
      const hash = await hashPassword(plain);

      expect(hash).not.toBe(plain);
      expect(hash.length).toBeGreaterThan(50);

      const isValid = await comparePassword(plain, hash);
      expect(isValid).toBe(true);
    });

    it('should return false for wrong password', async () => {
      const hash = await hashPassword('correct');
      const isValid = await comparePassword('wrong', hash);
      expect(isValid).toBe(false);
    });
  });

  // ── OTP utilities ─────────────────────────────────────────
  describe('generateOtp', () => {
    it('should generate 6-digit numeric OTP', () => {
      const otp = generateOtp(6);
      expect(otp).toMatch(/^\d{6}$/);
    });

    it('should generate OTP of specified length', () => {
      const otp = generateOtp(4);
      expect(otp).toMatch(/^\d{4}$/);
    });

    it('should generate different OTPs each time', () => {
      const otps = new Set(Array.from({ length: 10 }, () => generateOtp()));
      expect(otps.size).toBeGreaterThan(1);
    });
  });

  // ── UHID ─────────────────────────────────────────────────
  describe('generateUHID', () => {
    it('should generate UHID in correct format', () => {
      const uhid = generateUHID('VD', 42);
      expect(uhid).toMatch(/^VD-\d{8}-\d{4}$/);
      expect(uhid).toContain('-0042');
    });

    it('should pad sequence number correctly', () => {
      const uhid1 = generateUHID('ABC', 1);
      const uhid999 = generateUHID('ABC', 999);
      expect(uhid1).toContain('-0001');
      expect(uhid999).toContain('-0999');
    });
  });

  // ── Prescription number ───────────────────────────────────
  describe('generatePrescriptionNo', () => {
    it('should generate formatted prescription number', () => {
      const rxNo = generatePrescriptionNo('CLINIC', 2024, 42);
      expect(rxNo).toBe('CLINIC/2024/00042');
    });
  });

  // ── Slug ─────────────────────────────────────────────────
  describe('generateSlug', () => {
    it('should convert clinic name to slug', () => {
      expect(generateSlug('Joshi Homeopathy Clinic')).toBe('joshi-homeopathy-clinic');
    });

    it('should handle special characters', () => {
      expect(generateSlug('Dr. Mehta\'s Clinic & Hospital')).toBe('dr-mehtas-clinic-hospital');
    });

    it('should handle multiple spaces and hyphens', () => {
      expect(generateSlug('  Test   Clinic  ')).toBe('test-clinic');
    });

    it('should truncate at 50 chars', () => {
      const long = 'A'.repeat(60) + ' clinic';
      expect(generateSlug(long).length).toBeLessThanOrEqual(50);
    });
  });

  // ── Masking ───────────────────────────────────────────────
  describe('maskEmail', () => {
    it('should mask email correctly', () => {
      expect(maskEmail('priya@example.com')).toBe('pr***@example.com');
    });
  });

  describe('maskPhone', () => {
    it('should mask phone correctly', () => {
      const masked = maskPhone('9876543210');
      expect(masked).toContain('**');
      expect(masked.length).toBe(10);
    });
  });

  // ── Pagination ────────────────────────────────────────────
  describe('parsePaginationParams', () => {
    it('should parse valid pagination params', () => {
      const result = parsePaginationParams({ page: '2', limit: '15' });
      expect(result.page).toBe(2);
      expect(result.limit).toBe(15);
      expect(result.skip).toBe(15);
    });

    it('should use defaults for missing params', () => {
      const result = parsePaginationParams({});
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.skip).toBe(0);
    });

    it('should clamp limit to maxLimit', () => {
      const result = parsePaginationParams({ limit: '999' }, 20, 100);
      expect(result.limit).toBe(100);
    });

    it('should ensure minimum page is 1', () => {
      const result = parsePaginationParams({ page: '-5' });
      expect(result.page).toBe(1);
    });
  });

  // ── Date utilities ────────────────────────────────────────
  describe('calculateAge', () => {
    it('should calculate age correctly', () => {
      const thirtyYearsAgo = new Date();
      thirtyYearsAgo.setFullYear(thirtyYearsAgo.getFullYear() - 30);
      expect(calculateAge(thirtyYearsAgo)).toBe(30);
    });
  });

  // ── String utilities ──────────────────────────────────────
  describe('titleCase', () => {
    it('should convert to title case', () => {
      expect(titleCase('hello world')).toBe('Hello World');
    });
  });

  // ── Amount utilities ──────────────────────────────────────
  describe('paiseToRupees', () => {
    it('should convert paise to formatted rupees', () => {
      expect(paiseToRupees(249900)).toBe('₹2499.00');
      expect(paiseToRupees(99900)).toBe('₹999.00');
    });
  });
});
