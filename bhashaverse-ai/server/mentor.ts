import type { SupabaseClient } from '@supabase/supabase-js';
import { CANONICAL_LESSONS } from './progress.ts';

export interface SupportedLanguage {
  code: string;
  name: string;
  nativeName: string;
  label: string;
  aliases: string[];
  nativeDirectives?: string[];
  experimental?: boolean;
}

export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    label: 'English',
    aliases: ['english', 'angrezi', 'angreji', 'inglish', 'eng'],
    nativeDirectives: ['अंग्रेज़ी', 'अंग्रेजी', 'इंग्लिश', 'ইংরেজি', 'ஆங்கிலம்', 'ఇంగ్లీష్', 'इंग्रजी'],
  },
  {
    code: 'hi',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    label: 'Hindi (हिन्दी)',
    aliases: ['hindi', 'hindee', 'hinglish'],
    nativeDirectives: ['हिन्दी', 'हिंदी'],
  },
  {
    code: 'bho',
    name: 'Bhojpuri',
    nativeName: 'भोजपुरी',
    label: 'Bhojpuri (भोजपुरी)',
    aliases: ['bhojpuri', 'bhojpuree'],
    nativeDirectives: ['भोजपुरी'],
    experimental: true,
  },
  {
    code: 'bn',
    name: 'Bengali',
    nativeName: 'বাংলা',
    label: 'Bengali (বাংলা)',
    aliases: ['bengali', 'bangla'],
    nativeDirectives: ['বাংলা', 'বাংলায়', 'बंगाली'],
  },
  {
    code: 'ta',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    label: 'Tamil (தமிழ்)',
    aliases: ['tamil', 'tamizh'],
    nativeDirectives: ['தமிழ்', 'தமிழில்', 'तमिल'],
  },
  {
    code: 'te',
    name: 'Telugu',
    nativeName: 'తెలుగు',
    label: 'Telugu (తెలుగు)',
    aliases: ['telugu'],
    nativeDirectives: ['తెలుగు', 'తెలుగులో', 'तेलुगु'],
  },
  {
    code: 'mr',
    name: 'Marathi',
    nativeName: 'मराठी',
    label: 'Marathi (मराठी)',
    aliases: ['marathi'],
    nativeDirectives: ['मराठी', 'मराठीत'],
  },
  {
    code: 'gu',
    name: 'Gujarati',
    nativeName: 'ગુજરાતી',
    label: 'Gujarati (ગુજરાતી)',
    aliases: ['gujarati', 'gujrati'],
    nativeDirectives: ['ગુજરાતી', 'ગુજરાતીમાં', 'गुजराती'],
  },
  {
    code: 'pa',
    name: 'Punjabi',
    nativeName: 'ਪੰਜਾਬੀ',
    label: 'Punjabi (ਪੰਜਾਬੀ)',
    aliases: ['punjabi', 'panjabi'],
    nativeDirectives: ['ਪੰਜਾਬੀ', 'पंजाबी'],
  },
  {
    code: 'kn',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    label: 'Kannada (ಕನ್ನಡ)',
    aliases: ['kannada'],
    nativeDirectives: ['ಕನ್ನಡ', 'ಕನ್ನಡದಲ್ಲಿ', 'कन्नड़'],
  },
  {
    code: 'ml',
    name: 'Malayalam',
    nativeName: 'മലയാളം',
    label: 'Malayalam (മലയാളം)',
    aliases: ['malayalam'],
    nativeDirectives: ['മലയാളം', 'മലയാളത്തിൽ', 'मलयालम'],
  },
  {
    code: 'or',
    name: 'Odia',
    nativeName: 'ଓଡ଼ିଆ',
    label: 'Odia (ଓଡ଼ିଆ)',
    aliases: ['odia', 'oriya'],
    nativeDirectives: ['ଓଡ଼ିଆ', 'ଓଡ଼ିଆରେ', 'ओड़िया', 'उड़िया'],
  },
  {
    code: 'as',
    name: 'Assamese',
    nativeName: 'অসমীয়া',
    label: 'Assamese (অসমীয়া)',
    aliases: ['assamese', 'axomiya'],
    nativeDirectives: ['অসমীয়া', 'অসমীয়াত', 'असमिया'],
  },
  {
    code: 'ur',
    name: 'Urdu',
    nativeName: 'اردو',
    label: 'Urdu (اردو)',
    aliases: ['urdu'],
    nativeDirectives: ['اردو', 'उर्दू'],
  },
  {
    code: 'sa',
    name: 'Sanskrit',
    nativeName: 'संस्कृतम्',
    label: 'Sanskrit (संस्कृतम्)',
    aliases: ['sanskrit', 'sanskritam'],
    nativeDirectives: ['संस्कृतम्', 'संस्कृत', 'संस्कृते'],
    experimental: true,
  },
];

