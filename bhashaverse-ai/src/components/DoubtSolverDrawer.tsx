import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Globe2,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LANGUAGES, getLanguageByCode } from '../data/curriculum';
import {
  askBhashaBot,
  createMentorSession,
  fetchMentorSessionMessages,
  listMentorSessions,
} from '../lib/api';
import {
  buildDoubtSessionTitle,
  createDoubtClientRequestId,
  findLastUserQuestion,
  mapDbMessageToDoubtTurn,
  selectDoubtSessionId,
  type DoubtTurn,
  type FailedDoubtRequest,
} from '../lib/doubtSession';

interface DoubtSolverDrawerProps {
  open: boolean;
  onClose: () => void;
  authMode: 'local' | 'supabase';
  userId: string;
  activeSessionId: string | null;
  onActiveSessionIdChange: (id: string | null) => void;
  primaryLanguage: string;
  bridgeLanguage: string;
  gradeLevel: string;
  subject: string;
  topicId?: string | null;
  lessonTitle?: string;
  lessonOverview?: string;
  voiceEnabled: boolean;
  onLanguageChange: (code: string) => void;
  onQuestionAsked: (subject: string, langCode: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function DoubtSolverDrawer({
  open,
  onClose,
  authMode,
  userId,
  activeSessionId,
  onActiveSessionIdChange,
  primaryLanguage,
  bridgeLanguage,
  gradeLevel,
  subject,
  topicId = null,
  lessonTitle,
  lessonOverview,
  voiceEnabled,
  onLanguageChange,
  onQuestionAsked,
}: DoubtSolverDrawerProps) {
  const isAuthed = authMode === 'supabase';
  const userKey = `${authMode}:${userId}`;
  const activeLang = getLanguageByCode(primaryLanguage);

  const [turns, setTurns] = useState<DoubtTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState('');
  const [saveWarning, setSaveWarning] = useState('');
  const [failedRequest, setFailedRequest] = useState<FailedDoubtRequest | null>(null);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [lastQuestion, setLastQuestion] = useState('');

  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const activeUserKeyRef = useRef<string>(userKey);
  const hydratedSessionIdRef = useRef<string | null>(null);
  const checkedEmptySessionsRef = useRef(false);
  const sessionCreationPromiseRef = useRef<Promise<string> | null>(null);
  const restoreSeqRef = useRef(0);

  // Isolate state cleanly whenever switching between guest and authenticated accounts
  useEffect(() => {
    if (activeUserKeyRef.current === userKey) return;
    activeUserKeyRef.current = userKey;
    hydratedSessionIdRef.current = null;
    checkedEmptySessionsRef.current = false;
    sessionCreationPromiseRef.current = null;
    restoreSeqRef.current += 1;
    setTurns([]);
    setInput('');
    setBusy(false);
    setRestoring(false);
    setError('');
    setSaveWarning('');
    setFailedRequest(null);
    setLastQuestion('');
  }, [userKey]);

  // Restore saved AI Tutor session messages when authenticated drawer opens
  const restoreCloudSession = useCallback(async () => {
    if (!isAuthed || !open) return;
    const seq = ++restoreSeqRef.current;

    if (activeSessionId && hydratedSessionIdRef.current === activeSessionId) {
      return;
    }
    if (!activeSessionId && checkedEmptySessionsRef.current) {
      return;
    }

    setRestoring(true);
    setError('');
    try {
      let targetId = activeSessionId;
      if (!targetId) {
        const listRes = await listMentorSessions();
        if (seq !== restoreSeqRef.current) return;
        targetId = selectDoubtSessionId(null, listRes.sessions ?? []);
        if (!targetId) {
          checkedEmptySessionsRef.current = true;
          setTurns([]);
          setLastQuestion('');
          return;
        }
        onActiveSessionIdChange(targetId);
      }

      const data = await fetchMentorSessionMessages(targetId);
      if (seq !== restoreSeqRef.current) return;
      const restored = data.messages.map(mapDbMessageToDoubtTurn);
      hydratedSessionIdRef.current = data.session.id;
      checkedEmptySessionsRef.current = false;
      setTurns(restored);
      setLastQuestion(findLastUserQuestion(restored));
    } catch (err) {
      if (seq !== restoreSeqRef.current) return;
      const status = (err as { status?: number })?.status;
      if (status === 404 || status === 403 || status === 400) {
        hydratedSessionIdRef.current = null;
        checkedEmptySessionsRef.current = false;
        onActiveSessionIdChange(null);
        setTurns([]);
        setLastQuestion('');
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Could not restore your saved doubt history.',
      );
    } finally {
      if (seq === restoreSeqRef.current) {
        setRestoring(false);
      }
    }
  }, [activeSessionId, isAuthed, onActiveSessionIdChange, open]);

  useEffect(() => {
    if (!open || !isAuthed) return;
    void restoreCloudSession();
  }, [open, isAuthed, activeSessionId, restoreCloudSession]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, open, busy]);

  useEffect(() => {
    return () => {
      recRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (!open) return null;

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  };

  const speak = (id: string, text: string, langCode?: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (speakingId === id) {
      setSpeakingId(null);
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = getLanguageByCode(langCode || primaryLanguage).bcp47;
    utter.onstart = () => setSpeakingId(id);
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    window.speechSynthesis.speak(utter);
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setError('Voice input is not supported in this browser. Please type your doubt below.');
      return;
    }
    const rec = new SR();
    rec.lang = activeLang.bcp47;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript || '';
      if (text) setInput((p) => (p ? `${p} ${text}` : text));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const ensureAuthenticatedSession = async (): Promise<string> => {
    if (activeSessionId) return activeSessionId;
    if (sessionCreationPromiseRef.current) return sessionCreationPromiseRef.current;

    const promise = createMentorSession({
      title: buildDoubtSessionTitle(lessonTitle, subject),
      subject,
      topicId,
      languageCode: primaryLanguage,
    })
      .then((created) => {
        hydratedSessionIdRef.current = created.session.id;
        checkedEmptySessionsRef.current = false;
        onActiveSessionIdChange(created.session.id);
        return created.session.id;
      })
      .finally(() => {
        sessionCreationPromiseRef.current = null;
      });

    sessionCreationPromiseRef.current = promise;
    return promise;
  };

  const sendDoubt = async (
    question: string,
    isExplainAgain = false,
    retryState?: FailedDoubtRequest,
  ) => {
    const clean = question.trim();
    if (!clean || busy) return;
    if (clean.length > 2000) {
      setError('Question is too long. Please keep it under 2000 characters.');
      return;
    }

    setError('');
    setSaveWarning('');
    setFailedRequest(null);
    stopSpeech();
    if (!isExplainAgain && !retryState) setInput('');
    setLastQuestion(clean);

    const tempUserMsgId = retryState?.tempUserMsgId ?? `du_${Date.now()}`;
    const clientRequestId = retryState?.clientRequestId ?? createDoubtClientRequestId();
    const displayContent = isExplainAgain
      ? `Please explain "${clean}" again even more simply with an everyday example.`
      : clean;
    const prompt = retryState?.prompt ?? (isExplainAgain
      ? `Please explain your previous answer about "${clean}" again step by step in very simple words with one relatable everyday life example.`
      : clean);

    const priorHistory = turns
      .filter((t) => !t.failed && t.id !== tempUserMsgId)
      .slice(-6)
      .map((t) => ({ role: t.role, content: t.content }));

    const baseTurns: DoubtTurn[] = retryState
      ? turns.map((t) => (t.id === tempUserMsgId ? { ...t, failed: false } : t))
      : [
          ...turns,
          {
            id: tempUserMsgId,
            role: 'user',
            content: isAuthed ? prompt : displayContent,
          },
        ];

    setTurns(baseTurns);
    setBusy(true);

    let targetSessionId: string | null = isAuthed
      ? (retryState?.sessionId ?? activeSessionId ?? null)
      : null;

    try {
      if (isAuthed && !targetSessionId) {
        targetSessionId = await ensureAuthenticatedSession();
      }

      const res = await askBhashaBot({
        message: prompt,
        targetLanguage: primaryLanguage,
        bridgeLanguage,
        gradeLevel,
        subject,
        topicId,
        lessonTitle,
        lessonOverview,
        hintMode: false,
        history: priorHistory,
        sessionId: isAuthed ? targetSessionId : undefined,
        clientRequestId: isAuthed ? clientRequestId : undefined,
      });

      const assistantTurn: DoubtTurn = {
        id: res.assistantMessageId || `da_${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        responseLanguageCode: res.responseLanguageCode || primaryLanguage,
        followUpQuestion: res.followUpQuestion,
        keyTerms: res.keyTerms,
      };

      setTurns(
        baseTurns
          .map((t) =>
            t.id === tempUserMsgId && res.userMessageId
              ? { ...t, id: res.userMessageId, failed: false }
              : t,
          )
          .concat(assistantTurn),
      );

      if (isAuthed) {
        if (res.sessionId) {
          hydratedSessionIdRef.current = res.sessionId;
          if (res.sessionId !== activeSessionId) {
            onActiveSessionIdChange(res.sessionId);
          }
        }
        if (res.saveWarning) {
          setSaveWarning(res.saveWarning);
        }
      }

      onQuestionAsked(subject, primaryLanguage);
    } catch (err) {
      setTurns(
        baseTurns.map((t) => (t.id === tempUserMsgId ? { ...t, failed: true } : t)),
      );
      setFailedRequest({
        tempUserMsgId,
        question: clean,
        isExplainAgain,
        prompt,
        clientRequestId,
        sessionId: targetSessionId,
      });
      setError(
        err instanceof Error
          ? err.message
          : 'Bhasha Bot could not respond right now. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendDoubt(input);
  };

  const handleRetryFailed = () => {
    if (!failedRequest || busy) return;
    void sendDoubt(failedRequest.question, failedRequest.isExplainAgain, failedRequest);
  };

  const handleDismissFailed = () => {
    if (!failedRequest) return;
    const id = failedRequest.tempUserMsgId;
    setTurns((prev) => prev.filter((t) => t.id !== id));
    setFailedRequest(null);
    setError('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px] dark:bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label="Bhasha Bot Doubt Solver"
    >
      <button
        type="button"
        className="flex-1 cursor-default"
        aria-label="Close doubt solver overlay"
        onClick={() => {
          stopSpeech();
          onClose();
        }}
      />
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-[#0F172A]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-blue-50 via-violet-50 to-cyan-50 p-4 dark:border-slate-800 dark:from-blue-950/50 dark:via-violet-950/40 dark:to-cyan-950/40">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Quick Doubt Solver
              </h2>
            </div>
            <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
              {lessonTitle ? `Helping with: ${lessonTitle}` : `Subject: ${subject}`}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {isAuthed
                ? 'Synced with your saved AI Tutor chat history.'
                : 'Guest mode — doubts are not saved after reload.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onClose();
            }}
            aria-label="Close Doubt Solver"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-white/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Language row */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <Globe2 className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
            Reply language
          </span>
          <select
            value={primaryLanguage}
            onChange={(e) => onLanguageChange(e.target.value)}
            aria-label="Choose reply language"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.nativeName})
              </option>
            ))}
          </select>
        </div>

        {/* Conversation */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {restoring && turns.length === 0 && (
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-cyan-400" />
              Restoring your saved chat...
            </div>
          )}

          {!restoring && turns.length === 0 && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Stuck on a word, formula, or step? Ask in <strong>{activeLang.name}</strong> and Bhasha Bot will break it down gently.
              </p>
              <div className="space-y-2">
                {[
                  lessonTitle
                    ? `Explain "${lessonTitle}" step by step with an everyday example.`
                    : `Give me a simple everyday example of a key idea in ${subject}.`,
                  'What is the easiest way to remember this concept?',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendDoubt(prompt)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:border-blue-500/60"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {turns.map((turn, idx) => {
            const isUser = turn.role === 'user';
            const msgLang = !isUser
              ? getLanguageByCode(turn.responseLanguageCode || primaryLanguage)
              : activeLang;
            const isLastAssistant = !isUser && idx === turns.length - 1;
            return (
              <div key={turn.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  dir={isUser ? 'auto' : msgLang.rtl ? 'rtl' : 'ltr'}
                  className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? turn.failed
                        ? 'border border-rose-300 bg-rose-50 text-rose-900 dark:border-red-500/60 dark:bg-red-600/20 dark:text-red-100'
                        : 'bg-gradient-to-br from-blue-600 to-violet-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100'
                  }`}
                >
                  <p dir={isUser ? 'auto' : undefined} className="whitespace-pre-wrap">
                    {turn.content}
                  </p>
                  {isUser && turn.failed && (
                    <p className="mt-1.5 text-[11px] text-rose-700 dark:text-red-300">
                      Not sent — see retry below.
                    </p>
                  )}
                  {!isUser && turn.keyTerms && turn.keyTerms.length > 0 && (
                    <div className="mt-2.5 space-y-1 border-t border-slate-200 pt-2 text-xs dark:border-slate-700">
                      {turn.keyTerms.slice(0, 3).map((kt) => (
                        <p key={kt.term}>
                          <strong className="font-semibold text-blue-700 dark:text-cyan-300">{kt.term}:</strong>{' '}
                          {kt.meaning}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {!isUser && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {voiceEnabled && (
                      <button
                        type="button"
                        onClick={() => speak(turn.id, turn.content, turn.responseLanguageCode)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        {speakingId === turn.id ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                        {speakingId === turn.id ? 'Stop' : 'Read aloud'}
                      </button>
                    )}
                    {isLastAssistant && lastQuestion && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void sendDoubt(lastQuestion, true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-100 px-2.5 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-200 disabled:opacity-50 dark:bg-violet-500/20 dark:text-violet-200 dark:hover:bg-violet-500/30"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Explain Again (Simpler)
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {busy && (
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-cyan-400" />
              Thinking of a super clear example in {activeLang.name}...
            </div>
          )}

          {saveWarning && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              {saveWarning}
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
            >
              <span>{error}</span>
              {failedRequest && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRetryFailed}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissFailed}
                    className="rounded-lg px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-100 dark:text-red-200 dark:hover:bg-red-500/20"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex items-end gap-2">
            {voiceEnabled && (
              <button
                type="button"
                onClick={toggleMic}
                aria-label={listening ? 'Stop voice input' : 'Speak your doubt'}
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                  listening
                    ? 'border-cyan-600 bg-cyan-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
            <textarea
              rows={2}
              maxLength={2000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              dir={activeLang.rtl ? 'rtl' : 'ltr'}
              placeholder={`Ask your doubt in ${activeLang.name}...`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendDoubt(input);
                }
              }}
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={busy || restoring || !input.trim()}
              aria-label="Send doubt"
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 px-3.5 text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
