import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { createCorsMiddleware, parseAllowedOrigins } from './cors.ts';
import { buildApiUrl, normalizeApiBaseUrl } from '../src/lib/apiBase.ts';

function createMockReq(opts: {
  method?: string;
  origin?: string;
  host?: string;
  forwardedHost?: string;
}): Request {
  const headers: Record<string, string> = {};
  if (opts.origin) headers.origin = opts.origin;
  if (opts.forwardedHost) headers['x-forwarded-host'] = opts.forwardedHost;
  return {
    method: opts.method ?? 'GET',
    headers,
    get(name: string) {
      if (name.toLowerCase() === 'host') return opts.host;
      return headers[name.toLowerCase()];
    },
  } as unknown as Request;
}

function createMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let ended = false;
  let jsonBody: unknown;
  const res = {
    setHeader(key: string, value: string) {
      headers.set(key.toLowerCase(), value);
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(body: unknown) {
      jsonBody = body;
      ended = true;
      return res;
    },
    end() {
      ended = true;
      return res;
    },
  } as unknown as Response;

  return {
    res,
    headers,
    getStatus: () => statusCode,
    isEnded: () => ended,
    getJson: () => jsonBody,
  };
}

test('parseAllowedOrigins normalizes origins, falls back to APP_URL, and rejects wildcards', () => {
  const explicit = parseAllowedOrigins({
    ALLOWED_ORIGINS: ' https://bhashaverse.vercel.app/ , https://custom.example.com/app , * , not-a-url ',
    ALLOWED_ORIGIN: 'https://alt.vercel.app/',
    APP_URL: 'https://fallback.example.com',
  });
  assert.deepEqual(
    Array.from(explicit).sort(),
    ['https://alt.vercel.app', 'https://bhashaverse.vercel.app', 'https://custom.example.com'],
  );

  const fallback = parseAllowedOrigins({
    ALLOWED_ORIGINS: '',
    APP_URL: 'https://preview.example.com/path',
  });
  assert.deepEqual(Array.from(fallback), ['https://preview.example.com']);

  const empty = parseAllowedOrigins({
    ALLOWED_ORIGINS: '*',
    APP_URL: 'MY_APP_URL',
  });
  assert.equal(empty.size, 0);
});

test('createCorsMiddleware allows requests with no Origin header', () => {
  const mw = createCorsMiddleware(new Set(['https://bhashaverse.vercel.app']));
  const req = createMockReq({ method: 'GET', host: 'api.onrender.com' });
  const mock = createMockRes();
  let calledNext = false;

  mw(req, mock.res, () => {
    calledNext = true;
  });

  assert.equal(calledNext, true);
  assert.equal(mock.isEnded(), false);
  assert.equal(mock.headers.get('access-control-allow-origin'), undefined);
});

test('createCorsMiddleware allows configured Vercel origin and answers OPTIONS preflight with 204', () => {
  const mw = createCorsMiddleware(new Set(['https://bhashaverse.vercel.app']));
  const req = createMockReq({
    method: 'OPTIONS',
    origin: 'https://bhashaverse.vercel.app',
    host: 'api.onrender.com',
  });
  const mock = createMockRes();
  let calledNext = false;

  mw(req, mock.res, () => {
    calledNext = true;
  });

  assert.equal(calledNext, false);
  assert.equal(mock.isEnded(), true);
  assert.equal(mock.getStatus(), 204);
  assert.equal(mock.headers.get('access-control-allow-origin'), 'https://bhashaverse.vercel.app');
  assert.equal(mock.headers.get('vary'), 'Origin');
  assert.match(mock.headers.get('access-control-allow-headers') ?? '', /Authorization/);
  assert.match(mock.headers.get('access-control-allow-headers') ?? '', /Content-Type/);
  assert.match(mock.headers.get('access-control-expose-headers') ?? '', /Retry-After/);
});

test('createCorsMiddleware allows same-origin requests matching Host or X-Forwarded-Host', () => {
  const mw = createCorsMiddleware(new Set());
  const req = createMockReq({
    method: 'POST',
    origin: 'https://ais-dev.example.run.app',
    forwardedHost: 'ais-dev.example.run.app, proxy.internal',
  });
  const mock = createMockRes();
  let calledNext = false;

  mw(req, mock.res, () => {
    calledNext = true;
  });

  assert.equal(calledNext, true);
  assert.equal(mock.headers.get('access-control-allow-origin'), 'https://ais-dev.example.run.app');
});

test('createCorsMiddleware rejects disallowed origins with 403 and no Allow-Origin header', () => {
  const mw = createCorsMiddleware(new Set(['https://bhashaverse.vercel.app']));
  for (const method of ['OPTIONS', 'POST']) {
    const req = createMockReq({
      method,
      origin: 'https://evil.example.com',
      host: 'api.onrender.com',
    });
    const mock = createMockRes();
    let calledNext = false;

    mw(req, mock.res, () => {
      calledNext = true;
    });

    assert.equal(calledNext, false);
    assert.equal(mock.isEnded(), true);
    assert.equal(mock.getStatus(), 403);
    assert.equal(mock.headers.get('access-control-allow-origin'), undefined);
    assert.equal(mock.headers.get('vary'), 'Origin');
  }
});

test('normalizeApiBaseUrl and buildApiUrl handle local dev and Render production URLs', () => {
  assert.equal(normalizeApiBaseUrl(undefined), '');
  assert.equal(normalizeApiBaseUrl('   '), '');
  assert.equal(normalizeApiBaseUrl('https://bhashaverse-api.onrender.com///'), 'https://bhashaverse-api.onrender.com');

  assert.equal(buildApiUrl('/api/health', ''), '/api/health');
  assert.equal(buildApiUrl('api/textbooks', ''), '/api/textbooks');
  assert.equal(
    buildApiUrl('/api/mentor/chat', 'https://bhashaverse-api.onrender.com/'),
    'https://bhashaverse-api.onrender.com/api/mentor/chat',
  );
  assert.equal(
    buildApiUrl('/api/progress', 'https://bhashaverse-api.onrender.com'),
    'https://bhashaverse-api.onrender.com/api/progress',
  );
  assert.equal(
    buildApiUrl('https://already-absolute.example.com/x', 'https://bhashaverse-api.onrender.com'),
    'https://already-absolute.example.com/x',
  );
});