export const LANGUAGE_BY_CODE: Record<string, SupportedLanguage> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((lang) => [lang.code, lang]),
);

export const LANGUAGE_MAP: Record<string, string> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((lang) => [lang.code, lang.label]),
);

export interface ResolvedResponseLanguage {
  code: string;
  name: string;
  label: string;
  source: 'explicit_request' | 'selected_preference';
  selectedPreferenceCode: string;
  selectedPreferenceLabel: string;
  bridgeCode: string;
  bridgeLabel: string;
  experimental: boolean;
}

const DIRECTIVE_PREFIX_RE =
  /\b(?:in|into|to|using|use|speak|reply|respond|answer|explain|write|translate|teach|switch|change|continue|tell|say)(?:\s+(?:this|it|me|that|back|now|again|everything|please|simply|clearly|briefly|only|all|from\s+now\s+on))*\s+(?:in|into|to)?\s*$/i;

const FROM_PREFIX_RE = /\bfrom\s+$/i;

const NEGATION_PREFIX_RE =
  /\b(?:not|no|don'?t|do\s+not|never|stop|avoid|instead\s+of|rather\s+than|without|quit|no\s+more)\b(?:\s+\w+){0,3}\s*$/i;

const ROMANIZED_POSTPOSITION_RE =
  /^\s*(?:mein|me|mai|main|madhye|madhe|la|lo|te|ma|vich|vichch|alli|yil|re|bhasha\s*(?:mein|me|mai)?|language(?:\s+only|\s+please)?|only|please|batao|bataiye|batai|bata|samjhao|samjhaiye|samjha|likho|likhi|likhiye|bolo|boli|boliye|jawab)\b/i;

const NEGATION_SUFFIX_RE =
  /^\s*(?:(?:mein|me|mai|main)\s+)?(?:nahi|nahin|nai|na|mat|no|not|naahi|nahii)\b/i;

const NATIVE_POSTPOSITION_RE =
  /^\s*(?:में|मे|मा|मध्ये|मधे|তে|য়|য়়|ত|ত্|இல்|ல்|లో|मध्ये|માં|ਵਿੱਚ|ਵਿਚ|ಅಲ್ಲಿ|യിൽ|ରେ|ৰ|ত|میں|े|म्)?\s*(?:नहीं|नही|नाही|ना|মত|না|নয়|வேண்டாம்|వద్దు|नको|નથી|ਨਹੀਂ|ಬೇಡ|വേണ്ട|ନାହିଁ|নহয়|نہیں)?/u;

const NATIVE_NEGATIVE_WORDS = ['नहीं', 'नही', 'नाही', 'मत', 'না', 'নয়', 'வேண்டாம்', 'వద్దు', 'नको', 'નથી', 'ਨਹੀਂ', 'ಬೇಡ', 'വേണ്ട', 'ନାହିଁ', 'নহয়', 'نہیں'];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWholeLatinMatch(text: string, start: number, end: number): boolean {
  const before = start > 0 ? text[start - 1] : '';
  const after = end < text.length ? text[end] : '';
  return !/[a-z0-9]/i.test(before) && !/[a-z0-9]/i.test(after);
}

/**
 * Detects if the user's message explicitly requests a response language.
 * Works uniformly across all 15 supported languages (no hardcoded language priority).
 * Respects negation ("not in X, in Y", "X mein nahi, Y mein") and "from X to Y".
 */
export function detectExplicitLanguageRequest(message: string): SupportedLanguage | null {
  const raw = message.trim();
  if (!raw) return null;

  // Handle ultra-short single-language replies like "English" or "English please" or "हिन्दी"
  const compact = raw.replace(/[.!?,;:]+$/g, '').trim();
  for (const lang of SUPPORTED_LANGUAGES) {
    const candidates = [...lang.aliases, lang.name.toLowerCase(), lang.nativeName, ...(lang.nativeDirectives ?? [])];
    for (const term of candidates) {
      const normalizedCompact = compact.toLowerCase();
      if (normalizedCompact === term.toLowerCase() || normalizedCompact === `${term.toLowerCase()} please`) {
        return lang;
      }
    }
  }

  const hits: Array<{ index: number; lang: SupportedLanguage }> = [];

  for (const lang of SUPPORTED_LANGUAGES) {
    // 1. Latin aliases (English, Hindi, Bhojpuri, Tamil, etc.)
    const latinTerms = Array.from(new Set([lang.name.toLowerCase(), ...lang.aliases]));
    for (const term of latinTerms) {
      const re = new RegExp(escapeRegex(term), 'gi');
      let match: RegExpExecArray | null;
      while ((match = re.exec(raw)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        if (!isWholeLatinMatch(raw, start, end)) continue;

        const prefix = raw.slice(Math.max(0, start - 60), start);
        const suffix = raw.slice(end, Math.min(raw.length, end + 40));

        // Skip negated mentions ("don't use X", "not in X", "X mein nahi") and source language ("from X to Y")
        if (NEGATION_PREFIX_RE.test(prefix) || FROM_PREFIX_RE.test(prefix) || NEGATION_SUFFIX_RE.test(suffix)) {
          continue;
        }

        const hasDirectivePrefix = DIRECTIVE_PREFIX_RE.test(prefix);
        const hasPostpositionSuffix = ROMANIZED_POSTPOSITION_RE.test(suffix);

        if (hasDirectivePrefix || hasPostpositionSuffix) {
          // Ensure negation applies to THIS directive phrase without crossing into a later positive clause
          const immediateNegation =
            /\b(?:not|no|don'?t|do\s+not|never|stop|avoid|instead\s+of|rather\s+than)\s+(?:reply|respond|answer|explain|write|speak|use|using|talk)?\s*(?:in|into|to)?\s*$/i;
          if (immediateNegation.test(prefix)) {
            continue;
          }
          // Skip "what is the <lang> word/meaning/translation"
          if (/^\s*(?:word|meaning|translation|term|grammar|alphabet|script)\b/i.test(suffix) && !hasDirectivePrefix) {
            continue;
          }
          hits.push({ index: start, lang });
        }
      }
    }

    // 2. Native-script names & directives (e.g., हिन्दी में, भोजपुरी में, अंग्रेजी में, தமிழில்)
    const nativeTerms = Array.from(new Set([lang.nativeName, ...(lang.nativeDirectives ?? [])])).filter(
      (t) => !/^[a-z]+$/i.test(t),
    );
    for (const term of nativeTerms) {
      let fromIdx = 0;
      while (fromIdx < raw.length) {
        const start = raw.indexOf(term, fromIdx);
        if (start === -1) break;
        const end = start + term.length;
        fromIdx = end;

        const prefix = raw.slice(Math.max(0, start - 32), start);
        const suffix = raw.slice(end, Math.min(raw.length, end + 32));

        const negatedAfter = NATIVE_NEGATIVE_WORDS.some((w) => suffix.includes(w));
        const negatedBefore = /\b(?:not|no|don'?t|never|stop|avoid)\b/i.test(prefix) || NATIVE_NEGATIVE_WORDS.some((w) => prefix.includes(w));
        if (negatedAfter || negatedBefore) continue;

        const hasEnglishPrefix = DIRECTIVE_PREFIX_RE.test(prefix);
        const hasNativeDirective =
          NATIVE_POSTPOSITION_RE.test(suffix) &&
          /(?:में|मे|मा|मध्ये|मधे|তে|য়|ত|இல்|ல்|లో|માં|ਵਿੱਚ|ਵਿਚ|ಅಲ್ಲಿ|യിൽ|ରେ|ৰ|میں|संस्कृते|বলা|বল|समझा|बता|लिख|जवाब|उत्तर|कह|सांग|చెప్ప|சொல்|ಹೇಳ|പറയ|କୁହ|কও|بتا|वद|please|only)/u.test(
            term + suffix,
          );

        if (hasEnglishPrefix || hasNativeDirective) {
          hits.push({ index: start, lang });
        }
      }
    }
  }

  if (hits.length === 0) return null;

  // Choose the LAST positive directive in the message ("from X to Y" -> Y, "not X, actually Y" -> Y)
  hits.sort((a, b) => a.index - b.index);
  return hits[hits.length - 1].lang;
}

export function resolveResponseLanguage(params: {
  message: string;
  selectedLanguage?: unknown;
  bridgeLanguage?: unknown;
}): ResolvedResponseLanguage {
  const selectedCode =
    typeof params.selectedLanguage === 'string' && LANGUAGE_BY_CODE[params.selectedLanguage]
      ? params.selectedLanguage
      : 'en';
  const selectedLang = LANGUAGE_BY_CODE[selectedCode];

  const bridgeCode =
    typeof params.bridgeLanguage === 'string' && LANGUAGE_BY_CODE[params.bridgeLanguage]
      ? params.bridgeLanguage
      : 'en';
  const bridgeLang = LANGUAGE_BY_CODE[bridgeCode];

  const explicit = detectExplicitLanguageRequest(params.message);
  const effective = explicit ?? selectedLang;

  // Pick a helpful bilingual gloss language that differs from the effective reply language when possible
  const effectiveBridge =
    effective.code === bridgeLang.code && effective.code !== 'en'
      ? LANGUAGE_BY_CODE.en
      : bridgeLang;

  return {
    code: effective.code,
    name: effective.name,
    label: effective.label,
    source: explicit ? 'explicit_request' : 'selected_preference',
    selectedPreferenceCode: selectedLang.code,
    selectedPreferenceLabel: selectedLang.label,
    bridgeCode: effectiveBridge.code,
    bridgeLabel: effectiveBridge.label,
    experimental: Boolean(effective.experimental),
  };
}

export function buildMentorLanguageInstructions(resolved: ResolvedResponseLanguage): string {
  const priorityLine =
    resolved.source === 'explicit_request'
      ? `MANDATORY LANGUAGE FOR THIS TURN: Respond in ${resolved.label}. The student explicitly requested ${resolved.label} in their latest message — this overrides both the saved language preference (${resolved.selectedPreferenceLabel}) and the language of any earlier messages in this conversation.`
      : `MANDATORY LANGUAGE FOR THIS TURN: Respond in ${resolved.label} (the student's currently selected language preference). Ignore the language of any earlier assistant messages in the conversation history if they differ from ${resolved.label}.`;

  const bilingualRule =
    resolved.code === resolved.bridgeCode
      ? `Preserve standard scientific, mathematical, and programming terminology accurately.`
      : `Preserve standard scientific, mathematical, and programming terminology accurately, and include concise bilingual technical terms in ${resolved.bridgeLabel} in parentheses when useful.`;

  const experimentalRule = resolved.experimental
    ? `Because ${resolved.name} is an experimental regional/classical language tier, use natural, respectful phrasing and include a brief honest note in languageAccuracyNote when a modern technical term is approximated using ${resolved.bridgeLabel} or standard academic vocabulary.`
    : `Write naturally and accurately in ${resolved.label}. Do NOT switch into or mix in unrelated regional languages unless the student asks for them.`;

  return `${priorityLine}\n- ${bilingualRule}\n- ${experimentalRule}`;
}

export function buildMentorTurnPrompt(params: {
  history: string;
  message: string;
  resolved: ResolvedResponseLanguage;
}): string {
  const reason =
    params.resolved.source === 'explicit_request'
      ? 'explicitly requested in this message — override previous conversation language and saved preference'
      : 'currently selected preference — ignore any different language used in earlier replies';

  const historyBlock = params.history ? `Conversation so far:\n${params.history}\n\n` : '';
  return `${historyBlock}Student message: ${params.message}\n\n[Required response language for this reply: ${params.resolved.label} (${reason}).]`;
}

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_MASCOT_STATES = new Set([
  'idle',
  'speaking',
  'thinking',
  'listening',
  'celebrating',
  'encouraging',
]);

export const SUBJECT_TO_ID: Record<string, string> = {
  science: 'science',
  math: 'math',
  mathematics: 'math',
  coding: 'coding',
  language: 'language',
  'general knowledge': 'gk',
  gk: 'gk',
};

export interface AiSessionRow {
  id: string;
  user_id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  language_code: string;
  created_at: string;
  updated_at: string;
}

export interface AiMessageRow {
  id: string;
  session_id: string;
  role: 'user' | 'assistant';
  content: string;
  detected_language: string | null;
  mascot_state: string | null;
  key_terms: Array<{ term: string; meaning: string }>;
  created_at: string;
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

export function resolveSubjectId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  return SUBJECT_TO_ID[raw.trim().toLowerCase()] ?? null;
}

export function resolveTopicId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return CANONICAL_LESSONS[trimmed] ? trimmed : null;
}

export function sanitizeMascotState(raw: unknown): 'idle' | 'speaking' | 'thinking' | 'listening' | 'celebrating' | 'encouraging' {
  if (typeof raw === 'string' && ALLOWED_MASCOT_STATES.has(raw)) {
    return raw as 'idle' | 'speaking' | 'thinking' | 'listening' | 'celebrating' | 'encouraging';
  }
  return 'speaking';
}

export function sanitizeKeyTerms(raw: unknown): Array<{ term: string; meaning: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 12)
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const obj = item as Record<string, unknown>;
      return {
        term: String(obj.term ?? '').trim().slice(0, 80),
        meaning: String(obj.meaning ?? '').trim().slice(0, 320),
      };
    })
    .filter((kt) => kt.term.length > 0 && kt.meaning.length > 0);
}

