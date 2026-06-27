import { Router } from 'express';
import { authController } from './auth.controller.js';
import { authenticate, loadContext } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { authRateLimit, otpRateLimit } from '../../middleware/rateLimiter.js';
import {
  signupSchema, loginSchema, verifyEmailSchema,
  forgotPasswordSchema, resetPasswordSchema,
  changePasswordSchema, resendOtpSchema, updateProfileSchema,
} from './auth.validators.js';

const router = Router();

// ── Public routes ─────────────────────────────────────────────
router.post('/signup',    authRateLimit, validateBody(signupSchema),         authController.signup.bind(authController));
router.post('/login',     authRateLimit, validateBody(loginSchema),          authController.login.bind(authController));
router.post('/refresh',                                                       authController.refreshToken.bind(authController));
router.post('/verify-email',   otpRateLimit, validateBody(verifyEmailSchema), authController.verifyEmail.bind(authController));
router.post('/forgot-password', otpRateLimit, validateBody(forgotPasswordSchema), authController.forgotPassword.bind(authController));
router.post('/reset-password',  otpRateLimit, validateBody(resetPasswordSchema),  authController.resetPassword.bind(authController));
router.post('/resend-otp',      otpRateLimit, validateBody(resendOtpSchema),       authController.resendOtp.bind(authController));

// ── Protected routes ──────────────────────────────────────────
router.use(authenticate, loadContext);
router.post('/logout',           authController.logout.bind(authController));
router.post('/logout-all',       authController.logoutAll.bind(authController));
router.post('/change-password',  validateBody(changePasswordSchema), authController.changePassword.bind(authController));
router.get('/me',                authController.getProfile.bind(authController));
router.put('/me',                validateBody(updateProfileSchema),  authController.updateProfile.bind(authController));
router.get('/sessions',          authController.getSessions.bind(authController));
router.delete('/sessions/:sessionId', authController.revokeSession.bind(authController));

export { router as authRouter };
