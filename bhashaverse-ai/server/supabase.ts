import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { Request, Response, NextFunction } from 'express';

let adminClient: SupabaseClient | null = null;

export function getSupabaseEnvFlags() {
  const hasServerUrl = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_URL.trim().startsWith('http'));
  const hasServiceRoleKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.trim().length > 0);
  const hasViteUrl = Boolean(process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_URL.trim().startsWith('http'));
  const hasViteAnonKey = Boolean(process.env.VITE_SUPABASE_ANON_KEY && process.env.VITE_SUPABASE_ANON_KEY.trim().length > 0);
  return {
    serverUrlSet: hasServerUrl,
    serviceRoleKeySet: hasServiceRoleKey,
    clientUrlSet: hasViteUrl,
    clientAnonKeySet: hasViteAnonKey,
  };
}

export function isSupabaseConfigured(): boolean {
  const flags = getSupabaseEnvFlags();
  return flags.serverUrlSet && flags.serviceRoleKeySet;
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!adminClient) {
    const url = process.env.SUPABASE_URL!.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
    adminClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return adminClient;
}

type KeyFormat = 'legacy_jwt' | 'sb_secret' | 'sb_publishable' | 'unknown_format' | 'missing';

function scrubSecrets(text: string): string {
  return text
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted-jwt]')
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, '[redacted-sb-key]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted-url]')
    .replace(/[a-z0-9]{20}\.supabase\.co/gi, '[redacted-host]')
    .slice(0, 220);
}

