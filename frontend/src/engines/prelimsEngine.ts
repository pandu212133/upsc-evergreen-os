import type { ConfidenceLevel } from '../db/database';

export type MistakeCategory =
  | 'Overconfidence'
  | 'Elimination Failure'
  | 'Knowledge Gap'
  | 'Lucky Guess';

export interface SimulatorQuestion {
  id: string;
  sourceLabel: string;
  topic: string;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  isCsat?: boolean;
}

export interface SimulatorResponse {
  questionId: string;
  selectedIndex: number | null; // null = skipped
  confidence: ConfidenceLevel;
}

export interface PrelimsScorecard {
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  positiveMarks: number;
  negativeMarks: number;
  netMarks: number;
  accuracyPct: number;
  luckyGuesses: number;
  overconfidenceErrors: number;
}

export interface TrapCard {
  id: string;
  title: string;
  trap: string;
  rule: string;
}

export const BUILTIN_TRAP_CARDS: TrapCard[] = [
  {
    id: 'trap-const-stat',
    title: 'Constitutional vs Statutory Body',
    trap: 'Confusing bodies created by Constitutional Articles (ECI Art 324, FC Art 280, CAG Art 148) with statutory bodies created by Acts of Parliament (NHRC, SEBI, NGT).',
    rule: 'Always check whether the body has a specific Constitutional Article.',
  },
  {
    id: 'trap-money-fin',
    title: 'Money Bill (Art 110) vs Financial Bill (Art 117)',
    trap: 'Assuming Rajya Sabha can amend Money Bills or that Joint Sitting applies to Money Bills.',
    rule: 'No Joint Sitting for Money Bills (Art 110); RS can only recommend within 14 days. Financial Bill I & II allow Joint Sitting.',
  },
  {
    id: 'trap-repo-crr',
    title: 'Repo Rate vs Cash Reserve Ratio (CRR)',
    trap: 'Mixing up policy interest rate (Repo — banks borrow from RBI against G-secs) with reserve requirement (CRR — cash kept with RBI earning 0% interest).',
    rule: 'Repo affects borrowing cost directly; CRR locks lendable liquidity.',
  },
  {
    id: 'trap-ramsar-np',
    title: 'Ramsar Wetland vs National Park',
    trap: 'Assuming all Ramsar sites are National Parks or under Wildlife Protection Act 1972.',
    rule: 'Ramsar is an international treaty designation; legal protection in India comes from Wetlands Rules 2017 or WPA 1972.',
  },
  {
    id: 'trap-art32-226',
    title: 'Article 32 (SC) vs Article 226 (HC)',
    trap: 'Thinking Supreme Court writ jurisdiction is wider than High Court writ jurisdiction.',
    rule: 'Art 226 is WIDER (covers Fundamental Rights + other legal rights); Art 32 covers ONLY Fundamental Rights (but is itself a Fundamental Right).',
  },
];

export const BUILTIN_CSAT_QUESTIONS: SimulatorQuestion[] = [
  {
    id: 'csat-num-1',
    sourceLabel: 'CSAT Numeracy',
    topic: 'Percentage & Ratio',
    question:
      'If the price of an essential commodity increases by 25%, by what percentage must a household reduce its consumption so that its expenditure remains unchanged?',
    options: ['A) 15%', 'B) 20%', 'C) 25%', 'D) 30%'],
    answerIndex: 1,
    explanation: 'Reduction % = (25 / (100 + 25)) × 100 = (25 / 125) × 100 = 20%.',
    isCsat: true,
  },
  {
    id: 'csat-logic-2',
    sourceLabel: 'CSAT Reasoning',
    topic: 'Statement & Inference',
    question:
      'Statement: "Extreme words like ONLY, ALWAYS, and NEVER in UPSC Prelims statements warrant scrutiny, though they do not automatically make a statement false." Which inference is valid?',
    options: [
      'A) Every statement containing "only" is false.',
      'B) Extreme qualifiers should be evaluated against factual exceptions rather than blindly eliminated.',
      'C) Statements without extreme qualifiers are always true.',
      'D) Guessing is better than reading qualifiers.',
    ],
    answerIndex: 1,
    explanation: 'The statement explicitly warns against blind elimination and recommends checking factual exceptions.',
    isCsat: true,
  },
  {
    id: 'csat-num-3',
    sourceLabel: 'CSAT Numeracy',
    topic: 'Time, Speed & Distance',
    question:
      'A candidate walks from home to the library at 4 km/h and reaches 10 minutes late. Walking at 6 km/h, they reach 10 minutes early. What is the distance to the library?',
    options: ['A) 3 km', 'B) 4 km', 'C) 5 km', 'D) 6 km'],
    answerIndex: 1,
    explanation: 'Time diff = 20 min = 1/3 hr. D/4 - D/6 = 1/3 => D(1/12) = 1/3 => D = 4 km.',
    isCsat: true,
  },
];

export function classifyMistake(
  isCorrect: boolean,
  confidence: ConfidenceLevel
): MistakeCategory | null {
  if (isCorrect) {
    return confidence === 'guessed' ? 'Lucky Guess' : null;
  }
  if (confidence === 'certain') return 'Overconfidence';
  if (confidence === 'probable') return 'Elimination Failure';
  return 'Knowledge Gap';
}

export function scorePrelimsSession(
  questions: SimulatorQuestion[],
  responses: Record<string, SimulatorResponse>,
  marksPerCorrect = 2
): PrelimsScorecard {
  const penaltyPerWrong = Number((marksPerCorrect / 3).toFixed(4));
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let luckyGuesses = 0;
  let overconfidenceErrors = 0;

  for (const q of questions) {
    const resp = responses[q.id];
    if (!resp || resp.selectedIndex === null) {
      skipped++;
      continue;
    }
    const isCorrect = resp.selectedIndex === q.answerIndex;
    if (isCorrect) {
      correct++;
      if (resp.confidence === 'guessed') luckyGuesses++;
    } else {
      wrong++;
      if (resp.confidence === 'certain') overconfidenceErrors++;
    }
  }

  const positiveMarks = Number((correct * marksPerCorrect).toFixed(2));
  const negativeMarks = Number((wrong * penaltyPerWrong).toFixed(2));
  const netMarks = Number((positiveMarks - negativeMarks).toFixed(2));
  const attempted = correct + wrong;
  const accuracyPct = attempted > 0 ? Math.round((correct / attempted) * 1000) / 10 : 0;

  return {
    total: questions.length,
    correct,
    wrong,
    skipped,
    positiveMarks,
    negativeMarks,
    netMarks,
    accuracyPct,
    luckyGuesses,
    overconfidenceErrors,
  };
}