export function deriveSessionTitle(message: string): string {
  const cleaned = message.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Learning Conversation';
  return cleaned.length > 60 ? `${cleaned.slice(0, 57).trim()}...` : cleaned;
}

export async function getOwnedSessionOrError(
  supabase: SupabaseClient,
  sessionId: unknown,
  uid: string,
): Promise<
  | { ok: true; session: AiSessionRow }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  if (!isValidUuid(sessionId)) {
    return { ok: false, status: 400, error: 'Invalid conversation session ID.' };
  }

  const { data, error } = await supabase
    .from('ai_sessions')
    .select('id, user_id, subject_id, topic_id, title, language_code, created_at, updated_at')
    .eq('id', sessionId.trim())
    .maybeSingle();

  if (error) {
    return { ok: false, status: 500, error: 'Could not verify conversation ownership.' };
  }
  if (!data) {
    return { ok: false, status: 404, error: 'Conversation not found.' };
  }
  if (String(data.user_id) !== uid) {
    return { ok: false, status: 403, error: 'You do not have permission to access this conversation.' };
  }

  return { ok: true, session: data as AiSessionRow };
}

export async function listUserSessions(
  supabase: SupabaseClient,
  uid: string,
): Promise<Array<Omit<AiSessionRow, 'user_id'>>> {
  const { data, error } = await supabase
    .from('ai_sessions')
    .select('id, subject_id, topic_id, title, language_code, created_at, updated_at')
    .eq('user_id', uid)
    .order('updated_at', { ascending: false })
    .limit(50);

  if (error) throw error;
  return (data ?? []) as Array<Omit<AiSessionRow, 'user_id'>>;
}