function decodeJwtPayloadSafe(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function extractUrlProjectRef(urlStr: string | undefined): string | null {
  if (!urlStr) return null;
  try {
    const parsed = new URL(urlStr.trim());
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

function inspectKeyMetadata(rawKey: string | undefined): {
  format: KeyFormat;
  jwtRole: string | null;
  jwtRef: string | null;
  hasWhitespace: boolean;
  isExpired: boolean | null;
} {
  if (!rawKey) {
    return { format: 'missing', jwtRole: null, jwtRef: null, hasWhitespace: false, isExpired: null };
  }
  const hasWhitespace = rawKey !== rawKey.trim() || /\s/.test(rawKey.trim());
  const key = rawKey.trim();

  if (key.startsWith('sb_secret_')) {
    return { format: 'sb_secret', jwtRole: null, jwtRef: null, hasWhitespace, isExpired: null };
  }
  if (key.startsWith('sb_publishable_')) {
    return { format: 'sb_publishable', jwtRole: null, jwtRef: null, hasWhitespace, isExpired: null };
  }
  if (key.split('.').length === 3 && key.startsWith('eyJ')) {
    const payload = decodeJwtPayloadSafe(key);
    const role = typeof payload?.role === 'string' ? payload.role : null;
    const ref = typeof payload?.ref === 'string' ? payload.ref.toLowerCase() : null;
    const exp = typeof payload?.exp === 'number' ? payload.exp < Date.now() / 1000 : null;
    return { format: 'legacy_jwt', jwtRole: role, jwtRef: ref, hasWhitespace, isExpired: exp };
  }
  return { format: 'unknown_format', jwtRole: null, jwtRef: null, hasWhitespace, isExpired: null };
}

export function getSupabaseDiagnosticsMeta() {
  const serverUrl = process.env.SUPABASE_URL;
  const viteUrl = process.env.VITE_SUPABASE_URL;
  const serverRef = extractUrlProjectRef(serverUrl);
  const viteRef = extractUrlProjectRef(viteUrl);

  const serviceMeta = inspectKeyMetadata(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anonMeta = inspectKeyMetadata(process.env.VITE_SUPABASE_ANON_KEY);

  let serviceKeyMatchesUrl: 'match' | 'mismatch' | 'not_comparable';
  if (serviceMeta.jwtRef && serverRef) {
    serviceKeyMatchesUrl = serviceMeta.jwtRef === serverRef ? 'match' : 'mismatch';
  } else {
    serviceKeyMatchesUrl = 'not_comparable';
  }

  let clientUrlMatchesServerUrl: 'match' | 'mismatch' | 'not_comparable';
  if (serverRef && viteRef) {
    clientUrlMatchesServerUrl = serverRef === viteRef ? 'match' : 'mismatch';
  } else {
    clientUrlMatchesServerUrl = 'not_comparable';
  }

  let urlFormat: 'valid_supabase_co' | 'custom_or_non_standard' | 'missing' = 'missing';
  if (serverUrl && serverUrl.trim()) {
    urlFormat = serverRef ? 'valid_supabase_co' : 'custom_or_non_standard';
  }

  return {
    serverUrlFormat: urlFormat,
    clientUrlMatchesServerUrl,
    serviceKeyFormat: serviceMeta.format,
    serviceKeyJwtRole: serviceMeta.jwtRole,
    serviceKeyExpired: serviceMeta.isExpired,
    serviceKeyHasWhitespace: serviceMeta.hasWhitespace,
    serviceKeyMatchesUrl,
    anonKeyFormat: anonMeta.format,
    anonKeyJwtRole: anonMeta.jwtRole,
  };
}

export async function checkSupabaseConnection(
  clientOverride?: SupabaseClient | null,
): Promise<{
  status: 'Supabase connected' | 'Supabase connection failed' | 'Configuration incomplete';
  tableChecked: string | null;
  rowCount: number | null;
  note: string;
  diagnostics: ReturnType<typeof getSupabaseDiagnosticsMeta>;
  errorDetails?: {
    httpStatus: number | null;
    contentType: string | null;
    responseServer: string | null;
    code: string | null;
    message: string | null;
    hint: string | null;
    details: string | null;
    rawBodySnippet: string | null;
  };
}> {
  const flags = getSupabaseEnvFlags();
  const diagnostics = getSupabaseDiagnosticsMeta();

  const missingBackendVars: string[] = [];
  if (!flags.serverUrlSet) missingBackendVars.push('SUPABASE_URL');
  if (!flags.serviceRoleKeySet) missingBackendVars.push('SUPABASE_SERVICE_ROLE_KEY');

  if (missingBackendVars.length > 0) {
    return {
      status: 'Configuration incomplete',
      tableChecked: null,
      rowCount: null,
      note: `Missing required backend Supabase environment variable(s): ${missingBackendVars.join(', ')}.`,
      diagnostics,
    };
  }

  const supabase = clientOverride !== undefined ? clientOverride : getSupabaseAdmin();
  if (!supabase) {
    return {
      status: 'Configuration incomplete',
      tableChecked: null,
      rowCount: null,
      note: 'Supabase server client could not be initialized.',
      diagnostics,
    };
  }

  try {
    // 1. Standard SDK read-only query targeting public.languages
    const primary = await supabase
      .schema('public')
      .from('languages')
      .select('code', { count: 'exact' })
      .limit(1);

    if (!primary.error) {
      return {
        status: 'Supabase connected',
        tableChecked: 'public.languages',
        rowCount: typeof primary.count === 'number' ? primary.count : 0,
        note: 'Read-only query against public.languages succeeded with RLS intact.',
        diagnostics,
      };
    }

    // 2. Capture exact sanitized HTTP/PostgREST response metadata via a read-only GET on public.languages
    const url = process.env.SUPABASE_URL!.trim().replace(/\/+$/, '');
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
    const headers: Record<string, string> = {
      apikey: serviceKey,
      Accept: 'application/json',
    };
    if (!serviceKey.startsWith('sb_secret_')) {
      headers.Authorization = `Bearer ${serviceKey}`;
    }

    let rawStatus: number | null = primary.status ?? null;
    let contentType: string | null = null;
    let responseServer: string | null = null;
    let rawBodySnippet: string | null = null;
    let parsedCode: string | null = primary.error.code || null;
    let parsedMessage: string | null = primary.error.message ? scrubSecrets(primary.error.message) : null;
    let parsedHint: string | null = primary.error.hint ? scrubSecrets(primary.error.hint) : null;
    let parsedDetails: string | null = primary.error.details ? scrubSecrets(primary.error.details) : null;

    try {
      const probe = await fetch(`${url}/rest/v1/languages?select=code&limit=1`, {
        method: 'GET',
        headers,
      });
      rawStatus = probe.status;
      contentType = probe.headers.get('content-type');
      responseServer = probe.headers.get('server');
      const bodyText = await probe.text();
      if (bodyText) {
        rawBodySnippet = scrubSecrets(bodyText);
        try {
          const j = JSON.parse(bodyText) as Record<string, unknown>;
          if (typeof j.code === 'string') parsedCode = j.code;
          if (typeof j.message === 'string') parsedMessage = scrubSecrets(j.message);
          if (typeof j.hint === 'string') parsedHint = scrubSecrets(j.hint);
          if (typeof j.details === 'string') parsedDetails = scrubSecrets(j.details);
        } catch {
          // Non-JSON body (e.g., HTML or plain text proxy/gateway error)
        }
      }
      // If omitting Authorization Bearer for sb_secret_ succeeded, record that clearly!
      if (probe.ok) {
        return {
          status: 'Supabase connected',
          tableChecked: 'public.languages',
          rowCount: null,
          note: 'Direct read-only query with apikey header succeeded, whereas default SDK query failed.',
          diagnostics,
        };
      }
    } catch (fetchErr) {
      rawBodySnippet = scrubSecrets(fetchErr instanceof Error ? fetchErr.message : String(fetchErr));
    }

    return {
      status: 'Supabase connection failed',
      tableChecked: 'public.languages',
      rowCount: null,
      note: parsedMessage || `HTTP ${rawStatus ?? 'unknown'} error querying public.languages.`,
      diagnostics,
      errorDetails: {
        httpStatus: rawStatus,
        contentType,
        responseServer,
        code: parsedCode,
        message: parsedMessage,
        hint: parsedHint,
        details: parsedDetails,
        rawBodySnippet,
      },
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    return {
      status: 'Supabase connection failed',
      tableChecked: 'public.languages',
      rowCount: null,
      note: scrubSecrets(raw),
      diagnostics,
    };
  }
}

export interface AuthedRequest extends Request {
  supabaseUser?: User;
}

export async function attachOptionalUser(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    next();
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (!error && data.user) {
      req.supabaseUser = data.user;
    }
  } catch {
    // Proceed unauthenticated if token verification fails
  }
  next();
}

export function requireSupabaseUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!isSupabaseConfigured()) {
    res.status(503).json({
      error: 'Supabase backend is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in environment variables.',
    });
    return;
  }
  if (!req.supabaseUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}
