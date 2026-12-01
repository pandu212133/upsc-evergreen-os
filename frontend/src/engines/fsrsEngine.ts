/**
 * FSRS-style Adaptive Memory Scheduler for atomic UPSC concepts/flashcards.
 * Tracks per-concept stability (days), difficulty (1-10), reps, and lapses.
 */

export type FsrsRating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy

export interface FlashcardRecord {
  id: string;
  noteId: string;
  subject: string;
  front: string;
  back: string;
  stability: number; // in days
  difficulty: number; // 1.0 to 10.0
  reps: number;
  lapses: number;
  dueAt: string;
  lastReviewedAt?: string;
}

export function createInitialFlashcard(params: {
  id: string;
  noteId: string;
  subject: string;
  front: string;
  back: string;
  nowMs?: number;
}): FlashcardRecord {
  const now = params.nowMs ?? Date.now();
  return {
    id: params.id,
    noteId: params.noteId,
    subject: params.subject,
    front: params.front,
    back: params.back,
    stability: 1,
    difficulty: 5,
    reps: 0,
    lapses: 0,
    dueAt: new Date(now).toISOString(),
  };
}

export function scheduleFsrsReview(
  card: FlashcardRecord,
  rating: FsrsRating,
  nowMs = Date.now()
): FlashcardRecord {
  let { stability, difficulty, reps, lapses } = card;

  // Adjust difficulty based on rating (1=Again increases difficulty, 4=Easy decreases)
  const deltaDiff = rating === 1 ? 1.2 : rating === 2 ? 0.5 : rating === 3 ? -0.15 : -0.7;
  difficulty = Math.max(1, Math.min(10, Number((difficulty + deltaDiff).toFixed(2))));

  let nextIntervalDays: number;
  if (rating === 1) {
    // Lapse: reset stability, increment lapses
    lapses += 1;
    stability = Math.max(0.5, Number((stability * 0.35).toFixed(2)));
    nextIntervalDays = 0.25; // 6 hours
  } else {
    reps += 1;
    const easeFactor = (11 - difficulty) / 5; // ~0.2 to 2.0
    const ratingMult = rating === 2 ? 1.2 : rating === 3 ? 1.8 : 2.5;
    stability = Math.min(180, Math.max(1, Number((stability * ratingMult * Math.max(0.7, easeFactor)).toFixed(2))));
    nextIntervalDays = Math.round(stability);
  }

  const dueAt = new Date(nowMs + nextIntervalDays * 24 * 60 * 60 * 1000).toISOString();
  return {
    ...card,
    stability,
    difficulty,
    reps,
    lapses,
    dueAt,
    lastReviewedAt: new Date(nowMs).toISOString(),
  };
}