export async function createUserSession(
  supabase: SupabaseClient,
  uid: string,
  params: {
    title?: unknown;
    subject?: unknown;
    topicId?: unknown;
    languageCode?: unknown;
    allowedLanguages: Record<string, string>;
  },
): Promise<Omit<AiSessionRow, 'user_id'>> {
  const safeLang =
    typeof params.languageCode === 'string' && params.allowedLanguages[params.languageCode]
      ? params.languageCode
      : 'en';
  const safeTopicId = resolveTopicId(params.topicId);
  const safeSubjectId =
    safeTopicId && CANONICAL_LESSONS[safeTopicId]
      ? CANONICAL_LESSONS[safeTopicId].subjectId
      : resolveSubjectId(params.subject);
  const rawTitle = typeof params.title === 'string' ? params.title.trim() : '';
  const safeTitle = (rawTitle || 'Learning Conversation').slice(0, 120);

  const { data, error } = await supabase
    .from('ai_sessions')
    .insert({
      user_id: uid,
      subject_id: safeSubjectId,
      topic_id: safeTopicId,
      title: safeTitle,
      language_code: safeLang,
    })
    .select('id, subject_id, topic_id, title, language_code, created_at, updated_at')
    .single();

  if (error || !data) throw error ?? new Error('Insert failed');
  return data as Omit<AiSessionRow, 'user_id'>;
}

