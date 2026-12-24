import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  HelpCircle,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { getLanguageByCode } from '../data/curriculum';
import {
  deleteTextbook,
  extractTextbook,
  getTextbookDetails,
  getTextbookDownloadUrl,
  listTextbooks,
  queryTextbook,
  reindexTextbook,
} from '../lib/api';
import { getOrCreateSessionKey } from '../lib/storage';
import type {
  TextbookAnswer,
  TextbookDocument,
  TextbookEmbeddingStatus,
  TextbookExtractionMethod,
  TextbookSummary,
} from '../types';

interface TextbookViewProps {
  authMode: 'local' | 'supabase';
  userId: string;
  languageCode: string;
  bridgeLanguage: string;
  onQueryExecuted: (bookTitle: string) => void;
}

type StudyMode = 'answer' | 'simplify' | 'summary' | 'exercise' | 'questions';

const MAX_BYTES = 10 * 1024 * 1024;

const STUDY_MODES: Array<{ key: StudyMode; label: string; placeholder: string }> = [
  { key: 'answer', label: 'Ask Question', placeholder: 'e.g. What is Newton’s first law?' },
  { key: 'simplify', label: 'Explain Simply', placeholder: 'e.g. Explain inertia like I am in Class 6' },
  { key: 'summary', label: 'Summary', placeholder: 'e.g. Summarize the main points of this chapter' },
  { key: 'exercise', label: 'Help with Exercise', placeholder: 'e.g. Help me solve question 2 step by step' },
  { key: 'questions', label: 'Revision Quiz', placeholder: 'e.g. Give me 3 revision quiz questions with answers' },
];

const SUGGESTED_QUESTIONS: Array<{ label: string; mode: StudyMode; prompt: string }> = [
  { label: 'Summarize main ideas', mode: 'summary', prompt: 'Summarize the main ideas of this chapter in simple bullet points.' },
  { label: 'Explain like I am new', mode: 'simplify', prompt: 'Explain the most important concept in this chapter simply with an example.' },
  { label: 'Make a 3-question revision quiz', mode: 'questions', prompt: 'Create 3 short revision quiz questions strictly from this chapter, with the correct answers clearly labeled at the end.' },
  { label: 'Key definitions & formulas', mode: 'answer', prompt: 'List the key definitions or formulas mentioned in this chapter.' },
];

const BOOK_COVER_GRADIENTS = [
  'from-blue-600 to-cyan-500',
  'from-violet-600 to-indigo-500',
  'from-emerald-600 to-teal-500',
  'from-rose-500 to-orange-400',
  'from-amber-500 to-yellow-500',
];

