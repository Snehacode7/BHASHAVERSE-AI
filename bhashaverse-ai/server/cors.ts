import type { Request, Response, NextFunction } from 'express';

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(env: {
  ALLOWED_ORIGINS?: string;
  ALLOWED_ORIGIN?: string;
  APP_URL?: string;
}): Set<string> {
  const allowed = new Set<string>();
  const rawList = [env.ALLOWED_ORIGINS, env.ALLOWED_ORIGIN].filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0,
  );

  for (const raw of rawList) {
    for (const part of raw.split(',')) {
      const normalized = normalizeOrigin(part);
      if (normalized) allowed.add(normalized);
    }
  }

  // Fallback to APP_URL only when no explicit ALLOWED_ORIGINS / ALLOWED_ORIGIN is configured
  if (allowed.size === 0 && typeof env.APP_URL === 'string') {
    const appOrigin = normalizeOrigin(env.APP_URL);
    if (appOrigin) allowed.add(appOrigin);
  }

  return allowed;
}

function getRequestHost(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-host'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const host = (raw ? raw.split(',')[0].trim() : req.get('host')?.trim()) || '';
  return host ? host.toLowerCase() : null;
}

function isSameOriginRequest(origin: string, req: Request): boolean {
  const reqHost = getRequestHost(req);
  if (!reqHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === reqHost;
  } catch {
    return false;
  }
}

export function createCorsMiddleware(allowedOrigins: Set<string>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const originHeader = req.headers.origin;
    if (!originHeader || typeof originHeader !== 'string') {
      // Non-CORS requests (same-origin GET, curl, server-to-server health probes)
      next();
      return;
    }

    const normalizedOrigin = normalizeOrigin(originHeader);
    res.setHeader('Vary', 'Origin');

    const isAllowed =
      normalizedOrigin !== null &&
      (allowedOrigins.has(normalizedOrigin) || isSameOriginRequest(normalizedOrigin, req));

    if (!isAllowed) {
      res.status(403).json({ error: 'Origin is not allowed by CORS policy.' });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'Retry-After');
    res.setHeader('Access-Control-Max-Age', '600');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}
