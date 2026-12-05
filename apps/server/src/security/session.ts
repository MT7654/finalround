import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';

export interface SessionClaims {
  sessionId: string;
  runId: string;
  iat: number;
  exp: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const MAX_REQUESTS_PER_MIN = 120;
const MAX_CONCURRENT_WS_PER_SESSION = 2;

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function signPayload(encodedPayload: string): string {
  const hmac = crypto.createHmac('sha256', config.sessionSecret);
  hmac.update(encodedPayload);
  return toBase64Url(hmac.digest());
}

export function createSessionToken(
  runId: string,
  existingSessionId?: string
): { token: string; sessionId: string } {
  const now = Date.now();
  const sessionId = existingSessionId || `sess_${crypto.randomUUID()}`;
  const claims: SessionClaims = {
    sessionId,
    runId,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = toBase64Url(JSON.stringify(claims));
  const signature = signPayload(encoded);
  return { token: `${encoded}.${signature}`, sessionId };
}

export function verifySessionToken(token: string | undefined | null): SessionClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(encoded).toString('utf8')) as SessionClaims;
    if (
      typeof parsed.sessionId !== 'string' ||
      typeof parsed.runId !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractTokenFromRequest(req: Request): string | undefined {
  const headerToken = req.header('X-Session-Token') ?? req.header('x-session-token');
  if (headerToken) return headerToken.trim();

  const authHeader = req.header('Authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.trim().length > 0) {
    return queryToken.trim();
  }

  return undefined;
}

// Per-session (or per-IP) rate limiter: max 120 req/min
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

export function checkRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || now >= existing.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }
  if (existing.count >= MAX_REQUESTS_PER_MIN) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  existing.count += 1;
  return { allowed: true };
}

// Periodic cleanup of expired rate limit buckets
const rateCleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets.entries()) {
    if (now >= bucket.resetAt) {
      rateBuckets.delete(key);
    }
  }
}, 60_000);
rateCleanupTimer.unref();

// Concurrent WebSocket limiter: max 2 concurrent WS sessions per sessionId
const activeWsCounts = new Map<string, number>();

export function acquireWsSlot(sessionId: string): boolean {
  const current = activeWsCounts.get(sessionId) ?? 0;
  if (current >= MAX_CONCURRENT_WS_PER_SESSION) {
    return false;
  }
  activeWsCounts.set(sessionId, current + 1);
  return true;
}

export function releaseWsSlot(sessionId: string): void {
  const current = activeWsCounts.get(sessionId) ?? 0;
  if (current <= 1) {
    activeWsCounts.delete(sessionId);
  } else {
    activeWsCounts.set(sessionId, current - 1);
  }
}

export interface AuthenticatedRequest extends Request {
  session?: SessionClaims;
}

export function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const token = extractTokenFromRequest(req);
  const claims = verifySessionToken(token);
  const bucketKey = claims ? `sess:${claims.sessionId}` : `ip:${req.ip ?? 'unknown'}`;
  const check = checkRateLimit(bucketKey);
  if (!check.allowed) {
    res.setHeader('Retry-After', String(check.retryAfterSec ?? 60));
    res.status(429).json({ error: 'rate_limit_exceeded', message: 'Too many requests. Please slow down.' });
    return;
  }
  next();
}

export function requireRunSession(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractTokenFromRequest(req);
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'unauthorized', message: 'Missing or invalid session token.' });
    return;
  }

  const rawRunId = req.params.id;
  const runIdParam = Array.isArray(rawRunId) ? rawRunId[0] : rawRunId;
  if (runIdParam && claims.runId !== runIdParam) {
    res.status(403).json({ error: 'forbidden', message: 'Session token does not own this run.' });
    return;
  }

  req.session = claims;
  next();
}

/**
 * Sanitize untrusted user text input: strip NUL and control characters (except \n, \r, \t) and clamp length.
 */
export function sanitizeText(input: unknown, maxLength = 2000): string {
  if (typeof input !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const cleaned = input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}
