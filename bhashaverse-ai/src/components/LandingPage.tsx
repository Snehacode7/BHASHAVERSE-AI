import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, BookOpen, BrainCircuit, Compass, Globe2, Mic, Moon, Sparkles, Sun } from 'lucide-react';
import { LANGUAGES, SUBJECT_WORLDS } from '../data/curriculum';
import { LearningUniverse3D } from './LearningUniverse3D';
import type { PageId, SubjectId } from '../types';

interface LandingPageProps {
  selectedLanguage: string;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onSelectLanguage: (code: string) => void;
  onStartLearning: () => void;
  onExploreUniverse: () => void;
  onOpenWorld: (subjectId: SubjectId) => void;
  onNavigate: (page: PageId) => void;
  reducedMotion?: boolean;
}

export function LandingPage({
  selectedLanguage,
  theme = 'light',
  onToggleTheme,
  onSelectLanguage,
  onStartLearning,
  onExploreUniverse,
  onOpenWorld,
  onNavigate,
  reducedMotion = false,
}: LandingPageProps) {
  const [hoveredWorld, setHoveredWorld] = useState<SubjectId | null>('science');

  return (
    <div className="min-h-screen bg-[#F6F9FF] bg-learning-canvas text-slate-900 dark:bg-[#0B1020] dark:bg-star-veil dark:text-slate-100">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0B1020]/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            className="whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight bg-gradient-to-r from-blue-600 via-violet-600 to-cyan-600 bg-clip-text text-transparent dark:from-blue-400 dark:via-violet-400 dark:to-cyan-400"
          >
            BHASHAVERSE AI
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300 md:flex" aria-label="Main navigation">
            <a href="#universe" className="whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 dark:hover:text-white">
              Universe
            </a>
            <a href="#languages" className="whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 dark:hover:text-white">
              Languages
            </a>
            <a href="#subjects" className="whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 dark:hover:text-white">
              Subjects
            </a>
            <a href="#how-it-works" className="whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 dark:hover:text-white">
              How It Works
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onStartLearning}
              className="whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-transform hover:-translate-y-0.5"
            >
              Start Learning
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="mx-auto grid max-w-7xl items-center gap-10 px-6 pb-20 pt-14 lg:grid-cols-[1.05fr_1.15fr] lg:pt-20">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-7"
          >
            <p className="text-sm font-semibold text-cyan-700 dark:text-cyan-300">
              15 Indian and global languages · Interactive 3D concept labs · Adaptive diagnostics
            </p>

            <h1 className="font-display text-[clamp(2.5rem,4.8vw,4.1rem)] font-bold leading-[1.06] tracking-tight text-slate-900 dark:text-white">
              Learn Without Language Barriers.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
              Understand physics, mathematics, coding, language, and general knowledge in the language you think in. Meet Bhasha Bot, explore interactive 3D worlds, and uncover real knowledge gaps step by step.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartLearning}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-transform hover:-translate-y-0.5"
              >
                Start Learning
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onExploreUniverse}
                className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-slate-800"
              >
                Explore the Universe
              </button>
            </div>

            <div className="grid max-w-lg grid-cols-3 gap-6 border-t border-slate-200 pt-6 dark:border-slate-800/90">
              <div>
                <p className="font-mono text-2xl font-bold tabular-nums text-blue-700 dark:text-white">15</p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Languages supported</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold tabular-nums text-violet-700 dark:text-white">5</p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">3D subject worlds</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold tabular-nums text-cyan-700 dark:text-white">9</p>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Interactive labs</p>
              </div>
            </div>
          </motion.div>

          <div id="universe" className="w-full">
            <LearningUniverse3D
              selectedSubjectId={hoveredWorld}
              theme={theme}
              onSelectSubject={(id) => {
                setHoveredWorld(id);
                onOpenWorld(id);
              }}
              heightClass="h-[440px] sm:h-[520px]"
              reducedMotion={reducedMotion}
            />
          </div>
        </section>

        {/* Language Selection Preview */}
        <section id="languages" className="border-t border-slate-200/80 py-20 dark:border-slate-800/80">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="space-y-2">
                <h2 className="font-display text-3xl font-bold text-slate-900 dark:text-white">Learn in the Language You Trust</h2>
                <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400 sm:text-base">
                  Choose a preferred explanation language right now. Hinglish and mixed-language questions are supported automatically, while core scientific terms stay accurate across languages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('languages')}
                className="whitespace-nowrap self-start text-sm font-semibold text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 md:self-auto"
              >
                Open full language studio →
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {LANGUAGES.map((lang) => {
                const active = selectedLanguage === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => onSelectLanguage(lang.code)}
                    className={`card-lift rounded-2xl border p-4 text-left transition-colors ${
                      active
                        ? 'border-blue-500 bg-blue-50 text-blue-950 shadow-sm dark:bg-blue-600/15 dark:text-white'
                        : 'border-slate-200/80 bg-white text-slate-800 hover:border-blue-300 dark:border-slate-800 dark:bg-[#11192E] dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-[#15203a]'
                    }`}
                  >
                    <p className="text-lg font-semibold leading-snug text-slate-900 dark:text-white">{lang.nativeName}</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {lang.name} · {lang.script}
                    </p>
                    {lang.supportTier === 'experimental' && (
                      <p className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-300/90">Conversational · Regional variance</p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Subject Worlds Preview */}
        <section id="subjects" className="border-t border-slate-200/80 py-20 dark:border-slate-800/80">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-12 space-y-2">
              <h2 className="font-display text-3xl font-bold text-slate-900 dark:text-white">Five Interactive Subject Worlds</h2>
              <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400 sm:text-base">
                Every world pairs structured lessons with multilingual explanations, real concept simulations, and diagnostic quizzes.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {SUBJECT_WORLDS.map((world, idx) => (
                <button
                  key={world.id}
                  type="button"
                  onClick={() => onOpenWorld(world.id)}
                  className={`card-lift group flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white text-left shadow-sm transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-[#11192E] dark:hover:border-slate-600 ${
                    idx === 0 ? 'lg:col-span-2' : ''
                  }`}
                >
                  <div className={`relative w-full overflow-hidden bg-slate-100 dark:bg-slate-900 ${idx === 0 ? 'aspect-[21/9]' : 'aspect-[16/9]'}`}>
                    <img
                      src={world.imageUrl}
                      alt={world.worldTitle}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent dark:from-[#11192E]" />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{world.categories.join(' · ')}</p>
                      <h3 className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-white">{world.worldTitle}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{world.description}</p>
                    </div>
                    <p className="mt-5 text-sm font-semibold text-blue-700 group-hover:text-blue-800 dark:text-blue-400 dark:group-hover:text-blue-300">
                      Enter {world.name} →
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section className="border-t border-slate-200/80 py-20 dark:border-slate-800/80">
          <div className="mx-auto max-w-7xl px-6">
            <h2 className="mb-12 font-display text-3xl font-bold text-slate-900 dark:text-white">Built for Genuine Understanding</h2>
            <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: Globe2,
                  color: 'text-blue-600 dark:text-cyan-400',
                  title: 'Multilingual AI Mentor',
                  body: 'Ask questions in Hindi, Bhojpuri, Bengali, Tamil, Hinglish, or English. Bhasha Bot explains step by step with hints first and preserves technical terms.',
                },
                {
                  icon: Compass,
                  color: 'text-violet-600 dark:text-violet-400',
                  title: 'Interactive Concept Labs',
                  body: 'Manipulate gravity speeds, particle temperatures, Ohm’s law circuits, 3D Platonic solids, trigonometry angles, and Python loop traces live.',
                },
                {
                  icon: BrainCircuit,
                  color: 'text-cyan-600 dark:text-cyan-400',
                  title: 'MindTrace & BlindSpot',
                  body: 'Honest diagnostics separate assessed strengths, inferred prerequisite needs, and unassessed topics based purely on real submitted answers.',
                },
                {
                  icon: BookOpen,
                  color: 'text-emerald-600 dark:text-emerald-400',
                  title: 'Textbook Intelligence',
                  body: 'Upload a PDF chapter or paste textbook notes to ask grounded questions with exact page references—never fabricated quotes.',
                },
                {
                  icon: Mic,
                  color: 'text-amber-600 dark:text-amber-400',
                  title: 'Voice-First Learning',
                  body: 'Speak questions aloud and listen to read-aloud explanations where supported, with complete text alternatives always available.',
                },
                {
                  icon: Sparkles,
                  color: 'text-rose-600 dark:text-rose-400',
                  title: 'Secure Cloud Library',
                  body: 'Structured Supabase PostgreSQL schema with Row Level Security isolates profiles, conversations, assessments, and uploaded textbooks.',
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <div key={feat.title} className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                    <Icon className={`h-5 w-5 ${feat.color}`} />
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{feat.title}</h3>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{feat.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How It Works & Impact */}
        <section id="how-it-works" className="border-t border-slate-200/80 py-20 dark:border-slate-800/80">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid gap-12 lg:grid-cols-2">
              <div className="space-y-6">
                <h2 className="font-display text-3xl font-bold text-slate-900 dark:text-white">How It Works</h2>
                <div className="space-y-6">
                  {[
                    ['01. Pick your language & grade', 'Start with Hindi, English, Tamil, Bhojpuri, or any supported language. Switch anytime without losing context.'],
                    ['02. Explore visually with Bhasha Bot', 'Read bite-sized lessons, manipulate 3D simulations, and ask follow-up questions using text or voice.'],
                    ['03. Verify understanding honestly', 'Take adaptive quizzes to trigger MindTrace diagnostics and map foundational prerequisites before moving ahead.'],
                  ].map(([title, desc]) => (
                    <div key={title} className="border-t border-slate-200 pt-4 dark:border-slate-800">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">{title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-3xl border border-blue-200/70 bg-gradient-to-br from-blue-50 via-white to-violet-50 p-8 shadow-sm dark:border-slate-800 dark:from-[#131C33] dark:via-[#11192E] dark:to-[#181834]">
                <div className="space-y-4">
                  <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">Our Philosophy</p>
                  <h3 className="font-display text-2xl font-bold leading-snug text-slate-900 dark:text-white">
                    “Language should never be a barrier to understanding.”
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    Millions of capable school students hesitate to ask questions in science, math, or coding simply because textbooks assume fluency in a second language. BHASHAVERSE AI keeps conceptual rigor high while making every explanation approachable in your own voice.
                  </p>
                </div>
                <div className="mt-8 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={onStartLearning}
                    className="rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:-translate-y-0.5 transition-transform"
                  >
                    Create Student Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('mentor')}
                    className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-blue-50 dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Try Bhasha Bot
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/80 bg-white/70 py-10 dark:border-slate-800/80 dark:bg-transparent">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-6 text-sm text-slate-600 dark:text-slate-400 sm:flex-row sm:items-center">
          <div>
            <p className="font-display font-bold text-slate-900 dark:text-slate-200">BHASHAVERSE AI</p>
            <p className="text-xs text-slate-500">Learn in Your Language. Understand Without Limits.</p>
          </div>
          <div className="flex flex-wrap gap-6 text-xs font-medium">
            <button type="button" onClick={() => onNavigate('universe')} className="hover:text-blue-700 dark:hover:text-white">
              Learning Universe
            </button>
            <button type="button" onClick={() => onNavigate('mentor')} className="hover:text-blue-700 dark:hover:text-white">
              Bhasha Bot
            </button>
            <button type="button" onClick={() => onNavigate('textbook')} className="hover:text-blue-700 dark:hover:text-white">
              Textbook Assistant
            </button>
            <button type="button" onClick={() => onNavigate('assessment')} className="hover:text-blue-700 dark:hover:text-white">
              MindTrace
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
