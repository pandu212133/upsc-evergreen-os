import { describe, expect, it } from 'vitest';
import {
  classifySourceAuthority,
  computeSubjectMastery,
  validateBackupPayload,
  type EvergreenNote,
  type McqAttempt,
} from '../db/database';
import { computeDailyAllocation, matchGeoLocations } from '../db/geoAtlas';
import { findRelatedPyqs, VERIFIED_PYQ_SEEDS } from '../db/pyqs';
import { matchSyllabusNodes } from '../db/syllabus';
import { normalizeSynthesizedPayload } from './aiEngine';
import { deduplicateConsecutiveLines, sanitizePdfText } from './exportEngine';
import {
  buildCoverageReport,
  chunkDocumentPages,
  filterStructuralChrome,
  reconstructReadingOrder,
  type PageExtractionResult,
} from './extractor';
import {
  BUILTIN_CSAT_QUESTIONS,
  classifyMistake,
  scorePrelimsSession,
} from './prelimsEngine';
import { countWords, normalizeMainsEvaluation } from './mainsEngine';
import { createInitialFlashcard, scheduleFsrsReview } from './fsrsEngine';

describe('PDF & Text Sanitization', () => {
  it('sanitizes rupee symbol and smart punctuation for crisp vector PDFs', () => {
    const out = sanitizePdfText('India\u2019s budget is ₹100 crore \u2014 \u201CAatmanirbhar\u201D\u2026');
    expect(out).toBe('India\'s budget is Rs. 100 crore - "Aatmanirbhar"...');
  });

  it('deduplicates consecutive identical lines', () => {
    const out = deduplicateConsecutiveLines(['Line A', 'Line A', 'Line B', 'Line A']);
    expect(out).toEqual(['Line A', 'Line B', 'Line A']);
  });

  it('filters structural PDF chrome, page numbers, and bare URLs', () => {
    const out = filterStructuralChrome([
      'Page 1 of 12',
      '42',
      'https://pib.gov.in/index.aspx',
      'Copyright 2026 Press Information Bureau',
      'Supreme Court upholds Article 21 privacy safeguards.',
    ]);
    expect(out).toEqual(['Supreme Court upholds Article 21 privacy safeguards.']);
  });

  it('reconstructs two-column PDF reading order cleanly', () => {
    const items = [
      { str: 'Right-1', transform: [1, 0, 0, 1, 350, 700] },
      { str: 'Left-1', transform: [1, 0, 0, 1, 40, 700] },
      { str: 'Right-2', transform: [1, 0, 0, 1, 350, 680] },
      { str: 'Right-3', transform: [1, 0, 0, 1, 350, 660] },
      { str: 'Right-4', transform: [1, 0, 0, 1, 350, 640] },
      { str: 'Right-5', transform: [1, 0, 0, 1, 350, 620] },
      { str: 'Left-2', transform: [1, 0, 0, 1, 40, 680] },
    ];
    const text = reconstructReadingOrder(items, 600);
    expect(text.indexOf('Left-1')).toBeLessThan(text.indexOf('Right-1'));
  });

  it('normalizes partial AI payloads, rejects invalid MCQs, and rejects empty notes', () => {
    const normalized = normalizeSynthesizedPayload(
      {
        prelimsFacts: ['Fact 1', undefined as unknown as string],
        mcqs: [
          { question: 'Only 1 opt', options: ['A'], answerIndex: 0, explanation: 'Valid exp' },
          { question: 'Bad index', options: ['A', 'B'], answerIndex: 99, explanation: 'Valid exp' },
          { question: 'Empty exp', options: ['A', 'B'], answerIndex: 0, explanation: '' },
          { question: 'Valid Q', options: ['A) Yes', 'B) No'], answerIndex: 0, explanation: 'Because Art 280.' },
        ],
      },
      'Fallback Topic Title'
    );
    expect(normalized.title).toBe('Fallback Topic Title');
    expect(normalized.gsPaper).toBe('Prelims');
    expect(normalized.prelimsFacts).toEqual(['Fact 1']);
    expect(normalized.mcqs).toHaveLength(1);
    expect(normalized.mcqs[0].question).toBe('Valid Q');

    expect(() => normalizeSynthesizedPayload({}, 'Empty')).toThrow();

    const snakeWrapped = normalizeSynthesizedPayload(
      {
        note: {
          title: 'Monetary Policy Committee',
          gs_paper: 'GS-III',
          prelims_facts: ['Statutory body under RBI Act 1934'],
          mains_framework: {
            core_arguments: ['Balances inflation targeting with growth'],
          },
        },
      },
      'Fallback'
    );
    expect(snakeWrapped.gsPaper).toBe('GS-III');
    expect(snakeWrapped.prelimsFacts).toEqual(['Statutory body under RBI Act 1934']);
    expect(snakeWrapped.mainsFramework.coreArguments).toEqual(['Balances inflation targeting with growth']);
  });

  it('rejects corrupted backup payloads during schema validation', () => {
    expect(() => validateBackupPayload('{"notes":[{"id":"1"}]}')).toThrow();
    expect(() => validateBackupPayload('{"invalid":true}')).toThrow();
  });

  it('maps notes to hierarchical UPSC + APPSC syllabus nodes and computes real mastery', () => {
    const matched = matchSyllabusNodes('16th Finance Commission under Article 280 and federalism');
    expect(matched.some((n) => n.id === 'gs2-polity-federalism')).toBe(true);
    expect(matched[0].appscExtension).toContain('16th Finance Commission');

    const sampleNotes: EvergreenNote[] = [
      {
        id: 'n1',
        title: 'Finance Commission',
        gsPaper: 'GS-II',
        syllabusTopic: 'Polity',
        seedKeywords: ['article 280', 'federalism'],
        prelimsFacts: ['Art 280'],
        mcqs: [],
        mainsFramework: {
          introHook: 'Art 280',
          coreArguments: ['Vertical devolution'],
          dataAndCases: [],
          challenges: [],
          wayForward: [],
          modelAnswer150: '',
        },
        valueAdd: [],
        sources: [],
        interlinks: [],
        syllabusNodeIds: ['gs2-polity-federalism'],
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
        nextReviewAt: '2026-12-02',
        reviewIntervalDays: 1,
        revisionCount: 2,
      },
    ];

    const attempts: McqAttempt[] = [
      {
        id: 'a1',
        noteId: 'n1',
        question: 'Q1',
        selectedIndex: 0,
        correctIndex: 0,
        isCorrect: true,
        confidence: 'certain',
        timestamp: '2026-12-01',
      },
    ];

    const mastery = computeSubjectMastery(sampleNotes, attempts, 'BOTH');
    const polity = mastery.find((m) => m.subject === 'Indian Polity');
    expect(polity).toBeDefined();
    expect(polity!.accuracyPct).toBe(100);
    expect(polity!.coveredNodes).toBe(1);
    expect(polity!.masteryPct).toBeGreaterThan(50);
  });

  it('reverse-maps news/notes to verified official PYQs without fabricating questions', () => {
    expect(VERIFIED_PYQ_SEEDS.every((p) => p.isOfficial === true)).toBe(true);
    const related = findRelatedPyqs(
      'Supreme Court observations on Governor assent to Bills under Article 200 and federalism',
      ['gs2-polity-federalism']
    );
    expect(related.length).toBeGreaterThanOrEqual(1);
    expect(related[0].id).toBe('pyq-mains-2023-governor');
  });

  it('chunks 100-page mixed text+OCR PDFs with explicit coverage reporting', () => {
    const pages: PageExtractionResult[] = Array.from({ length: 100 }, (_, idx) => ({
      pageNumber: idx + 1,
      text: idx === 99 ? '' : `Page ${idx + 1} content about Indian Polity and Economy. `.repeat(10),
      method: idx === 99 ? 'failed' : idx % 5 === 0 ? 'ocr' : 'text',
    }));
    const coverage = buildCoverageReport(pages);
    expect(coverage.totalPages).toBe(100);
    expect(coverage.failedPages).toEqual([100]);
    expect(coverage.ocrPages).toBe(20);
    expect(coverage.textPages).toBe(79);
    expect(coverage.coveragePct).toBe(99);

    const chunks = chunkDocumentPages(pages, 10_000);
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks[0].startPage).toBe(1);
    expect(chunks[chunks.length - 1].endPage).toBe(99);
  });

  it('classifies claim-level source authority accurately', () => {
    expect(classifySourceAuthority('https://pib.gov.in/PressRelease.aspx', true)).toBe('verified-primary');
    expect(classifySourceAuthority('https://prsindia.org/billtrack/123', true)).toBe('verified-primary');
    expect(classifySourceAuthority('https://en.wikipedia.org/wiki/India', true)).toBe('verified-secondary');
    expect(classifySourceAuthority('https://pib.gov.in/PressRelease.aspx', false)).toBe('snippet-only');
  });

  it('scores Prelims/CSAT mocks with UPSC negative marking and diagnoses mistakes', () => {
    const scorecard = scorePrelimsSession(
      BUILTIN_CSAT_QUESTIONS,
      {
        [BUILTIN_CSAT_QUESTIONS[0].id]: {
          questionId: BUILTIN_CSAT_QUESTIONS[0].id,
          selectedIndex: 1,
          confidence: 'guessed',
        },
        [BUILTIN_CSAT_QUESTIONS[1].id]: {
          questionId: BUILTIN_CSAT_QUESTIONS[1].id,
          selectedIndex: 0,
          confidence: 'certain',
        },
      },
      2
    );
    expect(scorecard.correct).toBe(1);
    expect(scorecard.wrong).toBe(1);
    expect(scorecard.skipped).toBe(1);
    expect(scorecard.netMarks).toBe(1.33);
    expect(scorecard.luckyGuesses).toBe(1);
    expect(scorecard.overconfidenceErrors).toBe(1);

    expect(classifyMistake(false, 'certain')).toBe('Overconfidence');
    expect(classifyMistake(false, 'probable')).toBe('Elimination Failure');
    expect(classifyMistake(false, 'guessed')).toBe('Knowledge Gap');
    expect(classifyMistake(true, 'guessed')).toBe('Lucky Guess');
    expect(classifyMistake(true, 'certain')).toBeNull();
  });

  it('clamps Mains 15-mark rubric breakdown and counts words accurately', () => {
    expect(countWords('Cooperative federalism strengthens fiscal devolution.')).toBe(5);
    const evalRes = normalizeMainsEvaluation({
      breakdown: {
        questionDemand: 5, // over max 2
        introContext: 1,
        coreArguments: 3,
        multidimensional: 1.5,
        factsEvidence: 1,
        criticalBalance: 0.5,
        structurePresentation: 1,
        wayForwardConclusion: 1.5,
      },
      missingDimensions: ['Sarkaria Commission'],
    });
    expect(evalRes.breakdown.questionDemand).toBe(2);
    expect(evalRes.totalScore).toBe(11.5);
    expect(evalRes.missingDimensions).toEqual(['Sarkaria Commission']);
  });

  it('schedules atomic flashcards with FSRS-style stability and difficulty updates', () => {
    const now = Date.parse('2026-12-01T00:00:00Z');
    const card = createInitialFlashcard({
      id: 'fc-1',
      noteId: 'n1',
      subject: 'GS-II',
      front: 'Which Article provides for the Finance Commission?',
      back: 'Article 280',
      nowMs: now,
    });
    const good = scheduleFsrsReview(card, 3, now);
    expect(good.reps).toBe(1);
    expect(good.stability).toBeGreaterThan(1);
    expect(good.difficulty).toBeLessThan(5);

    const again = scheduleFsrsReview(good, 1, now);
    expect(again.lapses).toBe(1);
    expect(again.stability).toBeLessThan(good.stability);
    expect(again.difficulty).toBeGreaterThan(good.difficulty);
  });

  it('matches strategic geography locations and computes AIR-1 daily time allocation', () => {
    const geos = matchGeoLocations('Shipping disruption near Bab-el-Mandeb and Red Sea; Polavaram update');
    expect(geos.some((g) => g.id === 'geo-babelmandeb')).toBe(true);
    expect(geos.some((g) => g.id === 'geo-godavari-polavaram')).toBe(true);

    const alloc = computeDailyAllocation(6);
    expect(
      alloc.staticMinutes +
        alloc.pyqMcqMinutes +
        alloc.activeRecallMinutes +
        alloc.mainsWritingMinutes +
        alloc.currentAffairsMinutes
    ).toBe(360);
  });
});
