import { useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  BrainCircuit,
  Compass,
  FlaskConical,
  GitBranch,
  Globe2,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Orbit,
  RefreshCw,
  Settings,
  Sun,
  User,
  X,
} from 'lucide-react';
import { SUBJECT_WORLDS, TOPICS, getLanguageByCode, getTopicById } from './data/curriculum';
import {
  applyAssessmentRecorded,
  applyCloudProgressSnapshot,
  applyLessonCompleted,
  applyMentorQuestion,
  applyProfileUpdate,
  applyTextbookQuery,
  applyVisualizationExplored,
  calculateGuestQuizXp,
  clearLearningState,
  getInitialState,
  loadLearningState,
  saveLearningState,
} from './lib/storage';
import {
  completeLessonInSupabase,
  createStarterSupabaseProfile,
  fetchProfileFromSupabase,
  fetchProgressFromSupabase,
  mapSupabaseProfileRow,
  recordAssessmentInSupabase,
  recordVisualizationInSupabase,
  syncProfileToSupabase,
} from './lib/api';
import { isSupabaseClientConfigured, supabase } from './lib/supabase';
import { useTheme } from './lib/theme';
import { LandingPage } from './components/LandingPage';
import { AuthView, LanguageSelectionView, OnboardingView, type ProfileSaveResult } from './components/AuthOnboardingViews';
import { DashboardView } from './components/DashboardView';
import {
  LessonView,
  SubjectExplorationView,
  UniverseView,
  VisualizationsView,
} from './components/UniverseAndSubjectsViews';
import { MentorView } from './components/MentorView';
import { AssessmentView } from './components/AssessmentView';
import { TextbookView } from './components/TextbookView';
import { LearningPathView } from './components/LearningPathView';
import { SmartRevisionView } from './components/SmartRevisionView';
import { DoubtSolverDrawer } from './components/DoubtSolverDrawer';
import { CelebrationToast } from './components/CelebrationToast';
import {
  AchievementsView,
  ProfileView,
  ProgressView,
  SettingsView,
} from './components/ProgressAndAccountViews';
import type { VisualizationKey } from './components/ConceptVisualizations';
import type { LearningState, MentorMessage, PageId, StudentProfile, SubjectId } from './types';

function createGuestProfile(langCode = 'en'): StudentProfile {
  return {
    id: `guest_${Date.now()}`,
    displayName: 'Student',
    email: 'guest@local.bhashaverse',
    gradeLevel: 'Class 9',
    learningGoal: 'Understand concepts clearly without language barriers.',
    primaryLanguage: langCode,
    bridgeLanguage: 'en',
    voiceEnabled: true,
    autoReadAloud: false,
    reducedMotion: false,
    onboardingDone: true,
    authMode: 'local',
    createdAt: new Date().toISOString(),
  };
}

const PRIMARY_NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof Home }> = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'mentor', label: 'AI Tutor', icon: MessageSquare },
  { id: 'learning-path', label: 'Learning Path', icon: GitBranch },
  { id: 'subjects', label: 'Subjects', icon: Compass },
  { id: 'textbook', label: 'My Textbooks', icon: BookOpen },
  { id: 'visualizations', label: 'Interactive Labs', icon: FlaskConical },
  { id: 'assessment', label: 'Quiz Arena', icon: BrainCircuit },
  { id: 'revision', label: 'Smart Revision', icon: RefreshCw },
];

const SECONDARY_NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof Home }> = [
  { id: 'universe', label: '3D Universe', icon: Orbit },
  { id: 'progress', label: 'My Progress', icon: BarChart3 },
  { id: 'achievements', label: 'Badges', icon: Award },
  { id: 'languages', label: 'Languages', icon: Globe2 },
];

const NAV_ITEMS = [...PRIMARY_NAV_ITEMS, ...SECONDARY_NAV_ITEMS];

