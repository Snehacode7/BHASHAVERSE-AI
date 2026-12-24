export type PageId =
  | 'landing'
  | 'auth'
  | 'onboarding'
  | 'languages'
  | 'dashboard'
  | 'learning-path'
  | 'revision'
  | 'mentor'
  | 'universe'
  | 'subjects'
  | 'lesson'
  | 'visualizations'
  | 'textbook'
  | 'assessment'
  | 'progress'
  | 'achievements'
  | 'profile'
  | 'settings';

export type SubjectId = 'science' | 'math' | 'coding' | 'language' | 'gk';

export type GradeLevel =
  | 'Class 6'
  | 'Class 7'
  | 'Class 8'
  | 'Class 9'
  | 'Class 10'
  | 'Class 11'
  | 'Class 12'
  | 'Independent';

export type MascotState =
  | 'idle'
  | 'speaking'
  | 'thinking'
  | 'listening'
  | 'celebrating'
  | 'encouraging';

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  script: string;
  bcp47: string;
  regionNote: string;
  supportTier: 'core' | 'standard' | 'experimental';
  rtl?: boolean;
  sampleGreeting: string;
}

export interface SubjectWorld {
  id: SubjectId;
  name: string;
  worldTitle: string;
  tagline: string;
  description: string;
  accentHex: string;
  imageUrl: string;
  categories: string[];
  orbitRadius: number;
  orbitSpeed: number;
  planetSize: number;
}

export interface LessonBlock {
  heading: string;
  body: string;
  formula?: string;
  example?: string;
}

export interface TopicItem {
  id: string;
  subjectId: SubjectId;
  title: string;
  summary: string;
  difficulty: 'foundational' | 'intermediate' | 'advanced';
  recommendedGrade: GradeLevel;
  estimatedMinutes: number;
  prerequisites: string[];
  visualizationKey?: string;
  lessonTitle: string;
  lessonOverview: string;
  blocks: LessonBlock[];
  keyTerms: Array<{ term: string; definition: string }>;
  xpReward: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  criteriaLabel: string;
  xpBonus: number;
  target: number;
  metric:
    | 'lessonsCompleted'
    | 'mentorQuestions'
    | 'visualizationsUsed'
    | 'assessmentsCompleted'
    | 'textbookQueries'
    | 'languagesUsedCount';
}

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  target: number;
  metric:
    | 'lessonsCompleted'
    | 'mentorQuestions'
    | 'assessmentsCompleted'
    | 'visualizationsUsed'
    | 'textbookQueries';
}

export interface StudentProfile {
  id: string;
  displayName: string;
  email: string;
  gradeLevel: GradeLevel;
  learningGoal: string;
  primaryLanguage: string;
  bridgeLanguage: string;
  voiceEnabled: boolean;
  autoReadAloud: boolean;
  reducedMotion: boolean;
  onboardingDone: boolean;
  authMode: 'local' | 'supabase';
  createdAt: string;
}

export interface AssessmentRecord {
  id: string;
  subjectId: SubjectId;
  topicId: string;
  topicTitle: string;
  languageCode: string;
  totalQuestions: number;
  correctAnswers: number;
  scorePercent: number;
  completedAt: string;
  blindSpots: Array<{
    conceptName: string;
    severity: 'low' | 'moderate' | 'high';
    evidenceNote: string;
    reviewTip: string;
  }>;
  demonstratedStrengths: string[];
  prerequisiteSuggestions: Array<{ concept: string; reason: string }>;
  understandingSummary: string;
  nextSteps: string;
}

export interface ActivityEvent {
  id: string;
  kind: 'lesson' | 'mentor' | 'assessment' | 'visualization' | 'textbook' | 'language';
  title: string;
  detail: string;
  xpEarned: number;
  timestamp: string;
}

export interface LearningState {
  profile: StudentProfile | null;
  xp: number;
  streakDays: number;
  lastActiveDate: string | null;
  completedLessonIds: string[];
  exploredVisualizations: string[];
  languagesUsed: string[];
  mentorQuestionsCount: number;
  textbookQueriesCount: number;
  unlockedAchievementIds: string[];
  assessments: AssessmentRecord[];
  activity: ActivityEvent[];
}

export interface MentorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  detectedLanguage?: string;
  mascotState?: MascotState;
  hintNote?: string;
  languageAccuracyNote?: string;
  keyTerms?: Array<{ term: string; meaning: string }>;
  followUpQuestion?: string;
  responseLanguageCode?: string;
  languageSource?: 'explicit_request' | 'selected_preference';
  failed?: boolean;
  timestamp: string;
}

export interface AssessmentQuestion {
  id: string;
  conceptLabel: string;
  question: string;
  options: string[];
  correctIndex: number;
  hint: string;
  explanation: string;
}

export type TextbookStatus = 'processing' | 'ready' | 'failed';
export type TextbookEmbeddingStatus = 'pending' | 'complete' | 'partial' | 'lexical_only' | 'failed';
export type TextbookExtractionMethod = 'pdf_parse' | 'gemini_ocr' | 'plain_text' | 'pasted_text';

export interface TextbookSummary {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  pageCount: number | null;
  chunkCount: number;
  embeddedChunkCount: number;
  status: TextbookStatus;
  embeddingStatus: TextbookEmbeddingStatus;
  extractionMethod: TextbookExtractionMethod | null;
  errorMessage: string | null;
  subjectId: string | null;
  languageCode: string | null;
  createdAt: string;
  updatedAt: string;
  source: 'supabase' | 'guest';
}

export interface TextbookDocument extends TextbookSummary {
  previewChunks: Array<{
    chunkIndex: number;
    pageNumber: number | null;
    content: string;
  }>;
}

export interface TextbookAnswer {
  foundInTextbook: boolean;
  textbookAnswer: string;
  generalKnowledgeNote: string;
  citations: Array<{ pageNumber: number | null; excerpt: string }>;
  retrievedCount: number;
  matchMethod: 'hybrid_pgvector' | 'semantic' | 'lexical';
  embeddingWarning: string | null;
  responseLanguageCode: string;
  responseLanguageName: string;
  languageSource: 'explicit_request' | 'selected_preference';
}
