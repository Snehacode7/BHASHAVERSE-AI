import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Check,
  Globe2,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LANGUAGES, SUBJECT_WORLDS, getLanguageByCode } from '../data/curriculum';
import {
  askBhashaBot,
  createMentorSession,
  deleteMentorSession,
  fetchMentorSessionMessages,
  listMentorSessions,
  type AiMessageRecord,
  type AiSessionSummary,
} from '../lib/api';
import { BhashaMascot3D } from './BhashaMascot3D';
import type { MascotState, MentorMessage } from '../types';

export interface MentorTopicContext {
  topicId: string;
  title: string;
  lessonTitle: string;
  subjectName: string;
  lessonOverview: string;
}

interface MentorViewProps {
  authMode: 'local' | 'supabase';
  userId: string;
  primaryLanguage: string;
  bridgeLanguage: string;
  gradeLevel: string;
  voiceEnabled: boolean;
  autoReadAloud: boolean;
  reducedMotion: boolean;
  topicContext?: MentorTopicContext | null;
  guestMessages: MentorMessage[];
  onGuestMessagesChange: (next: MentorMessage[]) => void;
  activeSessionId: string | null;
  onActiveSessionIdChange: (id: string | null) => void;
  onLanguageChange: (code: string) => void;
  onOpenTextbooks?: () => void;
  onQuestionAsked: (subject: string, langCode: string) => void;
}

const STARTER_PROMPTS = [
  'Why does a ship float on water even though it is made of heavy steel?',
  'Explain Ohm’s Law with an everyday example in simple words.',
  'पाइथागोरस प्रमेय को आसान भाषा में समझाइए।',
  'Mera Python for-loop infinite nahi ho raha, phir bhi galat sum aa raha hai.',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface FailedPromptState {
  tempUserMsgId: string;
  text: string;
  clientRequestId: string;
  sessionId: string | null;
}

function createRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `req_${Date.now()}_${rand}`;
}

export function createWelcomeMentorMessage(languageCode: string, fresh = false): MentorMessage {
  const lang = getLanguageByCode(languageCode);
  return {
    id: fresh ? `welcome_${Date.now()}` : 'welcome',
    role: 'assistant',
    content: fresh
      ? `${lang.sampleGreeting} Starting a fresh conversation in ${lang.name}.`
      : `${lang.sampleGreeting} Ask me any question from Science, Mathematics, Coding, Language, or General Knowledge—in English, Hindi, Hinglish, Bhojpuri, Tamil, Bengali, or any supported language.`,
    mascotState: 'idle',
    timestamp: new Date().toISOString(),
  };
}

function mapDbMessage(row: AiMessageRecord): MentorMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    detectedLanguage: row.detected_language ? getLanguageByCode(row.detected_language).name : undefined,
    responseLanguageCode: row.role === 'assistant' && row.detected_language ? row.detected_language : undefined,
    mascotState: row.mascot_state ?? undefined,
    keyTerms: Array.isArray(row.key_terms) ? row.key_terms : undefined,
    timestamp: row.created_at,
  };
}

function formatSessionDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function MentorView({
  authMode,
  userId,
  primaryLanguage,
  bridgeLanguage,
  gradeLevel,
  voiceEnabled,
  autoReadAloud,
  reducedMotion,
  topicContext,
  guestMessages,
  onGuestMessagesChange,
  activeSessionId,
  onActiveSessionIdChange,
  onLanguageChange,
  onOpenTextbooks,
  onQuestionAsked,
}: MentorViewProps) {
  const isAuthed = authMode === 'supabase';
  const activeLang = getLanguageByCode(primaryLanguage);

  const [subject, setSubject] = useState(topicContext?.subjectName || 'Science');
  const [useLessonContext, setUseLessonContext] = useState(Boolean(topicContext));
  const [hintMode, setHintMode] = useState(true);

  const [cloudMessages, setCloudMessages] = useState<MentorMessage[]>(() => [
    createWelcomeMentorMessage(primaryLanguage),
  ]);
  const [sessions, setSessions] = useState<AiSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState('');
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saveWarning, setSaveWarning] = useState('');
  const [failedPrompt, setFailedPrompt] = useState<FailedPromptState | null>(null);

  const [mascotState, setMascotState] = useState<MascotState>('idle');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const startedFreshRef = useRef(false);
  const loadedUserRef = useRef<string | null>(null);

  const messages = isAuthed
    ? cloudMessages
    : guestMessages.length > 0
      ? guestMessages
      : [createWelcomeMentorMessage(primaryLanguage)];

  useEffect(() => {
    if (topicContext) {
      setSubject(topicContext.subjectName);
      setUseLessonContext(true);
    }
  }, [topicContext?.topicId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    if (!busy && !listening) setMascotState('idle');
  };

  const loadSessionMessages = useCallback(
    async (sessionId: string) => {
      setMessagesLoading(true);
      setError('');
      setSaveWarning('');
      setFailedPrompt(null);
      try {
        const data = await fetchMentorSessionMessages(sessionId);
        const restored = data.messages.map(mapDbMessage);
        setCloudMessages(
          restored.length > 0 ? restored : [createWelcomeMentorMessage(data.session.language_code || primaryLanguage, true)],
        );
        onActiveSessionIdChange(data.session.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not load conversation messages.';
        setError(msg);
      } finally {
        setMessagesLoading(false);
      }
    },
    [onActiveSessionIdChange, primaryLanguage],
  );

  const refreshSessions = useCallback(
    async (restoreLatestIfUnset = false) => {
      if (!isAuthed) return;
      setSessionsLoading(true);
      setSessionsError('');
      try {
        const res = await listMentorSessions();
        const list = res.sessions ?? [];
        setSessions(list);

        if (activeSessionId) {
          const exists = list.some((s) => s.id === activeSessionId);
          if (exists && restoreLatestIfUnset) {
            await loadSessionMessages(activeSessionId);
          } else if (!exists) {
            onActiveSessionIdChange(null);
            setCloudMessages([createWelcomeMentorMessage(primaryLanguage, true)]);
          }
        } else if (restoreLatestIfUnset && !startedFreshRef.current && list.length > 0) {
          await loadSessionMessages(list[0].id);
        }
      } catch (err) {
        setSessionsError(err instanceof Error ? err.message : 'Could not load saved conversations.');
      } finally {
        setSessionsLoading(false);
      }
    },
    [activeSessionId, isAuthed, loadSessionMessages, onActiveSessionIdChange, primaryLanguage],
  );

  // Load saved conversations whenever signed-in user enters Bhasha Bot or switches account
  useEffect(() => {
    if (!isAuthed) {
      loadedUserRef.current = null;
      startedFreshRef.current = false;
      setSessions([]);
      setSessionsError('');
      setConfirmDeleteId(null);
      return;
    }
    if (loadedUserRef.current === userId) return;
    loadedUserRef.current = userId;
    startedFreshRef.current = false;
    void refreshSessions(true);
  }, [isAuthed, userId, refreshSessions]);

  const speakText = (msgId: string, text: string, langCode?: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceNote('Read-aloud is not supported in this browser. Text explanations remain available.');
      return;
    }
    window.speechSynthesis.cancel();
    if (speakingMsgId === msgId) {
      setSpeakingMsgId(null);
      setMascotState('idle');
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = getLanguageByCode(langCode || primaryLanguage).bcp47;
    utter.rate = 0.96;
    utter.onstart = () => {
      setSpeakingMsgId(msgId);
      setMascotState('speaking');
    };
    utter.onend = () => {
      setSpeakingMsgId(null);
      setMascotState('idle');
    };
    utter.onerror = () => {
      setSpeakingMsgId(null);
      setMascotState('idle');
      setVoiceNote('Could not play voice output for this language. You can read the explanation above.');
    };
    window.speechSynthesis.speak(utter);
  };

  const toggleListening = () => {
    setVoiceNote('');
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      setMascotState('idle');
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setVoiceNote('Voice input is not supported in this browser. Please type your question below.');
      return;
    }
    const rec = new SR();
    rec.lang = activeLang.bcp47;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed') {
        setVoiceNote('Microphone access was denied. Enable microphone permission in your browser or type your question.');
      } else {
        setVoiceNote('Could not capture voice input clearly. Please try again or type instead.');
      }
      setListening(false);
      setMascotState('idle');
    };
    rec.onend = () => {
      setListening(false);
      if (!busy) setMascotState('idle');
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
      setMascotState('listening');
    } catch {
      setVoiceNote('Could not start microphone right now. Please type your question.');
    }
  };

  const updateCurrentMessages = (updater: (prev: MentorMessage[]) => MentorMessage[]) => {
    if (isAuthed) {
      setCloudMessages(updater);
    } else {
      onGuestMessagesChange(updater(messages));
    }
  };

  const sendMessage = async (
    textToSend: string,
    retryState?: FailedPromptState,
  ) => {
    const clean = textToSend.trim();
    if (!clean || busy) return;
    if (clean.length > 2000) {
      setError('Question is too long. Please keep it under 2000 characters.');
      return;
    }

    setError('');
    setSaveWarning('');
    if (!retryState) setInput('');
    setFailedPrompt(null);
    stopSpeaking();

    const tempUserMsgId = retryState?.tempUserMsgId ?? `u_${Date.now()}`;
    const clientRequestId = retryState?.clientRequestId ?? createRequestId();

    const priorHistory = messages
      .filter((m) => !m.failed && m.id !== tempUserMsgId && !m.id.startsWith('welcome'))
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    const baseMessages = retryState
      ? messages.map((m) => (m.id === tempUserMsgId ? { ...m, failed: false } : m))
      : [
          ...messages,
          {
            id: tempUserMsgId,
            role: 'user' as const,
            content: clean,
            timestamp: new Date().toISOString(),
          },
        ];

    if (isAuthed) {
      setCloudMessages(baseMessages);
    } else {
      onGuestMessagesChange(baseMessages);
    }

    setBusy(true);
    setMascotState('thinking');

    let targetSessionId: string | null = retryState?.sessionId ?? activeSessionId;

    try {
      if (isAuthed && !targetSessionId) {
        const created = await createMentorSession({
          title: 'Learning Conversation',
          subject,
          topicId: useLessonContext && topicContext ? topicContext.topicId : null,
          languageCode: primaryLanguage,
        });
        targetSessionId = created.session.id;
        startedFreshRef.current = false;
        onActiveSessionIdChange(targetSessionId);
        setSessions((prev) => [created.session, ...prev.filter((s) => s.id !== created.session.id)]);
      }

      const result = await askBhashaBot({
        message: clean,
        targetLanguage: primaryLanguage,
        bridgeLanguage,
        gradeLevel,
        subject,
        topicId: useLessonContext && topicContext ? topicContext.topicId : null,
        lessonTitle: useLessonContext && topicContext ? topicContext.lessonTitle : undefined,
        lessonOverview: useLessonContext && topicContext ? topicContext.lessonOverview : undefined,
        hintMode,
        history: priorHistory,
        sessionId: isAuthed ? targetSessionId : undefined,
        clientRequestId: isAuthed ? clientRequestId : undefined,
      });

      const assistantMsg: MentorMessage = {
        id: result.assistantMessageId || `a_${Date.now()}`,
        role: 'assistant',
        content: result.reply,
        detectedLanguage: result.detectedLanguage,
        responseLanguageCode: result.responseLanguageCode || primaryLanguage,
        languageSource: result.languageSource,
        mascotState: result.mascotState,
        hintNote: result.hintNote,
        languageAccuracyNote: result.languageAccuracyNote,
        keyTerms: result.keyTerms,
        followUpQuestion: result.followUpQuestion,
        timestamp: new Date().toISOString(),
      };

      const finalMessages = baseMessages
        .map((m) =>
          m.id === tempUserMsgId && result.userMessageId
            ? { ...m, id: result.userMessageId, failed: false }
            : m,
        )
        .concat(assistantMsg);

      if (isAuthed) {
        setCloudMessages(finalMessages);
        if (result.saveWarning) {
          setSaveWarning(result.saveWarning);
        }
        // Update session title/order from server
        if (targetSessionId) {
          setSessions((prev) => {
            const existing = prev.find((s) => s.id === targetSessionId);
            const updated: AiSessionSummary = existing
              ? {
                  ...existing,
                  title: result.sessionTitle || existing.title,
                  language_code: primaryLanguage,
                  updated_at: new Date().toISOString(),
                }
              : {
                  id: targetSessionId!,
                  subject_id: null,
                  topic_id: useLessonContext && topicContext ? topicContext.topicId : null,
                  title: result.sessionTitle || clean.slice(0, 60),
                  language_code: primaryLanguage,
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                };
            return [updated, ...prev.filter((s) => s.id !== targetSessionId)];
          });
        }
      } else {
        onGuestMessagesChange(finalMessages);
      }

      setMascotState(result.mascotState || 'speaking');
      onQuestionAsked(subject, primaryLanguage);

      if (autoReadAloud && voiceEnabled) {
        speakText(assistantMsg.id, result.reply, assistantMsg.responseLanguageCode);
      } else {
        window.setTimeout(() => {
          setMascotState((prev) => (prev === result.mascotState ? 'idle' : prev));
        }, 3500);
      }
    } catch (err) {
      // Never append a misleading assistant message on error — flag user bubble and offer Retry
      const markedMessages = baseMessages.map((m) =>
        m.id === tempUserMsgId ? { ...m, failed: true } : m,
      );
      if (isAuthed) {
        setCloudMessages(markedMessages);
      } else {
        onGuestMessagesChange(markedMessages);
      }
      setFailedPrompt({
        tempUserMsgId,
        text: clean,
        clientRequestId,
        sessionId: targetSessionId,
      });
      setError(err instanceof Error ? err.message : 'Bhasha Bot could not respond right now. Please try again.');
      setMascotState('encouraging');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleNewChat = () => {
    stopSpeaking();
    startedFreshRef.current = true;
    setError('');
    setSaveWarning('');
    setFailedPrompt(null);
    setConfirmDeleteId(null);
    setMascotState('idle');
    if (isAuthed) {
      onActiveSessionIdChange(null);
      setCloudMessages([createWelcomeMentorMessage(primaryLanguage, true)]);
    } else {
      onGuestMessagesChange([createWelcomeMentorMessage(primaryLanguage, true)]);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (deletingId) return;
    setDeletingId(sessionId);
    setSessionsError('');
    try {
      await deleteMentorSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setConfirmDeleteId(null);
      if (activeSessionId === sessionId) {
        startedFreshRef.current = true;
        onActiveSessionIdChange(null);
        setCloudMessages([createWelcomeMentorMessage(primaryLanguage, true)]);
        setFailedPrompt(null);
        setError('');
      }
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : 'Could not delete conversation.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleRetryFailed = () => {
    if (!failedPrompt || busy) return;
    void sendMessage(failedPrompt.text, failedPrompt);
  };

  const handleDiscardFailed = () => {
    if (!failedPrompt) return;
    const id = failedPrompt.tempUserMsgId;
    updateCurrentMessages((prev) => prev.filter((m) => m.id !== id));
    setFailedPrompt(null);
    setError('');
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[296px_1fr]">
      {/* Mascot, Controls & Conversation History Column (moves below chat on mobile so students start faster) */}
      <aside className="order-2 flex flex-col gap-5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E] lg:order-1 lg:sticky lg:top-6 lg:h-[calc(100vh-5.5rem)] lg:overflow-y-auto">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">Bhasha Bot</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAuthed ? 'Chats saved to your account' : 'Guest session (not saved)'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleNewChat}
              className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              title="Start new conversation"
              aria-label="Start new conversation"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <BhashaMascot3D state={mascotState} size="md" reducedMotion={reducedMotion} />

          <div className="space-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Reply Language</span>
              <select
                value={primaryLanguage}
                onChange={(e) => onLanguageChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name} — {l.nativeName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Subject Focus</span>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
              >
                {SUBJECT_WORLDS.map((w) => (
                  <option key={w.id} value={w.name}>
                    {w.name}
                  </option>
                ))}
                <option value="General">General</option>
              </select>
            </label>

            <label className="flex cursor-pointer items-center justify-between pt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Hints before answer</span>
              <input
                type="checkbox"
                checked={hintMode}
                onChange={(e) => setHintMode(e.target.checked)}
                className="h-4 w-4 accent-cyan-600 dark:accent-cyan-400"
              />
            </label>

            {topicContext && (
              <label className="flex cursor-pointer items-start justify-between gap-2 rounded-xl border border-cyan-200/80 bg-cyan-50/70 p-2.5 text-[11px] text-slate-700 dark:border-cyan-500/30 dark:bg-[#0B1020] dark:text-slate-300">
                <span className="leading-snug">
                  <span className="block font-semibold text-cyan-800 dark:text-cyan-300">Lesson context</span>
                  {topicContext.lessonTitle}
                </span>
                <input
                  type="checkbox"
                  checked={useLessonContext}
                  onChange={(e) => setUseLessonContext(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-cyan-600 dark:accent-cyan-400"
                />
              </label>
            )}
          </div>
        </div>

        {/* Saved Conversations (Authenticated Only) */}
        {isAuthed ? (
          <div className="flex min-h-[140px] flex-1 flex-col gap-2 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Conversations</span>
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <MessageSquarePlus className="h-3 w-3" />
                <span>New</span>
              </button>
            </div>

            {sessionsError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                <p>{sessionsError}</p>
                <button
                  type="button"
                  onClick={() => void refreshSessions(false)}
                  className="mt-1 font-medium underline hover:text-rose-900 dark:hover:text-white"
                >
                  Retry
                </button>
              </div>
            )}

            {sessionsLoading && sessions.length === 0 ? (
              <div className="flex items-center gap-2 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Loading saved chats...</span>
              </div>
            ) : sessions.length === 0 ? (
              <p className="py-2 text-[11px] text-slate-500 dark:text-slate-400">
                No saved chats yet. Ask a question to start one.
              </p>
            ) : (
              <div className="space-y-1.5 overflow-y-auto pr-1">
                {sessions.map((s) => {
                  const isActive = activeSessionId === s.id;
                  const confirming = confirmDeleteId === s.id;
                  const isDeleting = deletingId === s.id;
                  return (
                    <div
                      key={s.id}
                      className={`group rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                        isActive
                          ? 'border-blue-400 bg-blue-50 text-blue-950 dark:border-blue-500/60 dark:bg-blue-600/15 dark:text-white'
                          : 'border-slate-200/80 bg-slate-50/70 text-slate-700 hover:border-blue-300 dark:border-slate-800 dark:bg-[#0B1020]/70 dark:text-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            startedFreshRef.current = false;
                            setConfirmDeleteId(null);
                            void loadSessionMessages(s.id);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-[11px] font-semibold">{s.title}</p>
                          <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            {getLanguageByCode(s.language_code).name} · {formatSessionDate(s.updated_at)}
                          </p>
                        </button>
                        {!confirming ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(s.id)}
                            className="shrink-0 rounded p-1 text-slate-400 opacity-75 hover:bg-rose-50 hover:text-rose-600 hover:opacity-100 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-red-300"
                            aria-label={`Delete conversation ${s.title}`}
                            title="Delete conversation"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        ) : (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteSession(s.id)}
                              className="rounded bg-rose-600 p-1 text-white hover:bg-rose-500 disabled:opacity-50"
                              aria-label="Confirm delete conversation"
                              title="Confirm delete"
                            >
                              {isDeleting ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Check className="h-3 w-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              aria-label="Cancel delete"
                              title="Cancel"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="border-t border-slate-200/80 pt-3 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
            Sign in to save conversations across sessions and devices. Guest messages stay only until you leave or sign out.
          </div>
        )}

        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Level: {gradeLevel}.{' '}
          {activeLang.supportTier === 'experimental'
            ? activeLang.regionNote
            : 'Technical terms stay accurate across languages.'}
        </p>
      </aside>

      {/* Conversation Column (first on mobile) */}
      <div className="order-1 flex min-h-[580px] flex-col rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-[#11192E] lg:order-2 lg:h-[calc(100vh-5.5rem)]">
        {/* Prominent Header: Language Switcher & Textbook Distinction */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-gradient-to-r from-blue-50/70 via-white to-violet-50/70 px-4 py-3.5 dark:border-slate-800 dark:from-[#131C33] dark:via-[#11192E] dark:to-[#181834] rounded-t-3xl sm:px-6">
          <div className="min-w-0">
            <h1 className="font-display text-base font-bold text-slate-900 dark:text-white sm:text-lg">
              AI Tutor — Bhasha Bot
            </h1>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              General AI answers (not from your uploaded PDF).
              {onOpenTextbooks && (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={onOpenTextbooks}
                    className="inline-flex items-center gap-1 font-semibold text-cyan-700 underline hover:text-cyan-800 dark:text-cyan-300 dark:hover:text-cyan-200"
                  >
                    <BookOpen className="h-3 w-3" />
                    Ask from My Textbooks
                  </button>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 shadow-sm dark:border-slate-700 dark:bg-[#0B1020] dark:text-slate-200">
              <Globe2 className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
              <span className="sr-only">Choose reply language</span>
              <select
                value={primaryLanguage}
                onChange={(e) => onLanguageChange(e.target.value)}
                aria-label="Choose reply language"
                className="bg-transparent text-xs font-medium text-slate-900 outline-none dark:bg-[#0B1020] dark:text-white"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name} ({l.nativeName})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 lg:hidden"
              aria-label="Start a new chat"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto bg-slate-50/40 p-4 dark:bg-transparent sm:p-6">
          {messagesLoading ? (
            <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
              <span>Restoring conversation...</span>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const msgLang = !isUser
                ? getLanguageByCode(msg.responseLanguageCode || primaryLanguage)
                : activeLang;
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-2xl rounded-2xl px-4 py-3.5 text-sm leading-relaxed shadow-sm ${
                      isUser
                        ? msg.failed
                          ? 'border border-rose-300 bg-rose-50 text-rose-900 dark:border-red-500/60 dark:bg-red-600/20 dark:text-red-100'
                          : 'bg-gradient-to-br from-blue-600 to-violet-600 text-white'
                        : 'border border-slate-200/90 bg-white text-slate-800 dark:border-slate-800 dark:bg-[#0B1020] dark:text-slate-200'
                    }`}
                    dir={isUser ? 'auto' : msgLang.rtl ? 'rtl' : 'ltr'}
                  >
                    {!isUser && (msg.detectedLanguage || msg.responseLanguageCode) && (
                      <p className="mb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {msg.detectedLanguage ? `Detected: ${msg.detectedLanguage} · ` : ''}
                        Responding in {msgLang.name}
                        {msg.languageSource === 'explicit_request' ? ' (requested)' : ''}
                      </p>
                    )}
                    <p dir={isUser ? 'auto' : undefined} className="whitespace-pre-wrap">{msg.content}</p>
                    {isUser && msg.failed && (
                      <p className="mt-1.5 text-[11px] text-rose-700 dark:text-red-300">Not sent — see retry below.</p>
                    )}

                    {!isUser && msg.hintNote && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                        <span className="font-semibold">Hint: </span>
                        {msg.hintNote}
                      </div>
                    )}

                    {!isUser && msg.keyTerms && msg.keyTerms.length > 0 && (
                      <div className="mt-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                        <p className="mb-1.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">Key Terms</p>
                        <div className="space-y-1">
                          {msg.keyTerms.map((kt, idx) => (
                            <p key={`${kt.term}_${idx}`} className="text-xs text-slate-600 dark:text-slate-300">
                              <span className="font-semibold text-slate-900 dark:text-white">{kt.term}:</span> {kt.meaning}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                    {!isUser && msg.followUpQuestion && (
                      <p className="mt-3 border-t border-slate-200/80 pt-2.5 text-xs italic text-blue-700 dark:border-slate-800 dark:text-blue-300">
                        Check yourself: {msg.followUpQuestion}
                      </p>
                    )}

                    {!isUser && msg.languageAccuracyNote && (
                      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">{msg.languageAccuracyNote}</p>
                    )}
                  </div>

                  {!isUser && voiceEnabled && (
                    <button
                      type="button"
                      onClick={() => speakText(msg.id, msg.content, msg.responseLanguageCode)}
                      aria-label={speakingMsgId === msg.id ? 'Stop reading message aloud' : 'Read message aloud'}
                      className={`mt-2 inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors ${
                        speakingMsgId === msg.id
                          ? 'border-cyan-400 bg-cyan-50 text-cyan-800 dark:border-cyan-500/60 dark:bg-cyan-500/15 dark:text-cyan-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700 dark:border-slate-800 dark:bg-[#0B1020] dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white'
                      }`}
                    >
                      {speakingMsgId === msg.id ? (
                        <VolumeX className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                      {speakingMsgId === msg.id ? 'Stop reading' : 'Read aloud'}
                    </button>
                  )}
                </div>
              );
            })
          )}

          {busy && (
            <div className="flex max-w-xs items-center gap-2 rounded-2xl border border-blue-200/80 bg-white px-4 py-3 text-xs text-slate-600 shadow-sm dark:border-slate-800 dark:bg-[#0B1020] dark:text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-600 dark:text-cyan-400" />
              <span>Thinking through the clearest explanation in {activeLang.name}...</span>
            </div>
          )}

          {saveWarning && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              {saveWarning}
            </p>
          )}

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200">
              <span>{error}</span>
              {failedPrompt && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRetryFailed}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Retry</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardFailed}
                    className="rounded-lg px-2 py-1 text-xs text-rose-700 hover:bg-rose-100 dark:text-red-200 dark:hover:bg-red-500/20"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Starter suggestions when chat is fresh */}
        {!messagesLoading && messages.length <= 1 && (
          <div className="space-y-2 border-t border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800/80 dark:bg-transparent sm:px-5">
            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Try asking one of these examples:</p>
            <div className="flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => void sendMessage(sp)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:border-blue-400 hover:bg-blue-50 hover:text-blue-900 dark:border-slate-700 dark:bg-[#0B1020] dark:text-slate-200 dark:hover:border-blue-500/60 dark:hover:text-white"
                >
                  {sp}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleSubmit} className="space-y-2 border-t border-slate-200/80 bg-white p-4 rounded-b-3xl dark:border-slate-800 dark:bg-transparent">
          {voiceNote && <p role="status" className="text-xs text-amber-700 dark:text-amber-200">{voiceNote}</p>}
          <div className="flex items-end gap-2">
            {voiceEnabled && (
              <button
                type="button"
                onClick={toggleListening}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-medium transition-colors ${
                  listening
                    ? 'border-cyan-500 bg-cyan-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-[#0B1020] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white'
                }`}
                aria-label={listening ? 'Stop voice input' : 'Speak your question'}
                title={listening ? 'Stop listening' : 'Speak your question'}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span className="hidden sm:inline">{listening ? 'Stop' : 'Speak'}</span>
              </button>
            )}
            <textarea
              rows={2}
              maxLength={2000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              dir={activeLang.rtl ? 'rtl' : 'ltr'}
              aria-label="Type your question for the AI tutor"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              placeholder={`Type or speak your question in ${activeLang.name}...`}
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#0B1020] dark:text-white"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-3 text-xs font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5 disabled:opacity-50"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          {input.length > 1600 && (
            <p className="text-right text-[10px] text-slate-500 dark:text-slate-400">{input.length}/2000 characters</p>
          )}
        </form>
      </div>
    </div>
  );
}
