import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GUEST_QUIZ_XP_BASE,
  GUEST_QUIZ_XP_PER_CORRECT,
  applyAssessmentRecorded,
  calculateGuestQuizXp,
  getInitialState,
} from './storage.ts';
import {
  buildDoubtSessionTitle,
  createDoubtClientRequestId,
  findLastUserQuestion,
  mapDbMessageToDoubtTurn,
  selectDoubtSessionId,
} from './doubtSession.ts';
import { SERVER_XP } from '../../server/progress.ts';
import { ACHIEVEMENTS } from '../data/curriculum.ts';
import type { AssessmentRecord } from '../types.ts';
import type { AiMessageRecord, AiSessionSummary } from './api.ts';

function makeAssessmentRecord(correctAnswers: number, totalQuestions = 4): AssessmentRecord {
  return {
    id: `as_test_${correctAnswers}`,
    subjectId: 'science',
    topicId: 'sci_photosynthesis',
    topicTitle: 'Photosynthesis',
    languageCode: 'en',
    totalQuestions,
    correctAnswers,
    scorePercent: (correctAnswers / totalQuestions) * 100,
    completedAt: '2026-12-23T12:00:00.000Z',
    blindSpots: [],
    demonstratedStrengths: [],
    prerequisiteSuggestions: [],
    understandingSummary: 'Good work',
    nextSteps: 'Keep learning',
  };
}

test('guest quiz XP formula matches SERVER_XP and applyAssessmentRecorded delta', () => {
  assert.equal(GUEST_QUIZ_XP_BASE, SERVER_XP.assessmentBase);
  assert.equal(GUEST_QUIZ_XP_PER_CORRECT, SERVER_XP.assessmentPerCorrect);

  for (const correct of [0, 1, 2, 3, 4]) {
    const expectedQuizXp = 60 + correct * 15;
    assert.equal(calculateGuestQuizXp(correct), expectedQuizXp);

    const before = getInitialState();
    const record = makeAssessmentRecord(correct);
    const after = applyAssessmentRecorded(before, record);

    const newlyUnlockedBonus = after.unlockedAchievementIds
      .filter((id) => !before.unlockedAchievementIds.includes(id))
      .reduce((sum, id) => sum + (ACHIEVEMENTS.find((a) => a.id === id)?.xpBonus ?? 0), 0);

    assert.equal(after.activity[0]?.xpEarned, expectedQuizXp);
    assert.equal(after.xp - before.xp, expectedQuizXp + newlyUnlockedBonus);
  }
});

test('calculateGuestQuizXp clamps negative, non-finite, and fractional inputs safely', () => {
  assert.equal(calculateGuestQuizXp(-3), 60);
  assert.equal(calculateGuestQuizXp(Number.NaN), 60);
  assert.equal(calculateGuestQuizXp(2.9), 90);
});

test('selectDoubtSessionId reuses active or latest session and avoids premature creation', () => {
  const sessions: AiSessionSummary[] = [
    {
      id: 'sess-latest',
      subject_id: null,
      topic_id: null,
      title: 'Science Doubts',
      language_code: 'ur',
      created_at: '2026-12-23T11:00:00.000Z',
      updated_at: '2026-12-23T12:00:00.000Z',
    },
    {
      id: 'sess-older',
      subject_id: null,
      topic_id: null,
      title: 'Math Doubts',
      language_code: 'en',
      created_at: '2026-12-22T11:00:00.000Z',
      updated_at: '2026-12-22T12:00:00.000Z',
    },
  ];

  assert.equal(selectDoubtSessionId('sess-older', sessions), 'sess-older');
  assert.equal(selectDoubtSessionId('sess-deleted', sessions), 'sess-latest');
  assert.equal(selectDoubtSessionId(null, sessions), 'sess-latest');
  assert.equal(selectDoubtSessionId(null, []), null);
});

test('mapDbMessageToDoubtTurn and findLastUserQuestion restore cloud history faithfully', () => {
  const rows: AiMessageRecord[] = [
    {
      id: 'u1',
      session_id: 'sess-1',
      role: 'user',
      content: 'قوت کیا ہے؟',
      detected_language: 'ur',
      mascot_state: null,
      key_terms: [],
      created_at: '2026-12-23T12:00:00.000Z',
    },
    {
      id: 'a1',
      session_id: 'sess-1',
      role: 'assistant',
      content: 'قوت کسی چیز کو دھکیلنے یا کھینچنے کا نام ہے۔',
      detected_language: 'ur',
      mascot_state: 'speaking',
      key_terms: [{ term: 'Force', meaning: 'Push or pull' }],
      created_at: '2026-12-23T12:00:05.000Z',
    },
  ];

  const turns = rows.map(mapDbMessageToDoubtTurn);
  assert.equal(turns[0]?.responseLanguageCode, undefined);
  assert.equal(turns[1]?.responseLanguageCode, 'ur');
  assert.deepEqual(turns[1]?.keyTerms, [{ term: 'Force', meaning: 'Push or pull' }]);

  const withFailed = [
    ...turns,
    { id: 'u2', role: 'user' as const, content: 'Unsent retry', failed: true },
  ];
  assert.equal(findLastUserQuestion(withFailed), 'قوت کیا ہے؟');
});

test('createDoubtClientRequestId and buildDoubtSessionTitle produce valid values', () => {
  const id1 = createDoubtClientRequestId();
  const id2 = createDoubtClientRequestId();
  assert.match(id1, /^doubt_\d+_[a-z0-9]+$/);
  assert.notEqual(id1, id2);

  assert.equal(buildDoubtSessionTitle('Ohm’s Law', 'Science'), 'Ohm’s Law');
  assert.equal(buildDoubtSessionTitle(undefined, 'Mathematics'), 'Mathematics Doubts');
  assert.equal(buildDoubtSessionTitle('', 'General'), 'Learning Conversation');
  assert.equal(buildDoubtSessionTitle('A'.repeat(120), 'Science').length, 80);
});
