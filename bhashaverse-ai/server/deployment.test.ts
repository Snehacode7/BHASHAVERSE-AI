import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createCorsMiddleware, parseAllowedOrigins } from './cors.ts';
import { checkSupabaseConnection, isSupabaseConfigured } from './supabase.ts';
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

async function withTempSupabaseEnv(
  vars: Record<string, string | undefined>,
  fn: () => Promise<void>,
) {
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const;
  const saved: Record<string, string | undefined> = {};
  for (const k of keys) {
    saved[k] = process.env[k];
    if (vars[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = vars[k];
    }
  }
  try {
    await fn();
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = saved[k];
      }
    }
  }
}

test('checkSupabaseConnection succeeds with only backend SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set', async () => {
  await withTempSupabaseEnv(
    {
      SUPABASE_URL: 'https://example-project.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test_placeholder',
      VITE_SUPABASE_URL: undefined,
      VITE_SUPABASE_ANON_KEY: undefined,
    },
    async () => {
      assert.equal(isSupabaseConfigured(), true);
      let queriedSchema = '';
      let queriedTable = '';
      const fakeClient = {
        schema(s: string) {
          queriedSchema = s;
          return {
            from(t: string) {
              queriedTable = t;
              return {
                select() {
                  return {
                    async limit() {
                      return { data: [{ code: 'en' }], count: 15, error: null };
                    },
                  };
                },
              };
            },
          };
        },
      } as unknown as SupabaseClient;

      const result = await checkSupabaseConnection(fakeClient);
      assert.equal(result.status, 'Supabase connected');
      assert.equal(queriedSchema, 'public');
      assert.equal(queriedTable, 'languages');
      assert.equal(result.tableChecked, 'public.languages');
      assert.equal(result.rowCount, 15);
      assert.equal(result.diagnostics.anonKeyFormat, 'missing');
      assert.equal(result.diagnostics.clientUrlMatchesServerUrl, 'not_comparable');
    },
  );
});

test('checkSupabaseConnection reports Configuration incomplete when server variables are missing even if VITE vars are set', async () => {
  for (const missingCase of [
    {
      label: 'missing SUPABASE_URL',
      env: {
        SUPABASE_URL: undefined,
        SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test_placeholder',
        VITE_SUPABASE_URL: 'https://example-project.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_test_placeholder',
      },
      expectedMention: 'SUPABASE_URL',
    },
    {
      label: 'missing SUPABASE_SERVICE_ROLE_KEY',
      env: {
        SUPABASE_URL: 'https://example-project.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: undefined,
        VITE_SUPABASE_URL: 'https://example-project.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_test_placeholder',
      },
      expectedMention: 'SUPABASE_SERVICE_ROLE_KEY',
    },
  ]) {
    await withTempSupabaseEnv(missingCase.env, async () => {
      assert.equal(isSupabaseConfigured(), false, missingCase.label);
      let queryCalled = false;
      const fakeClient = {
        schema() {
          queryCalled = true;
          throw new Error('Should not query when server env vars are missing');
        },
      } as unknown as SupabaseClient;

      const result = await checkSupabaseConnection(fakeClient);
      assert.equal(result.status, 'Configuration incomplete', missingCase.label);
      assert.equal(queryCalled, false, missingCase.label);
      assert.equal(result.tableChecked, null, missingCase.label);
      assert.match(result.note, new RegExp(missingCase.expectedMention), missingCase.label);
    });
  }
});