export async function listSessionMessages(
  supabase: SupabaseClient,
  uid: string,
  sessionId: string,
): Promise<
  | { ok: true; session: Omit<AiSessionRow, 'user_id'>; messages: AiMessageRow[] }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  const owned = await getOwnedSessionOrError(supabase, sessionId, uid);
  if (!owned.ok) return owned;

  const { data, error } = await supabase
    .from('ai_messages')
    .select('id, session_id, role, content, detected_language, mascot_state, key_terms, created_at')
    .eq('session_id', owned.session.id)
    .eq('user_id', uid)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) {
    return { ok: false, status: 500, error: 'Could not load conversation messages.' };
  }

  const { user_id: _omit, ...publicSession } = owned.session;
  return {
    ok: true,
    session: publicSession,
    messages: (data ?? []) as AiMessageRow[],
  };
}

export async function deleteUserSession(
  supabase: SupabaseClient,
  uid: string,
  sessionId: string,
): Promise<
  | { ok: true }
  | { ok: false; status: 400 | 403 | 404 | 500; error: string }
> {
  const owned = await getOwnedSessionOrError(supabase, sessionId, uid);
  if (!owned.ok) return owned;

  const { error } = await supabase
    .from('ai_sessions')
    .delete()
    .eq('id', owned.session.id)
    .eq('user_id', uid);

  if (error) {
    return { ok: false, status: 500, error: 'Could not delete conversation.' };
  }
  return { ok: true };
}

