import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Database, MailCheck } from 'lucide-react';
import { GRADE_LEVELS, LANGUAGES } from '../data/curriculum';
import {
  createStarterSupabaseProfile,
  fetchProfileFromSupabase,
  mapSupabaseProfileRow,
} from '../lib/api';
import { isSupabaseClientConfigured, supabase } from '../lib/supabase';
import type { GradeLevel, StudentProfile } from '../types';

export interface ProfileSaveResult {
  ok: boolean;
  error?: string;
}

interface AuthViewProps {
  onAuthenticated: (profile: StudentProfile, source: 'supabase-loaded' | 'supabase-missing' | 'local') => void;
  onSkipToDashboard: () => void;
}

export function AuthView({ onAuthenticated, onSkipToDashboard }: AuthViewProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const switchMode = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode);
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const safeEmail = email.trim();
    if (!safeEmail || !safeEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (isSupabaseClientConfigured && supabase) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      setBusy(true);
      try {
        if (mode === 'signup') {
          const cleanName = name.trim() || safeEmail.split('@')[0];
          const { data, error: signErr } = await supabase.auth.signUp({
            email: safeEmail,
            password,
            options: { data: { display_name: cleanName } },
          });
          if (signErr) throw signErr;

          // If email confirmation is required, Supabase returns data.session === null.
          // Do not enter onboarding until a real authenticated session exists.
          if (!data.session || !data.user) {
            setPassword('');
            setNotice(
              'Account created! Please check your email and confirm your address before signing in. You can continue once confirmed.',
            );
            return;
          }

          const row = await fetchProfileFromSupabase(data.session.access_token);
          if (row) {
            onAuthenticated(
              mapSupabaseProfileRow(row, data.user.email ?? safeEmail),
              'supabase-loaded',
            );
          } else {
            onAuthenticated(
              createStarterSupabaseProfile({
                id: data.user.id,
                email: data.user.email ?? safeEmail,
                user_metadata: data.user.user_metadata,
                created_at: data.user.created_at,
              }),
              'supabase-missing',
            );
          }
        } else {
          const { data, error: signErr } = await supabase.auth.signInWithPassword({
            email: safeEmail,
            password,
          });
          if (signErr) throw signErr;
          if (!data.session || !data.user) {
            throw new Error('Could not establish an active session. Please try signing in again.');
          }

          // Always fetch the learner's real saved profile instead of writing hardcoded defaults.
          const row = await fetchProfileFromSupabase(data.session.access_token);
          if (row) {
            onAuthenticated(
              mapSupabaseProfileRow(row, data.user.email ?? safeEmail),
              'supabase-loaded',
            );
          } else {
            onAuthenticated(
              createStarterSupabaseProfile({
                id: data.user.id,
                email: data.user.email ?? safeEmail,
                user_metadata: data.user.user_metadata,
                created_at: data.user.created_at,
              }),
              'supabase-missing',
            );
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      } finally {
        setBusy(false);
      }
      return;
    }

    // Local browser profile fallback when Supabase credentials are not configured yet
    onAuthenticated(
      {
        id: `local_${Date.now()}`,
        displayName: name.trim() || safeEmail.split('@')[0] || 'Student',
        email: safeEmail,
        gradeLevel: 'Class 9',
        learningGoal: 'Build conceptual clarity across subjects.',
        primaryLanguage: 'en',
        bridgeLanguage: 'en',
        voiceEnabled: true,
        autoReadAloud: false,
        reducedMotion: false,
        onboardingDone: false,
        authMode: 'local',
        createdAt: new Date().toISOString(),
      },
      'local',
    );
  };

  return (
    <div className="mx-auto max-w-lg py-8">
      <div className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-lg shadow-blue-900/5 dark:border-slate-800 dark:bg-[#11192E] dark:shadow-none sm:p-8">
        <div className="mb-6 space-y-2">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {isSupabaseClientConfigured ? (mode === 'signup' ? 'Create Student Account' : 'Sign In') : 'Create Learner Profile'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isSupabaseClientConfigured
              ? 'Sign in with Supabase Auth to sync your progress, assessments, and textbook library.'
              : 'Set up your student profile to start learning immediately. Progress saves in this browser until Supabase environment variables are configured.'}
          </p>
        </div>

        {isSupabaseClientConfigured && (
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${mode === 'signup' ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${mode === 'signin' ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}`}
            >
              Sign In
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {(!isSupabaseClientConfigured || mode === 'signup') && (
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Student Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav, Sneha, Priya"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
              />
            </label>
          )}
          <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Email Address</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@example.com"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
            />
          </label>
          {isSupabaseClientConfigured && (
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Password</span>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
              />
            </label>
          )}

          {notice && (
            <div className="flex items-start gap-2.5 rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-2.5 text-xs text-cyan-900 dark:border-teal-500/40 dark:bg-teal-500/10 dark:text-teal-100">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700 dark:text-teal-300" />
              <div className="space-y-1.5">
                <p className="leading-relaxed">{notice}</p>
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-semibold text-cyan-800 underline-offset-2 hover:underline dark:text-teal-300"
                >
                  Go to Sign In
                </button>
              </div>
            </div>
          )}

          {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-transform hover:-translate-y-0.5 disabled:opacity-60"
          >
            {busy
              ? 'Please wait...'
              : isSupabaseClientConfigured
                ? mode === 'signin'
                  ? 'Sign In'
                  : 'Create Account'
                : 'Continue to Onboarding'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <button
          type="button"
          onClick={onSkipToDashboard}
          className="mt-4 w-full text-center text-xs font-medium text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Skip for now and explore as guest
        </button>

        {!isSupabaseClientConfigured && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#0B1020] dark:text-slate-400">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-200">
              <Database className="h-3.5 w-3.5 text-cyan-600 dark:text-teal-400" />
              Supabase SQL Integration Ready
            </div>
            <p className="leading-relaxed">
              Schema migrations and Row Level Security policies are ready in <span className="font-mono text-slate-800 dark:text-slate-300">supabase/migrations/</span>. Add <span className="font-mono text-slate-800 dark:text-slate-300">VITE_SUPABASE_URL</span>, <span className="font-mono text-slate-800 dark:text-slate-300">VITE_SUPABASE_ANON_KEY</span>, <span className="font-mono text-slate-800 dark:text-slate-300">SUPABASE_URL</span>, and <span className="font-mono text-slate-800 dark:text-slate-300">SUPABASE_SERVICE_ROLE_KEY</span> to enable cloud Auth, PostgreSQL sync, and Storage.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

interface OnboardingViewProps {
  profile: StudentProfile;
  onComplete: (updated: StudentProfile) => Promise<ProfileSaveResult>;
}

export function OnboardingView({ profile, onComplete }: OnboardingViewProps) {
  const [name, setName] = useState(profile.displayName);
  const [grade, setGrade] = useState<GradeLevel>(profile.gradeLevel);
  const [lang, setLang] = useState(profile.primaryLanguage);
  const [bridge, setBridge] = useState(profile.bridgeLanguage);
  const [goal, setGoal] = useState(profile.learningGoal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(profile.displayName);
    setGrade(profile.gradeLevel);
    setLang(profile.primaryLanguage);
    setBridge(profile.bridgeLanguage);
    setGoal(profile.learningGoal);
  }, [profile]);

  const handleFinish = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const result = await onComplete({
        ...profile,
        displayName: name.trim() || 'Student',
        gradeLevel: grade,
        primaryLanguage: lang,
        bridgeLanguage: bridge,
        learningGoal: goal.trim() || 'Master core concepts in my preferred language.',
        onboardingDone: true,
      });
      if (!result.ok) {
        setError(result.error || 'Could not save your onboarding preferences. Please try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleFinish} className="mx-auto max-w-3xl space-y-8 py-4">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">Personalize Your Learning Universe</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Bhasha Bot and MindTrace adapt explanations, examples, and practice questions to your language and level.
        </p>
      </div>

      <div className="grid gap-5 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#11192E] sm:grid-cols-2">
        <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Your Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
          />
        </label>
        <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Class / Level</span>
          <select
            value={grade}
            onChange={(e) => setGrade(e.target.value as GradeLevel)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
          >
            {GRADE_LEVELS.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 sm:col-span-2">
          <span>Learning Goal (optional)</span>
          <input
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="e.g. Build strong basics in Physics and Algebra before board exams"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
          />
        </label>
      </div>

      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">Preferred Explanation Language</h2>
        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {LANGUAGES.map((l) => {
            const active = lang === l.code;
            return (
              <button
                key={l.code}
                type="button"
                onClick={() => setLang(l.code)}
                className={`rounded-2xl border p-3 text-left transition-all ${
                  active
                    ? 'border-blue-500 bg-blue-50 text-blue-950 shadow-sm dark:bg-blue-600/15 dark:text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-slate-800 dark:bg-[#11192E] dark:text-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-semibold text-slate-900 dark:text-white">{l.nativeName}</span>
                  {active && <Check className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{l.name}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/80 pt-6 dark:border-slate-800">
        <label className="flex items-center gap-3 text-xs font-medium text-slate-700 dark:text-slate-300">
          <span>Bridge language for technical terms:</span>
          <select
            value={bridge}
            onChange={(e) => setBridge(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-[#11192E] dark:text-white"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-transform hover:-translate-y-0.5 disabled:opacity-60"
        >
          {saving ? 'Saving Profile...' : 'Enter Dashboard'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200">
          {error}
        </p>
      )}
    </form>
  );
}

interface LanguageSelectionViewProps {
  primaryLanguage: string;
  bridgeLanguage: string;
  onChangePrimary: (code: string) => void;
  onChangeBridge: (code: string) => void;
  onOpenMentor: () => void;
}

export function LanguageSelectionView({
  primaryLanguage,
  bridgeLanguage,
  onChangePrimary,
  onChangeBridge,
  onOpenMentor,
}: LanguageSelectionViewProps) {
  const active = LANGUAGES.find((l) => l.code === primaryLanguage) ?? LANGUAGES[0];
  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">Multilingual Engine</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Select your primary explanation language and optional bridge language. Technical terms keep exact scientific meaning across every language.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenMentor}
          className="self-start rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5 md:self-auto"
        >
          Ask Bhasha Bot in {active.name}
        </button>
      </div>

      <div className="rounded-3xl border border-blue-200/70 bg-gradient-to-br from-blue-50 via-white to-cyan-50 p-6 shadow-sm dark:border-slate-800 dark:from-[#131C33] dark:via-[#11192E] dark:to-[#132033]">
        <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">Active Primary Language · {active.script} script</p>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {active.nativeName} <span className="text-base font-normal text-slate-500 dark:text-slate-400">({active.name})</span>
            </h2>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-300" dir={active.rtl ? 'rtl' : 'ltr'}>
              {active.sampleGreeting}
            </p>
          </div>
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <span>Bridge language</span>
            <select
              value={bridgeLanguage}
              onChange={(e) => onChangeBridge(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.name}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">{active.regionNote}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {LANGUAGES.map((lang) => {
          const isSelected = lang.code === primaryLanguage;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => onChangePrimary(lang.code)}
              className={`card-lift flex flex-col justify-between rounded-2xl border p-5 text-left transition-colors ${
                isSelected
                  ? 'border-blue-500 bg-blue-50 shadow-sm dark:bg-blue-600/12'
                  : 'border-slate-200/80 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-[#11192E] dark:hover:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xl font-semibold text-slate-900 dark:text-white">{lang.nativeName}</p>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{lang.script}</span>
                </div>
                <p className="mt-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300">{lang.name}</p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{lang.regionNote}</p>
              </div>
              <p className="mt-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {lang.supportTier === 'experimental'
                  ? 'Experimental dialect support · Tested cautiously'
                  : isSelected
                    ? 'Currently active'
                    : 'Click to switch'}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
