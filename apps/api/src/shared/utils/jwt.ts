import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { UserRole } from '@prisma/client';
import { env } from '../../config/env.js';
import type { JwtAccessPayload } from '../../middleware/auth.js';

export interface RefreshTokenPayload {
  sub: string;    // userId
  jti: string;    // session ID
  tid: string | null;
  iat: number;
  exp: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessExpiresIn: number;   // seconds
  refreshExpiresIn: number;  // seconds
  sessionId: string;
}

// Access token: short-lived, carries role info
export function signAccessToken(
  userId: string,
  role: UserRole,
  tenantId: string | null
): { token: string; expiresIn: number } {
  const jti = uuidv4();
  const expiresIn = parseExpiry(env.JWT_ACCESS_EXPIRY);

  const payload: Omit<JwtAccessPayload, 'iat' | 'exp'> = {
    sub: userId,
    tid: tenantId,
    role,
    jti,
  };

  const token = jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRY,
    issuer: 'vaidyadesk',
    audience: 'vaidyadesk-client',
  });

  return { token, expiresIn };
}

// Refresh token: long-lived, only carries session info
export function signRefreshToken(
  userId: string,
  tenantId: string | null,
  sessionId: string
): { token: string; expiresIn: number } {
  const expiresIn = parseExpiry(env.JWT_REFRESH_EXPIRY);

  const payload: Omit<RefreshTokenPayload, 'iat' | 'exp'> = {
    sub: userId,
    jti: sessionId,
    tid: tenantId,
  };

  const token = jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRY,
    issuer: 'vaidyadesk',
    audience: 'vaidyadesk-client',
  });

  return { token, expiresIn };
}

export function generateTokenPair(
  userId: string,
  role: UserRole,
  tenantId: string | null
): TokenPair {
  const sessionId = uuidv4();
  const { token: accessToken, expiresIn: accessExpiresIn } = signAccessToken(userId, role, tenantId);
  const { token: refreshToken, expiresIn: refreshExpiresIn } = signRefreshToken(userId, tenantId, sessionId);

  return {
    accessToken,
    refreshToken,
    accessExpiresIn,
    refreshExpiresIn,
    sessionId,
  };
}

export function verifyAccessToken(token: string): JwtAccessPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: 'vaidyadesk',
    audience: 'vaidyadesk-client',
  }) as JwtAccessPayload;
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET, {
    issuer: 'vaidyadesk',
    audience: 'vaidyadesk-client',
  }) as RefreshTokenPayload;
}

export function decodeToken(token: string): Record<string, unknown> | null {
  return jwt.decode(token) as Record<string, unknown> | null;
}

// Parse "15m", "7d", etc. to seconds
function parseExpiry(expiry: string): number {
  const match = expiry.match(/^(\d+)([smhd])$/);
  if (!match) return 900;
  const value = parseInt(match[1]!, 10);
  const unit = match[2]!;
  switch (unit) {
    case 's': return value;
    case 'm': return value * 60;
    case 'h': return value * 3600;
    case 'd': return value * 86400;
    default: return 900;
  }
}

export function getRefreshTokenExpiry(): Date {
  const seconds = parseExpiry(env.JWT_REFRESH_EXPIRY);
  return new Date(Date.now() + seconds * 1000);
}