// Short-lived in-memory deduplication cache so retried chat submissions do not
// insert duplicate messages or award duplicate XP.
const DEDUP_TTL_MS = 5 * 60_000;
const DEDUP_MAX_ENTRIES = 500;
const recentMentorResponses = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

function pruneDedupCache(now: number) {
  if (recentMentorResponses.size < DEDUP_MAX_ENTRIES) return;
  for (const [k, v] of recentMentorResponses.entries()) {
    if (v.expiresAt <= now) recentMentorResponses.delete(k);
  }
  if (recentMentorResponses.size >= DEDUP_MAX_ENTRIES) {
    const oldestKey = recentMentorResponses.keys().next().value;
    if (oldestKey) recentMentorResponses.delete(oldestKey);
  }
}

export function buildDedupKey(uid: string, sessionId: string, clientRequestId: unknown): string | null {
  if (typeof clientRequestId !== 'string') return null;
  const trimmed = clientRequestId.trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(trimmed)) return null;
  return `${uid}:${sessionId}:${trimmed}`;
}

export function getCachedMentorResponse(key: string): Record<string, unknown> | null {
  const hit = recentMentorResponses.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    recentMentorResponses.delete(key);
    return null;
  }
  return hit.payload;
}

export function cacheMentorResponse(key: string, payload: Record<string, unknown>): void {
  const now = Date.now();
  pruneDedupCache(now);
  recentMentorResponses.set(key, { expiresAt: now + DEDUP_TTL_MS, payload });
}