const MOBILE_BOTTOM_NAV: Array<{ id: PageId; label: string; icon: typeof Home }> = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'mentor', label: 'AI Tutor', icon: MessageSquare },
  { id: 'textbook', label: 'Textbooks', icon: BookOpen },
  { id: 'assessment', label: 'Quizzes', icon: BrainCircuit },
];

interface DoubtDrawerState {
  open: boolean;
  subject: string;
  topicId: string | null;
  lessonTitle?: string;
  lessonOverview?: string;
}

interface CelebrationState {
  id: number;
  title: string;
  subtitle?: string;
  xpEarned?: number;
  kind: 'lesson' | 'badge' | 'quiz';
}

export default function App() {
  const [theme, setTheme, toggleTheme] = useTheme();
  const [state, setState] = useState<LearningState>(() => loadLearningState());
  const [page, setPage] = useState<PageId>('landing');
  const [selectedSubject, setSelectedSubject] = useState<SubjectId>('science');
  const [selectedTopicId, setSelectedTopicId] = useState<string>(TOPICS[0].id);
  const [activeViz, setActiveViz] = useState<VisualizationKey>('solar-system');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileSyncError, setProfileSyncError] = useState('');
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState('');
  const [guestMentorMessages, setGuestMentorMessages] = useState<MentorMessage[]>([]);
  const [activeMentorSessionId, setActiveMentorSessionId] = useState<string | null>(null);
  const [hasChosenTopic, setHasChosenTopic] = useState(false);
  const [doubtDrawer, setDoubtDrawer] = useState<DoubtDrawerState>({
    open: false,
    subject: 'General',
    topicId: null,
  });
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);

  const activeSupabaseUserIdRef = useRef<string | null>(null);
  const profileRef = useRef<StudentProfile | null>(state.profile);
  const pageRef = useRef<PageId>(page);

  useEffect(() => {
    // Keep browser localStorage strictly for guest/local mode so cloud accounts stay isolated
    if (state.profile?.authMode !== 'supabase') {
      saveLearningState(state);
    }
    profileRef.current = state.profile;
  }, [state]);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  const showCelebration = (
    title: string,
    opts?: { subtitle?: string; xpEarned?: number; kind?: 'lesson' | 'badge' | 'quiz' },
  ) => {
    setCelebration({
      id: Date.now(),
      title,
      subtitle: opts?.subtitle,
      xpEarned: opts?.xpEarned,
      kind: opts?.kind ?? 'lesson',
    });
  };

  const openDoubtSolver = (
    subject: string,
    opts?: { topicId?: string | null; lessonTitle?: string; lessonOverview?: string },
  ) => {
    setDoubtDrawer({
      open: true,
      subject,
      topicId: opts?.topicId ?? null,
      lessonTitle: opts?.lessonTitle,
      lessonOverview: opts?.lessonOverview,
    });
  };

  const refreshCloudProgress = async (accessToken?: string) => {
    setProgressLoading(true);
    setProgressError('');
    try {
      const snapshot = await fetchProgressFromSupabase(accessToken);
      setState((prev) => applyCloudProgressSnapshot(prev, snapshot));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load your saved progress.';
      setProgressError(`Progress sync failed: ${msg}`);
    } finally {
      setProgressLoading(false);
    }
  };

  // Restore persisted Supabase Auth session on startup and subscribe to auth changes
  useEffect(() => {
    if (!isSupabaseClientConfigured || !supabase) return;
    let cancelled = false;

    const hydrateFromSession = async (
      user: {
        id: string;
        email?: string;
        user_metadata?: Record<string, unknown>;
        created_at?: string;
      },
      accessToken: string,
    ) => {
      setProgressLoading(true);
      setProgressError('');
      try {
        const [row, snapshot] = await Promise.all([
          fetchProfileFromSupabase(accessToken),
          fetchProgressFromSupabase(accessToken),
        ]);
        if (cancelled) return;
        setProfileSyncError('');
        if (activeSupabaseUserIdRef.current !== user.id) {
          setGuestMentorMessages([]);
          setActiveMentorSessionId(null);
        }
        activeSupabaseUserIdRef.current = user.id;
        const prevAutoReadAloud =
          profileRef.current?.id === user.id ? profileRef.current.autoReadAloud : false;
        const hydrated = row
          ? mapSupabaseProfileRow(row, user.email ?? '', prevAutoReadAloud)
          : createStarterSupabaseProfile(user);
        setState(applyCloudProgressSnapshot({ ...getInitialState(), profile: hydrated }, snapshot));
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Could not load your saved profile and progress.';
        setProfileSyncError(`Sync failed: ${msg}`);
        setProgressError(`Progress sync failed: ${msg}`);
      } finally {
        if (!cancelled) setProgressLoading(false);
      }
    };

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setProfileSyncError(`Session check failed: ${error.message}`);
          return;
        }
        const session = data.session;
        if (session?.user && session.access_token) {
          void hydrateFromSession(session.user, session.access_token);
        } else if (profileRef.current?.authMode === 'supabase') {
          activeSupabaseUserIdRef.current = null;
          setGuestMentorMessages([]);
          setActiveMentorSessionId(null);
          clearLearningState();
          setState(getInitialState());
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Could not restore authentication session.';
        setProfileSyncError(msg);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        const wasSupabaseAuthed =
          activeSupabaseUserIdRef.current !== null || profileRef.current?.authMode === 'supabase';
        activeSupabaseUserIdRef.current = null;
        if (wasSupabaseAuthed) {
          setGuestMentorMessages([]);
          setActiveMentorSessionId(null);
          clearLearningState();
          setState(getInitialState());
          setProfileSyncError('');
          if (pageRef.current !== 'landing' && pageRef.current !== 'auth') {
            setPage('landing');
          }
        }
        return;
      }

      if (
        (event === 'SIGNED_IN' || event === 'USER_UPDATED') &&
        session?.user &&
        session.access_token
      ) {
        if (event === 'SIGNED_IN' && activeSupabaseUserIdRef.current === session.user.id) {
          return;
        }
        const user = session.user;
        const token = session.access_token;
        window.setTimeout(() => {
          if (!cancelled) {
            void hydrateFromSession(user, token);
          }
        }, 0);
      }
    });

    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const activeProfile: StudentProfile =
    state.profile ?? createGuestProfile(state.languagesUsed[0] || 'en');

  const navigate = (next: PageId) => {
    setPage(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const updateProfile = async (updated: StudentProfile): Promise<ProfileSaveResult> => {
    if (updated.authMode !== 'supabase') {
      setState((prev) => applyProfileUpdate(prev, updated));
      setProfileSyncError('');
      return { ok: true };
    }

    const previousProfile = profileRef.current;
    const languageChanged =
      updated.primaryLanguage !== previousProfile?.primaryLanguage ||
      updated.bridgeLanguage !== previousProfile?.bridgeLanguage;

    if (languageChanged) {
      setState((prev) => ({ ...prev, profile: updated }));
    }

    try {
      const saved = await syncProfileToSupabase({
        display_name: updated.displayName,
        grade_level: updated.gradeLevel,
        learning_goal: updated.learningGoal,
        primary_language: updated.primaryLanguage,
        bridge_language: updated.bridgeLanguage,
        voice_enabled: updated.voiceEnabled,
        reduced_motion: updated.reducedMotion,
        onboarding_done: updated.onboardingDone,
      });
      const mapped = mapSupabaseProfileRow(saved.profile, updated.email, updated.autoReadAloud);
      setState((prev) => ({ ...prev, profile: mapped }));
      setProfileSyncError('');
      if (updated.primaryLanguage !== previousProfile?.primaryLanguage) {
        void refreshCloudProgress();
      }
      return { ok: true };
    } catch (err) {
      if (languageChanged && previousProfile) {
        setState((prev) => ({ ...prev, profile: previousProfile }));
      }
      const message =
        err instanceof Error ? err.message : 'Could not sync your profile to Supabase.';
      setProfileSyncError(`Profile save failed: ${message}`);
      return { ok: false, error: message };
    }
  };

  const handleSignOut = async (): Promise<ProfileSaveResult> => {
    if (isSupabaseClientConfigured && supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) {
        const message = error.message || 'Could not sign out cleanly.';
        setProfileSyncError(`Sign out failed: ${message}`);
        return { ok: false, error: message };
      }
    }
    activeSupabaseUserIdRef.current = null;
    setGuestMentorMessages([]);
    setActiveMentorSessionId(null);
    setHasChosenTopic(false);
    clearLearningState();
    setState(getInitialState());
    setProfileSyncError('');
    setProgressError('');
    navigate('landing');
    return { ok: true };
  };

  const handleLanguageChange = (code: string) => {
    void updateProfile({ ...activeProfile, primaryLanguage: code });
  };

  const handleOpenSubject = (subjectId: SubjectId) => {
    setSelectedSubject(subjectId);
    navigate('subjects');
  };

  const handleOpenTopic = (topicId: string) => {
    const topic = getTopicById(topicId);
    if (topic) setSelectedSubject(topic.subjectId);
    setSelectedTopicId(topicId);
    setHasChosenTopic(true);
    navigate('lesson');
  };

  const recordVisualization = (key: VisualizationKey, label: string) => {
    if (activeProfile.authMode === 'supabase') {
      void recordVisualizationInSupabase(key)
        .then((res) => {
          setState((prev) => applyCloudProgressSnapshot(prev, res.progress));
          setProgressError('');
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Could not save concept lab progress.';
          setProfileSyncError(msg);
        });
      return;
    }
    setState((prev) => applyVisualizationExplored(prev, key, label));
  };

  const handleOpenViz = (key: VisualizationKey, label?: string) => {
    setActiveViz(key);
    recordVisualization(key, label || key.replace(/-/g, ' '));
    navigate('visualizations');
  };

  const handleQuestionAsked = (subj: string, lang: string) => {
    if (activeProfile.authMode === 'supabase') {
      void refreshCloudProgress();
    } else {
      setState((prev) => applyMentorQuestion(prev, subj, lang));
    }
  };

  const handleStartLearning = () => {
    if (state.profile) {
      navigate(state.profile.onboardingDone ? 'dashboard' : 'onboarding');
    } else {
      navigate('auth');
    }
  };

  if (page === 'landing') {
    return (
      <LandingPage
        selectedLanguage={activeProfile.primaryLanguage}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSelectLanguage={handleLanguageChange}
        onStartLearning={handleStartLearning}
        onExploreUniverse={() => navigate('universe')}
        onOpenWorld={handleOpenSubject}
        onNavigate={navigate}
        reducedMotion={activeProfile.reducedMotion}
      />
    );
  }

  const activeLang = getLanguageByCode(activeProfile.primaryLanguage);
  const currentTopic = getTopicById(selectedTopicId) ?? TOPICS[0];

  return (
    <div className="min-h-screen bg-[#F6F9FF] text-slate-900 dark:bg-[#0B1020] dark:text-slate-100 lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white/95 p-4 backdrop-blur dark:border-slate-800/90 dark:bg-[#0F162A] lg:sticky lg:top-0 lg:flex lg:h-screen">
        <div className="space-y-6 overflow-y-auto">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="block w-full px-2.5 text-left font-display text-lg font-bold tracking-tight bg-gradient-to-r from-blue-600 via-violet-600 to-cyan-600 bg-clip-text text-transparent dark:from-blue-400 dark:via-violet-400 dark:to-cyan-400"
            aria-label="Go to BHASHAVERSE AI Home"
          >
            BHASHAVERSE AI
          </button>

          <nav className="space-y-5" aria-label="Main navigation">
            <div className="space-y-1">
              <p className="px-3 text-[11px] font-bold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                Learn
              </p>
              {PRIMARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = page === item.id || (page === 'lesson' && item.id === 'subjects');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-all ${
                      active
                        ? 'bg-gradient-to-r from-blue-50 to-violet-50 text-blue-800 ring-1 ring-blue-200 dark:from-blue-600/20 dark:to-violet-600/15 dark:text-blue-100 dark:ring-blue-500/40'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-blue-600 dark:text-blue-300' : 'text-slate-400 dark:text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1 border-t border-slate-200/80 pt-4 dark:border-slate-800/80">
              <p className="px-3 text-[11px] font-bold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                Explore & Track
              </p>
              {SECONDARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-all ${
                      active
                        ? 'bg-gradient-to-r from-blue-50 to-violet-50 text-blue-800 ring-1 ring-blue-200 dark:from-blue-600/20 dark:to-violet-600/15 dark:text-blue-100 dark:ring-blue-500/40'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-blue-600 dark:text-blue-300' : 'text-slate-400 dark:text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>

        <div className="space-y-1 border-t border-slate-200/80 pt-3 dark:border-slate-800/90">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white"
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4 text-violet-600" />
            ) : (
              <Sun className="h-4 w-4 text-amber-400" />
            )}
            <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('profile')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium ${
              page === 'profile'
                ? 'bg-blue-50 text-blue-800 dark:bg-blue-600/20 dark:text-blue-200'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white'
            }`}
          >
            <User className="h-4 w-4" />
            <span className="truncate">{activeProfile.displayName}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('settings')}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium ${
              page === 'settings'
                ? 'bg-blue-50 text-blue-800 dark:bg-blue-600/20 dark:text-blue-200'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white'
            }`}
          >
            <Settings className="h-4 w-4" />
            <span>Settings</span>
          </button>
          {activeProfile.authMode === 'supabase' && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Welcome Page</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur dark:border-slate-800 dark:bg-[#0F162A]/95 lg:hidden">
        <button
          type="button"
          onClick={() => navigate('dashboard')}
          className="font-display text-base font-bold bg-gradient-to-r from-blue-600 to-violet-600 bg-clip-text text-transparent dark:from-blue-400 dark:to-violet-400"
          aria-label="Go to BHASHAVERSE AI Home"
        >
          BHASHAVERSE AI
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => navigate('languages')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#0B1020] dark:text-slate-200"
            aria-label={`Change language. Current language: ${activeLang.name}`}
          >
            <Globe2 className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>{activeLang.nativeName}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open full menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-[#F6F9FF]/98 p-5 backdrop-blur dark:bg-[#0B1020]/98 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
            <span className="font-display text-lg font-bold text-slate-900 dark:text-white">All Pages</span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <nav className="mt-4 grid grid-cols-2 gap-2.5" aria-label="All pages">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = page === item.id || (page === 'lesson' && item.id === 'subjects');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left text-sm font-medium ${
                    active
                      ? 'border-blue-500 bg-blue-50 text-blue-900 dark:bg-blue-600/20 dark:text-white'
                      : 'border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-[#11192E] dark:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-medium text-slate-800 dark:border-slate-800 dark:bg-[#11192E] dark:text-slate-200"
            >
              <User className="h-4 w-4 shrink-0" /> Profile
            </button>
            <button
              type="button"
              onClick={() => navigate('settings')}
              className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-medium text-slate-800 dark:border-slate-800 dark:bg-[#11192E] dark:text-slate-200"
            >
              <Settings className="h-4 w-4 shrink-0" /> Settings
            </button>
            {activeProfile.authMode === 'supabase' && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="col-span-2 flex items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm font-medium text-rose-700 dark:border-slate-700 dark:bg-transparent dark:text-slate-200"
              >
                <LogOut className="h-4 w-4 shrink-0" /> Sign Out
              </button>
            )}
          </nav>
        </div>
      )}

      {/* Main Content Area */}
      <main
        id="main-content"
        className="min-w-0 flex-1 bg-learning-canvas px-4 py-6 pb-24 dark:bg-star-veil sm:px-8 sm:py-8 lg:pb-8"
      >
        <div className="mx-auto max-w-6xl">
          {profileSyncError && (
            <div className="mb-5 flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200">
              <span>{profileSyncError}</span>
              <button
                type="button"
                onClick={() => setProfileSyncError('')}
                className="shrink-0 text-rose-600 hover:text-rose-900 dark:text-red-300 dark:hover:text-white"
                aria-label="Dismiss error"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {page === 'auth' && (
            <AuthView
              onAuthenticated={(prof, source) => {
                setProfileSyncError('');
                setProgressError('');
                if (prof.authMode === 'supabase') {
                  activeSupabaseUserIdRef.current = prof.id;
                  setGuestMentorMessages([]);
                  setActiveMentorSessionId(null);
                  setState({ ...getInitialState(), profile: prof });
                  void refreshCloudProgress();
                } else {
                  setState((prev) => applyProfileUpdate(prev, prof));
                }
                if (source === 'supabase-missing' || !prof.onboardingDone) {
                  navigate('onboarding');
                } else {
                  navigate('dashboard');
                }
              }}
              onSkipToDashboard={() => {
                if (!state.profile) {
                  setState((prev) => applyProfileUpdate(prev, createGuestProfile(activeProfile.primaryLanguage)));
                }
                navigate('dashboard');
              }}
            />
          )}

          {page === 'onboarding' && (
            <OnboardingView
              profile={activeProfile}
              onComplete={async (updated) => {
                const result = await updateProfile(updated);
                if (result.ok) {
                  navigate('dashboard');
                }
                return result;
              }}
            />
          )}

          {page === 'languages' && (
            <LanguageSelectionView
              primaryLanguage={activeProfile.primaryLanguage}
              bridgeLanguage={activeProfile.bridgeLanguage}
              onChangePrimary={handleLanguageChange}
              onChangeBridge={(code) => void updateProfile({ ...activeProfile, bridgeLanguage: code })}
              onOpenMentor={() => navigate('mentor')}
            />
          )}

          {page === 'dashboard' && (
            <DashboardView
              state={state}
              progressLoading={progressLoading}
              progressError={progressError}
              onRetryProgress={
                activeProfile.authMode === 'supabase' ? () => void refreshCloudProgress() : undefined
              }
              onNavigate={navigate}
              onOpenTopic={handleOpenTopic}
              onOpenSubject={handleOpenSubject}
            />
          )}

          {page === 'learning-path' && (
            <LearningPathView
              state={state}
              onOpenTopic={handleOpenTopic}
              onOpenQuiz={(topicId) => {
                setSelectedTopicId(topicId);
                navigate('assessment');
              }}
            />
          )}

          {page === 'revision' && (
            <SmartRevisionView
              state={state}
              onOpenTopic={handleOpenTopic}
              onOpenQuiz={(topicId) => {
                setSelectedTopicId(topicId);
                navigate('assessment');
              }}
              onAskDoubt={(t) =>
                openDoubtSolver(
                  SUBJECT_WORLDS.find((w) => w.id === t.subjectId)?.name ?? 'General',
                  { topicId: t.id, lessonTitle: t.lessonTitle, lessonOverview: t.lessonOverview },
                )
              }
            />
          )}

          {page === 'mentor' && (
            <MentorView
              authMode={activeProfile.authMode}
              userId={activeProfile.id}
              primaryLanguage={activeProfile.primaryLanguage}
              bridgeLanguage={activeProfile.bridgeLanguage}
              gradeLevel={activeProfile.gradeLevel}
              voiceEnabled={activeProfile.voiceEnabled}
              autoReadAloud={activeProfile.autoReadAloud}
              reducedMotion={activeProfile.reducedMotion}
              topicContext={
                hasChosenTopic
                  ? {
                      topicId: currentTopic.id,
                      title: currentTopic.title,
                      lessonTitle: currentTopic.lessonTitle,
                      subjectName:
                        SUBJECT_WORLDS.find((w) => w.id === currentTopic.subjectId)?.name ?? 'General',
                      lessonOverview: currentTopic.lessonOverview,
                    }
                  : null
              }
              guestMessages={guestMentorMessages}
              onGuestMessagesChange={setGuestMentorMessages}
              activeSessionId={activeMentorSessionId}
              onActiveSessionIdChange={setActiveMentorSessionId}
              onLanguageChange={handleLanguageChange}
              onOpenTextbooks={() => navigate('textbook')}
              onQuestionAsked={handleQuestionAsked}
            />
          )}

          {page === 'universe' && (
            <UniverseView
              selectedSubjectId={selectedSubject}
              completedLessonIds={state.completedLessonIds}
              theme={theme}
              onSelectSubject={handleOpenSubject}
              onOpenTopic={handleOpenTopic}
              onBackToDashboard={() => navigate('dashboard')}
              reducedMotion={activeProfile.reducedMotion}
            />
          )}

          {page === 'subjects' && (
            <SubjectExplorationView
              subjectId={selectedSubject}
              completedLessonIds={state.completedLessonIds}
              assessedTopicIds={state.assessments.map((a) => a.topicId)}
              onSelectSubject={setSelectedSubject}
              onOpenTopic={handleOpenTopic}
              onOpenVisualization={(k) => handleOpenViz(k)}
            />
          )}

          {page === 'lesson' && (
            <LessonView
              topic={currentTopic}
              languageCode={activeProfile.primaryLanguage}
              gradeLevel={activeProfile.gradeLevel}
              isCompleted={state.completedLessonIds.includes(currentTopic.id)}
              onComplete={async (t) => {
                const alreadyDone = state.completedLessonIds.includes(t.id);
                if (activeProfile.authMode === 'supabase') {
                  try {
                    const res = await completeLessonInSupabase(t.id);
                    setState((prev) => applyCloudProgressSnapshot(prev, res.progress));
                    setProfileSyncError('');
                    if (!alreadyDone) {
                      showCelebration('Lesson completed!', {
                        subtitle: t.title,
                        xpEarned: t.xpReward,
                        kind: 'lesson',
                      });
                    }
                    return { ok: true };
                  } catch (err) {
                    const message =
                      err instanceof Error ? err.message : 'Could not save lesson completion.';
                    setProfileSyncError(message);
                    return { ok: false, error: message };
                  }
                }
                setState((prev) => applyLessonCompleted(prev, t.id, t.title, t.xpReward));
                if (!alreadyDone) {
                  showCelebration('Lesson completed!', {
                    subtitle: t.title,
                    xpEarned: t.xpReward,
                    kind: 'lesson',
                  });
                }
                return { ok: true };
              }}
              onBack={() => navigate('subjects')}
              onOpenVisualization={(k) => handleOpenViz(k)}
              onStartQuiz={(topicId) => {
                setSelectedTopicId(topicId);
                navigate('assessment');
              }}
              onAskDoubt={(t) =>
                openDoubtSolver(
                  SUBJECT_WORLDS.find((w) => w.id === t.subjectId)?.name ?? 'General',
                  { topicId: t.id, lessonTitle: t.lessonTitle, lessonOverview: t.lessonOverview },
                )
              }
            />
          )}

          {page === 'visualizations' && (
            <VisualizationsView
              activeViz={activeViz}
              onSelectViz={(k, label) => {
                setActiveViz(k);
                recordVisualization(k, label);
              }}
              onAskDoubt={(subj, title) =>
                openDoubtSolver(subj, { lessonTitle: title })
              }
            />
          )}

          {page === 'textbook' && (
            <TextbookView
              authMode={activeProfile.authMode}
              userId={activeProfile.id}
              languageCode={activeProfile.primaryLanguage}
              bridgeLanguage={activeProfile.bridgeLanguage}
              onQueryExecuted={(bookTitle) => {
                if (activeProfile.authMode === 'supabase') {
                  void refreshCloudProgress();
                } else {
                  setState((prev) => applyTextbookQuery(prev, bookTitle));
                }
              }}
            />
          )}

          {page === 'assessment' && (
            <AssessmentView
              initialTopicId={selectedTopicId}
              languageCode={activeProfile.primaryLanguage}
              gradeLevel={activeProfile.gradeLevel}
              previousAssessments={state.assessments}
              onRecordAssessment={(rec) => {
                if (activeProfile.authMode === 'supabase') {
                  void recordAssessmentInSupabase({
                    topicId: rec.topicId,
                    languageCode: rec.languageCode,
                    totalQuestions: rec.totalQuestions,
                    correctAnswers: rec.correctAnswers,
                    blindSpots: rec.blindSpots.map((b) => ({
                      conceptName: b.conceptName,
                      severity: b.severity,
                      evidenceNote: b.evidenceNote,
                    })),
                  })
                    .then((res) => {
                      setState((prev) => applyCloudProgressSnapshot(prev, res.progress));
                      setProgressError('');
                      showCelebration('Quiz completed!', {
                        subtitle: `${rec.topicTitle} · ${rec.scorePercent}% score`,
                        xpEarned: res.xpAwarded,
                        kind: 'quiz',
                      });
                    })
                    .catch((err) => {
                      const msg =
                        err instanceof Error ? err.message : 'Could not save assessment progress.';
                      setProfileSyncError(msg);
                    });
                } else {
                  setState((prev) => applyAssessmentRecorded(prev, rec));
                  showCelebration('Quiz completed!', {
                    subtitle: `${rec.topicTitle} · ${rec.scorePercent}% score`,
                    xpEarned: calculateGuestQuizXp(rec.correctAnswers),
                    kind: 'quiz',
                  });
                }
              }}
              onOpenTopic={handleOpenTopic}
              onAskDoubt={(subj, topicTitle) =>
                openDoubtSolver(subj, { lessonTitle: topicTitle })
              }
            />
          )}

          {page === 'progress' && <ProgressView state={state} />}

          {page === 'achievements' && <AchievementsView state={state} />}

          {page === 'profile' && (
            <ProfileView
              profile={activeProfile}
              state={state}
              onSaveProfile={updateProfile}
              onSignOut={handleSignOut}
            />
          )}

          {page === 'settings' && (
            <SettingsView
              profile={activeProfile}
              theme={theme}
              onChangeTheme={setTheme}
              onUpdateProfile={updateProfile}
              onSignOut={handleSignOut}
              onResetAllData={() => {
                clearLearningState();
                setState(getInitialState());
                navigate('landing');
              }}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur dark:border-slate-800 dark:bg-[#0F162A]/95 lg:hidden"
      >
        {MOBILE_BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          const active = page === item.id || (page === 'lesson' && item.id === 'subjects');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium ${
                active ? 'text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Slide-over Doubt Solver Drawer */}
      <DoubtSolverDrawer
        open={doubtDrawer.open}
        onClose={() => setDoubtDrawer((prev) => ({ ...prev, open: false }))}
        authMode={activeProfile.authMode}
        userId={activeProfile.id}
        activeSessionId={activeMentorSessionId}
        onActiveSessionIdChange={setActiveMentorSessionId}
        primaryLanguage={activeProfile.primaryLanguage}
        bridgeLanguage={activeProfile.bridgeLanguage}
        gradeLevel={activeProfile.gradeLevel}
        subject={doubtDrawer.subject}
        topicId={doubtDrawer.topicId}
        lessonTitle={doubtDrawer.lessonTitle}
        lessonOverview={doubtDrawer.lessonOverview}
        voiceEnabled={activeProfile.voiceEnabled}
        onLanguageChange={handleLanguageChange}
        onQuestionAsked={handleQuestionAsked}
      />

      {/* Non-blocking Milestone Celebration Toast */}
      {celebration && (
        <CelebrationToast
          key={celebration.id}
          title={celebration.title}
          subtitle={celebration.subtitle}
          xpEarned={celebration.xpEarned}
          kind={celebration.kind}
          onDismiss={() => setCelebration(null)}
        />
      )}
    </div>
  );
}
