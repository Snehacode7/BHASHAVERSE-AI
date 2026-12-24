import type { AiMessageRecord, AiSessionSummary } from './api';

export interface DoubtTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  responseLanguageCode?: string;
  followUpQuestion?: string;
  keyTerms?: Array<{ term: string; meaning: string }>;
  failed?: boolean;
}

export interface FailedDoubtRequest {
  tempUserMsgId: string;
  question: string;
  isExplainAgain: boolean;
  prompt: string;
  clientRequestId: string;
  sessionId: string | null;
}

export function createDoubtClientRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `doubt_${Date.now()}_${rand}`;
}

export function mapDbMessageToDoubtTurn(row: AiMessageRecord): DoubtTurn {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    responseLanguageCode: row.role === 'assistant' && row.detected_language ? row.detected_language : undefined,
    keyTerms: Array.isArray(row.key_terms) ? row.key_terms : undefined,
  };
}

export function selectDoubtSessionId(
  activeSessionId: string | null,
  sessions: AiSessionSummary[],
): string | null {
  if (activeSessionId && sessions.some((s) => s.id === activeSessionId)) {
    return activeSessionId;
  }
  return sessions.length > 0 ? sessions[0].id : null;
}

export function findLastUserQuestion(turns: DoubtTurn[]): string {
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (turn.role === 'user' && !turn.failed && turn.content.trim()) {
      return turn.content.trim();
    }
  }
  return '';
}

export function buildDoubtSessionTitle(lessonTitle?: string, subject?: string): string {
  const base = lessonTitle?.trim() || (subject?.trim() && subject.trim() !== 'General' ? `${subject.trim()} Doubts` : 'Learning Conversation');
  return base.slice(0, 80);
}
