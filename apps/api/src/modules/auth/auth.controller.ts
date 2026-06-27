import { Request, Response } from 'express';
import { authService } from './auth.service.js';
import { response } from '../../shared/utils/response.js';
import type {
  SignupInput, LoginInput, VerifyEmailInput,
  ForgotPasswordInput, ResetPasswordInput,
  ChangePasswordInput, UpdateProfileInput,
} from './auth.validators.js';

export class AuthController {
  async signup(req: Request, res: Response): Promise<void> {
    const data = await authService.signup(
      req.body as SignupInput,
      req.ip
    );
    response.created(res, data, 'Account created successfully. Check your email for OTP.');
  }

  async login(req: Request, res: Response): Promise<void> {
    const data = await authService.login(
      req.body as LoginInput,
      req.get('user-agent'),
      req.ip
    );

    // Set refresh token as HTTP-only cookie
    res.cookie('refreshToken', data.refreshToken, {
      httpOnly: true,
      secure: process.env['NODE_ENV'] === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      path: '/api/v1/auth',
    });

    response.success(res, {
      accessToken: data.accessToken,
      expiresIn: data.expiresIn,
      user: data.user,
    }, 'Login successful');
  }

  async refreshToken(req: Request, res: Response): Promise<void> {
    // Accept from cookie or body
    const token: string =
      (req.cookies as Record<string, string>)['refreshToken'] ??
      (req.body as Record<string, string>)['refreshToken'];

    if (!token) {
      res.status(401).json({ success: false, message: 'Refresh token required.', code: 'UNAUTHORIZED' });
      return;
    }

    const data = await authService.refreshToken(token, req.get('user-agent'), req.ip);

    res.cookie('refreshToken', data.refreshToken, {
      httpOnly: true,
      secure: process.env['NODE_ENV'] === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });

    response.success(res, {
      accessToken: data.accessToken,
      expiresIn: data.expiresIn,
    }, 'Token refreshed');
  }

  async logout(req: Request, res: Response): Promise<void> {
    const token: string =
      (req.cookies as Record<string, string>)['refreshToken'] ??
      (req.body as Record<string, string>)['refreshToken'] ?? '';

    if (token && req.userId) {
      await authService.logout(token, req.userId);
    }

    res.clearCookie('refreshToken', { path: '/api/v1/auth' });
    response.noContent(res, 'Logged out successfully');
  }

  async logoutAll(req: Request, res: Response): Promise<void> {
    await authService.logoutAll(req.userId!);
    res.clearCookie('refreshToken', { path: '/api/v1/auth' });
    response.noContent(res, 'Logged out from all devices');
  }

  async verifyEmail(req: Request, res: Response): Promise<void> {
    const data = await authService.verifyEmail(req.body as VerifyEmailInput);
    res.cookie('refreshToken', data.refreshToken, {
      httpOnly: true,
      secure: process.env['NODE_ENV'] === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
    response.success(res, {
      accessToken: data.accessToken,
      expiresIn: data.expiresIn,
    }, 'Email verified successfully. You are now logged in.');
  }

  async forgotPassword(req: Request, res: Response): Promise<void> {
    await authService.forgotPassword(req.body as ForgotPasswordInput);
    response.success(res, null, 'If an account exists, a password reset OTP has been sent.');
  }

  async resetPassword(req: Request, res: Response): Promise<void> {
    await authService.resetPassword(req.body as ResetPasswordInput);
    response.success(res, null, 'Password reset successfully. Please login with your new password.');
  }

  async changePassword(req: Request, res: Response): Promise<void> {
    await authService.changePassword(req.userId!, req.body as ChangePasswordInput);
    response.success(res, null, 'Password changed successfully. Please login again.');
  }

  async resendOtp(req: Request, res: Response): Promise<void> {
    const { email, purpose } = req.body as { email: string; purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET' };
    const { authRepository } = await import('./auth.repository.js');
    const user = await authRepository.findUserByEmail(email);
    if (user) {
      await authService['sendEmailOtp'](user.id, user.email, user.firstName, purpose);
    }
    response.success(res, null, 'OTP resent if account exists.');
  }

  async getProfile(req: Request, res: Response): Promise<void> {
    const data = await authService.getMyProfile(req.userId!);
    response.success(res, data);
  }

  async updateProfile(req: Request, res: Response): Promise<void> {
    const data = await authService.updateProfile(req.userId!, req.body as UpdateProfileInput);
    const { passwordHash: _, ...safe } = data;
    response.success(res, safe, 'Profile updated successfully');
  }

  async getSessions(req: Request, res: Response): Promise<void> {
    const data = await authService.getSessions(req.userId!);
    response.success(res, data);
  }

  async revokeSession(req: Request, res: Response): Promise<void> {
    await authService.revokeSession(req.userId!, req.params['sessionId']!);
    response.noContent(res, 'Session revoked');
  }
}

export const authController = new AuthController();