function getBookGradient(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return BOOK_COVER_GRADIENTS[sum % BOOK_COVER_GRADIENTS.length];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatExtractionMethod(method: TextbookExtractionMethod | null): string {
  switch (method) {
    case 'pdf_parse':
      return 'Read directly from PDF';
    case 'gemini_ocr':
      return 'Read from scanned pages (OCR)';
    case 'plain_text':
      return 'Text file';
    case 'pasted_text':
      return 'Pasted notes';
    default:
      return 'Extracted';
  }
}

function getStatusMeta(status: TextbookEmbeddingStatus): {
  label: string;
  explanation: string;
  className: string;
} {
  switch (status) {
    case 'complete':
      return {
        label: 'Ready for smart search',
        explanation: 'All sections are indexed so we can find answers by meaning and exact words.',
        className: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-teal-500/35 dark:bg-teal-500/10 dark:text-teal-200',
      };
    case 'partial':
      return {
        label: 'Partially ready',
        explanation: 'Some sections use smart search and the rest use keyword search. Tap "Finish Indexing" anytime.',
        className: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200',
      };
    case 'lexical_only':
      return {
        label: 'Keyword search active',
        explanation: 'You can still ask questions right now using exact words from your chapter.',
        className: 'border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-200',
      };
    case 'failed':
      return {
        label: 'Needs retry',
        explanation: 'Smart indexing did not finish. Try "Finish Indexing" when ready.',
        className: 'border-rose-200 bg-rose-50 text-rose-900 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-200',
      };
    default:
      return {
        label: 'Preparing...',
        explanation: 'We are getting this chapter ready for questions.',
        className: 'border-blue-200 bg-blue-50 text-blue-900 dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-200',
      };
  }
}

function formatMatchMethod(method: TextbookAnswer['matchMethod']): string {
  switch (method) {
    case 'hybrid_pgvector':
      return 'Smart + keyword match';
    case 'semantic':
      return 'Smart meaning match';
    default:
      return 'Keyword match';
  }
}

function friendlyQueryError(err: unknown): string {
  const status = (err as { status?: number })?.status;
  const code = (err as { code?: string })?.code;
  const raw = err instanceof Error ? err.message : '';
  if (code === 'ai_rate_limited' || status === 429) {
    return raw || 'The AI tutor is busy for a moment. Please wait a few seconds and tap Retry.';
  }
  if (code === 'ai_quota_exhausted') {
    return 'Daily AI limit reached for now. Your textbook is safe — please try asking again after the limit resets.';
  }
  return raw || 'Could not answer your question right now. Please tap Retry.';
}

export function TextbookView({
  authMode,
  userId,
  languageCode,
  bridgeLanguage,
  onQueryExecuted,
}: TextbookViewProps) {
  const isAuthed = authMode === 'supabase';
  const lang = getLanguageByCode(languageCode);
  const sessionKey = getOrCreateSessionKey();

  const [library, setLibrary] = useState<TextbookSummary[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');

  const [activeDoc, setActiveDoc] = useState<TextbookDocument | null>(null);
  const [docLoadingId, setDocLoadingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState<0 | 1 | 2 | 3>(0);
  const [uploadError, setUploadError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const [reindexingId, setReindexingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [signedLink, setSignedLink] = useState<{ bookId: string; url: string; fileName: string } | null>(null);
  const [linkLoadingId, setLinkLoadingId] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [mode, setMode] = useState<StudyMode>('answer');
  const [querying, setQuerying] = useState(false);
  const [queryError, setQueryError] = useState('');
  const [answer, setAnswer] = useState<TextbookAnswer | null>(null);

  const loadLibrary = useCallback(async () => {
    if (!isAuthed) {
      setLibrary([]);
      setLibraryError('');
      return;
    }
    setLibraryLoading(true);
    setLibraryError('');
    try {
      const res = await listTextbooks();
      setLibrary(res.textbooks ?? []);
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : 'Could not load your saved textbooks.');
    } finally {
      setLibraryLoading(false);
    }
  }, [isAuthed]);

  useEffect(() => {
    setActiveDoc(null);
    setAnswer(null);
    setSignedLink(null);
    setConfirmDeleteId(null);
    setUploadError('');
    setQueryError('');
    setActionMessage('');
    if (isAuthed) {
      void loadLibrary();
    } else {
      setLibrary([]);
      setLibraryError('');
    }
  }, [isAuthed, userId, loadLibrary]);

  const handleSelectSavedBook = async (book: TextbookSummary) => {
    setQueryError('');
    setActionMessage('');
    setSignedLink(null);
    setConfirmDeleteId(null);
    setDocLoadingId(book.id);
    try {
      const details = await getTextbookDetails(book.id);
      setActiveDoc(details);
      setAnswer(null);
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : 'Could not open this textbook.');
    } finally {
      setDocLoadingId(null);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setActionMessage('');
    setSignedLink(null);

    if (file.size === 0) {
      setUploadError('This file is empty. Please choose a PDF or TXT chapter with text inside.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_BYTES) {
      setUploadError('This file is bigger than 10 MB. Please upload a single chapter or smaller PDF.');
      e.target.value = '';
      return;
    }

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.txt') && file.type !== 'application/pdf' && file.type !== 'text/plain') {
      setUploadError('Please choose a PDF (.pdf) or plain text (.txt) file.');
      e.target.value = '';
      return;
    }

    setUploading(true);
    setUploadStep(1);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Could not read the selected file.'));
        reader.readAsDataURL(file);
      });

      setUploadStep(2);
      const timer = window.setTimeout(() => setUploadStep(3), 1200);
      try {
        const doc = await extractTextbook({
          title: title.trim() || file.name.replace(/\.(pdf|txt)$/i, ''),
          fileName: file.name,
          mimeType: file.type || (lower.endsWith('.pdf') ? 'application/pdf' : 'text/plain'),
          base64Data,
          languageCode,
          sessionKey,
        });

        setActiveDoc(doc);
        setAnswer(null);
        setTitle('');
        if (isAuthed) {
          setLibrary((prev) => [doc, ...prev.filter((item) => item.id !== doc.id)]);
          setActionMessage('Your textbook is ready and saved privately in your account.');
        } else {
          setActionMessage('Your textbook is ready! You can ask questions below.');
        }
      } finally {
        window.clearTimeout(timer);
      }
    } catch (err) {
      setUploadError(friendlyQueryError(err));
    } finally {
      setUploading(false);
      setUploadStep(0);
      e.target.value = '';
    }
  };

  const handlePasteImport = async (e: FormEvent) => {
    e.preventDefault();
    setUploadError('');
    setActionMessage('');
    setSignedLink(null);
    if (!rawText.trim()) {
      setUploadError('Paste some text from your chapter first.');
      return;
    }
    setUploading(true);
    setUploadStep(2);
    try {
      const timer = window.setTimeout(() => setUploadStep(3), 700);
      try {
        const doc = await extractTextbook({
          title: title.trim() || 'Pasted Chapter Notes',
          fileName: 'notes.txt',
          rawText: rawText.trim(),
          languageCode,
          sessionKey,
        });
        setActiveDoc(doc);
        setAnswer(null);
        setTitle('');
        setRawText('');
        setShowPasteBox(false);
        if (isAuthed) {
          setLibrary((prev) => [doc, ...prev.filter((item) => item.id !== doc.id)]);
          setActionMessage('Your notes are ready and saved privately.');
        } else {
          setActionMessage('Your notes are ready! Ask a question below.');
        }
      } finally {
        window.clearTimeout(timer);
      }
    } catch (err) {
      setUploadError(friendlyQueryError(err));
    } finally {
      setUploading(false);
      setUploadStep(0);
    }
  };

  const handleReindex = async (bookId: string) => {
    setReindexingId(bookId);
    setActionMessage('');
    setLibraryError('');
    try {
      const res = await reindexTextbook(bookId);
      setLibrary((prev) => prev.map((b) => (b.id === bookId ? res.textbook : b)));
      if (activeDoc?.id === bookId) {
        setActiveDoc((prev) => (prev ? { ...prev, ...res.textbook } : prev));
      }
      setActionMessage(
        res.failedCount > 0
          ? `Indexed ${res.newlyEmbeddedCount} more section(s). ${res.failedCount} still waiting — you can retry later.`
          : res.newlyEmbeddedCount > 0
            ? `All caught up! Indexed ${res.newlyEmbeddedCount} remaining section(s).`
            : 'Every section in this chapter is already ready for smart search.',
      );
    } catch (err) {
      setLibraryError(friendlyQueryError(err));
    } finally {
      setReindexingId(null);
    }
  };

  const handleDelete = async (bookId: string) => {
    setDeletingId(bookId);
    setLibraryError('');
    setActionMessage('');
    try {
      const res = await deleteTextbook(bookId);
      setLibrary((prev) => prev.filter((b) => b.id !== bookId));
      if (activeDoc?.id === bookId) {
        setActiveDoc(null);
        setAnswer(null);
      }
      if (signedLink?.bookId === bookId) {
        setSignedLink(null);
      }
      setConfirmDeleteId(null);
      setActionMessage(res.storageWarning || 'Textbook removed from your library.');
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : 'Could not delete this textbook.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleGetDownloadLink = async (bookId: string) => {
    setLinkLoadingId(bookId);
    setLibraryError('');
    try {
      const res = await getTextbookDownloadUrl(bookId);
      setSignedLink({ bookId, url: res.url, fileName: res.fileName });
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : 'Could not create a download link.');
    } finally {
      setLinkLoadingId(null);
    }
  };

  const runQuery = async (overrideQuestion?: string, overrideMode?: StudyMode) => {
    const qText = (overrideQuestion ?? question).trim();
    const qMode = overrideMode ?? mode;
    if (!activeDoc || !qText) return;
    if (overrideQuestion) setQuestion(overrideQuestion);
    if (overrideMode) setMode(overrideMode);
    setQueryError('');
    setQuerying(true);
    try {
      const res = await queryTextbook({
        bookId: activeDoc.id,
        sessionKey,
        chunks: activeDoc.source === 'guest' ? activeDoc.previewChunks : undefined,
        question: qText,
        mode: qMode,
        targetLanguage: languageCode,
        bridgeLanguage,
      });
      setAnswer(res);
      onQueryExecuted(activeDoc.title);
    } catch (err) {
      setQueryError(friendlyQueryError(err));
    } finally {
      setQuerying(false);
    }
  };

  const handleAsk = async (e: FormEvent) => {
    e.preventDefault();
    await runQuery();
  };

  const activeModeMeta = STUDY_MODES.find((m) => m.key === mode) ?? STUDY_MODES[0];
  const answerLang = answer ? getLanguageByCode(answer.responseLanguageCode) : lang;
  const activeStatusMeta = activeDoc ? getStatusMeta(activeDoc.embeddingStatus) : null;

  return (
    <div className="space-y-6">
      {/* Vibrant Banner Header */}
      <section className="overflow-hidden rounded-3xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50 via-white to-sky-50 shadow-sm dark:border-slate-700/80 dark:from-[#0F2625] dark:via-[#11192E] dark:to-[#12203B]">
        <div className="grid items-stretch lg:grid-cols-[1.25fr_1fr]">
          <div className="flex flex-col justify-center space-y-2 p-6 sm:p-8">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Textbook Intelligence · Your Personal Study Shelf
            </p>
            <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
              My Textbooks
            </h1>
            <p className="max-w-xl text-sm text-slate-600 dark:text-slate-300">
              Upload any school chapter (PDF or TXT, up to 10 MB), ask questions in <strong className="font-semibold text-slate-900 dark:text-white">{lang.name}</strong>, make instant revision quizzes, and see exact page numbers from your book.
            </p>
          </div>
          <div className="aspect-[16/9] w-full overflow-hidden bg-sky-50 lg:aspect-auto lg:h-full">
            <img
              src="/src/assets/images/banner_textbook_library_1798058544938.jpg"
              alt="Stack of colorful school textbooks with a glowing open book and magnifying glass"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {!isAuthed && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <span>
            You are using Guest Mode. Uploaded chapters work right now, but are cleared when you leave. Sign in to save your personal textbook library privately.
          </span>
        </div>
      )}

      {actionMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-teal-500/35 dark:bg-teal-500/10 dark:text-teal-100"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-teal-300" aria-hidden="true" />
          <span>{actionMessage}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        {/* Left Column: Upload & Personal Library */}
        <div className="space-y-5">
          <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
            <label className="block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Chapter Name (optional)</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Class 9 Science — Motion"
                maxLength={180}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>

            {/* Primary Upload Area */}
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/50 p-6 text-center transition-colors hover:border-blue-500 hover:bg-blue-50 dark:border-blue-500/45 dark:bg-slate-900/60 dark:hover:border-blue-400">
              {uploading ? (
                <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-sm">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <span className="mt-3 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm">
                {uploading ? 'Processing Chapter...' : 'Upload Your Textbook'}
              </span>
              <span className="mt-2.5 text-xs text-slate-600 dark:text-slate-300">
                Supports <strong className="font-semibold text-slate-900 dark:text-white">PDF</strong> or <strong className="font-semibold text-slate-900 dark:text-white">TXT</strong> files (up to 10 MB)
              </span>
              <input
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                onChange={handleFileUpload}
                className="hidden"
                disabled={uploading}
                aria-label="Upload PDF or TXT textbook file"
              />
            </label>

            {/* 3-Step Visual Upload Progress */}
            {uploading && (
              <div className="space-y-2 rounded-2xl border border-blue-200 bg-blue-50 p-3.5 text-xs dark:border-blue-500/30 dark:bg-blue-500/10" role="status">
                {[
                  { step: 1, label: 'Reading your file' },
                  { step: 2, label: 'Finding pages and text' },
                  { step: 3, label: 'Getting chapter ready for questions' },
                ].map((item) => {
                  const done = uploadStep > item.step;
                  const active = uploadStep === item.step;
                  return (
                    <div key={item.step} className="flex items-center gap-2">
                      {done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-teal-300" />
                      ) : active ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600 dark:text-blue-300" />
                      ) : (
                        <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-400 dark:border-slate-600" />
                      )}
                      <span className={active || done ? 'font-medium text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}>
                        {item.step}. {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Paste Option */}
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-semibold text-slate-700 hover:text-blue-700 dark:text-slate-300 dark:hover:text-white"
                aria-expanded={showPasteBox}
              >
                <span>No file handy? Paste chapter text instead</span>
                {showPasteBox ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showPasteBox && (
                <form onSubmit={handlePasteImport} className="mt-3 space-y-2.5">
                  <textarea
                    rows={4}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Paste paragraphs from your notes or chapter here..."
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={uploading || !rawText.trim()}
                    className="w-full rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-700 dark:hover:bg-slate-600"
                  >
                    {uploading ? 'Saving Notes...' : 'Use This Text'}
                  </button>
                </form>
              )}
            </div>

            {uploadError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100">
                {uploadError}
              </div>
            )}
          </div>

          {/* Saved Library with Book-Cover Previews */}
          {isAuthed && (
            <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold tracking-wide text-slate-700 uppercase dark:text-slate-200">
                  Your Saved Books ({library.length})
                </h2>
                <button
                  type="button"
                  onClick={() => void loadLibrary()}
                  disabled={libraryLoading}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RefreshCw className={`h-3 w-3 ${libraryLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {libraryError && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100">
                  {libraryError}
                </p>
              )}

              {libraryLoading && library.length === 0 ? (
                <div className="flex items-center justify-center py-6 text-xs text-slate-600 dark:text-slate-300">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading your books...
                </div>
              ) : library.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                  Your saved textbooks will appear here after you upload one above.
                </p>
              ) : (
                <div className="space-y-3">
                  {library.map((book) => {
                    const isSelected = activeDoc?.id === book.id;
                    const meta = getStatusMeta(book.embeddingStatus);
                    const isConfirmingDelete = confirmDeleteId === book.id;
                    const coverGrad = getBookGradient(book.title);
                    const extLabel = book.mimeType === 'application/pdf' ? 'PDF' : 'TXT';
                    return (
                      <div
                        key={book.id}
                        className={`rounded-2xl border p-3 transition-colors ${
                          isSelected
                            ? 'border-blue-400 bg-blue-50/70 dark:border-blue-500/70 dark:bg-blue-600/10'
                            : 'border-slate-200 bg-slate-50/70 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-600'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectSavedBook(book)}
                          className="flex w-full items-start gap-3 text-left"
                        >
                          {/* Illustrated Book Cover Preview */}
                          <div className={`flex h-16 w-12 shrink-0 flex-col justify-between rounded-lg bg-gradient-to-br ${coverGrad} p-1.5 text-white shadow-sm`}>
                            <span className="text-[9px] font-bold tracking-wider uppercase opacity-90">
                              {extLabel}
                            </span>
                            <BookOpen className="h-4 w-4 opacity-90" aria-hidden="true" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="line-clamp-1 text-sm font-bold text-slate-900 dark:text-white">
                                {book.title}
                              </p>
                              {docLoadingId === book.id && (
                                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {formatBytes(book.fileSizeBytes)}
                              {book.pageCount ? ` · ${book.pageCount} pages` : ''}
                            </p>
                            <p className="mt-1.5 text-[11px] font-semibold text-blue-700 dark:text-cyan-300">
                              {meta.label}
                            </p>
                          </div>
                        </button>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => void handleSelectSavedBook(book)}
                            className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-cyan-300"
                          >
                            Ask This Textbook →
                          </button>

                          <div className="flex items-center gap-1.5">
                            {book.embeddingStatus !== 'complete' && (
                              <button
                                type="button"
                                onClick={() => void handleReindex(book.id)}
                                disabled={reindexingId === book.id}
                                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                              >
                                <RefreshCw className={`h-3 w-3 ${reindexingId === book.id ? 'animate-spin' : ''}`} />
                                {reindexingId === book.id ? 'Indexing...' : 'Index'}
                              </button>
                            )}

                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(book.id)}
                                  disabled={deletingId === book.id}
                                  className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                                >
                                  {deletingId === book.id ? '...' : 'Delete'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:text-slate-200"
                                >
                                  Keep
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(book.id)}
                                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 dark:hover:text-rose-300"
                                aria-label={`Delete ${book.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Study & Ask */}
        <div className="space-y-5">
          {!activeDoc ? (
            <div className="flex min-h-[400px] flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-sm">
                <BookOpen className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold text-slate-900 dark:text-white">
                Turn Any Chapter Into a Study Buddy
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-300">
                Upload a textbook chapter on the left and we will read it carefully for you. Here is how it works:
              </p>
              <div className="mt-6 grid w-full max-w-xl gap-3 text-left sm:grid-cols-3">
                {[
                  { num: '1', title: 'Upload chapter', desc: 'Pick a PDF or TXT file (up to 10 MB).' },
                  { num: '2', title: 'Ask or quiz yourself', desc: 'Use suggested questions or make a revision quiz.' },
                  { num: '3', title: 'See page proof', desc: 'Every answer cites real page numbers.' },
                ].map((step) => (
                  <div
                    key={step.num}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-blue-600 font-mono text-xs font-bold text-white">
                      {step.num}
                    </span>
                    <p className="mt-2.5 text-xs font-bold text-slate-900 dark:text-white">{step.title}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">{step.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Active Book Header */}
              <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`flex h-12 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${getBookGradient(activeDoc.title)} text-white shadow-sm`}>
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        {activeDoc.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {activeDoc.fileName} · {formatExtractionMethod(activeDoc.extractionMethod)} ·{' '}
                        {activeDoc.pageCount ? `${activeDoc.pageCount} page(s)` : 'Page numbers not available'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={querying}
                      onClick={() =>
                        void runQuery(
                          'Create 3 short revision quiz questions strictly from this chapter with the correct answers at the end.',
                          'questions',
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                    >
                      <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Revision Quiz
                    </button>
                    {activeDoc.source === 'supabase' && (
                      <button
                        type="button"
                        onClick={() => void handleGetDownloadLink(activeDoc.id)}
                        disabled={linkLoadingId === activeDoc.id}
                        className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {linkLoadingId === activeDoc.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5" />
                        )}
                        Download File
                      </button>
                    )}
                  </div>
                </div>

                {activeStatusMeta && (
                  <div className={`rounded-xl border px-3.5 py-2.5 text-xs ${activeStatusMeta.className}`}>
                    <p className="font-bold">
                      {activeStatusMeta.label} ({activeDoc.embeddedChunkCount} of {activeDoc.chunkCount} sections indexed)
                    </p>
                    <p className="mt-0.5 opacity-90">{activeStatusMeta.explanation}</p>
                  </div>
                )}

                {signedLink?.bookId === activeDoc.id && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900 dark:border-blue-500/35 dark:bg-blue-500/10 dark:text-blue-100">
                    <span>Your private link is ready (valid for 60 seconds).</span>
                    <a
                      href={signedLink.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open {signedLink.fileName}
                    </a>
                  </div>
                )}
              </div>

              {/* Ask Form + Suggested Questions */}
              <form
                onSubmit={handleAsk}
                className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]"
              >
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Choose study mode
                  </p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Study mode">
                    {STUDY_MODES.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setMode(m.key)}
                        aria-pressed={mode === m.key}
                        className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                          mode === m.key
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Suggested questions */}
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <Sparkles className="h-3 w-3 text-amber-500" aria-hidden="true" />
                    Quick ideas to ask:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {SUGGESTED_QUESTIONS.map((sq) => (
                      <button
                        key={sq.label}
                        type="button"
                        disabled={querying}
                        onClick={() => void runQuery(sq.prompt, sq.mode)}
                        className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-500/35 dark:bg-blue-950/30 dark:text-blue-200"
                      >
                        {sq.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={activeModeMeta.placeholder}
                    maxLength={1500}
                    dir={lang.rtl ? 'rtl' : 'ltr'}
                    aria-label="Ask a question about your textbook"
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={querying || !question.trim()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                  >
                    {querying ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    <span>{querying ? 'Finding...' : 'Ask This Textbook'}</span>
                  </button>
                </div>

                {queryError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100"
                  >
                    <span>{queryError}</span>
                    <button
                      type="button"
                      disabled={querying}
                      onClick={() => void runQuery()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  </div>
                )}
              </form>

              {/* Grounded Answer + Citations */}
              {answer && (
                <div className="space-y-4">
                  <div
                    className={`rounded-3xl border p-6 ${
                      answer.foundInTextbook
                        ? 'border-emerald-200 bg-emerald-50/70 dark:border-teal-500/40 dark:bg-teal-500/10'
                        : 'border-amber-200 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-500/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <p
                        className={`font-bold ${
                          answer.foundInTextbook
                            ? 'text-emerald-800 dark:text-teal-200'
                            : 'text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        {answer.foundInTextbook
                          ? 'Answer From Your Textbook (Grounded)'
                          : 'Not Found Directly in Your Textbook'}
                      </p>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">
                        {formatMatchMethod(answer.matchMethod)} · {answer.responseLanguageName}
                      </span>
                    </div>

                    <p
                      className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-900 dark:text-white sm:text-[15px]"
                      dir={answerLang.rtl ? 'rtl' : 'ltr'}
                    >
                      {answer.textbookAnswer}
                    </p>

                    {answer.citations.length > 0 && (
                      <div className="mt-5 space-y-2.5 border-t border-emerald-200 pt-4 dark:border-teal-500/25">
                        <p className="text-xs font-bold text-emerald-800 dark:text-teal-200">
                          Where We Found This in Your Book
                        </p>
                        {answer.citations.map((c, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-emerald-200/80 bg-white px-3.5 py-2.5 text-xs text-slate-700 dark:border-teal-500/20 dark:bg-slate-950/60 dark:text-slate-200"
                          >
                            <span className="mr-2 inline-block rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800 dark:bg-teal-500/20 dark:text-teal-200">
                              {c.pageNumber ? `Page ${c.pageNumber}` : 'Page unnumbered'}
                            </span>
                            <span dir="auto">{c.excerpt}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {answer.generalKnowledgeNote && (
                    <div className="rounded-3xl border border-violet-200 bg-violet-50/60 p-5 dark:border-violet-500/35 dark:bg-violet-950/20">
                      <p className="text-xs font-bold text-violet-800 dark:text-violet-200">
                        Extra General AI Explanation (Not From Your Textbook)
                      </p>
                      <p
                        className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200"
                        dir={answerLang.rtl ? 'rtl' : 'ltr'}
                      >
                        {answer.generalKnowledgeNote}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Preview Extracted Text */}
              <details className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-[#11192E]">
                <summary className="cursor-pointer text-xs font-semibold text-slate-700 hover:text-blue-700 dark:text-slate-300 dark:hover:text-white">
                  Preview text read from this chapter ({activeDoc.previewChunks.length} sample section(s))
                </summary>
                <div className="mt-4 space-y-3">
                  {activeDoc.previewChunks.slice(0, 3).map((ch) => (
                    <div
                      key={ch.chunkIndex}
                      className="border-t border-slate-200 pt-2.5 text-xs text-slate-600 first:border-t-0 first:pt-0 dark:border-slate-800 dark:text-slate-300"
                    >
                      <p className="mb-1 font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Section {ch.chunkIndex + 1} ·{' '}
                        {ch.pageNumber ? `Page ${ch.pageNumber}` : 'Page not numbered'}
                      </p>
                      <p dir="auto" className="leading-relaxed">{ch.content}</p>
                    </div>
                  ))}
                </div>
              </details>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
