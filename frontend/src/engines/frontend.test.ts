import { describe, expect, it } from 'vitest';
import { validateBackupPayload } from '../db/database';
import { normalizeSynthesizedPayload } from './aiEngine';
import { deduplicateConsecutiveLines, sanitizePdfText } from './exportEngine';
import { filterStructuralChrome, reconstructReadingOrder } from './extractor';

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
  });

  it('rejects corrupted backup payloads during schema validation', () => {
    expect(() => validateBackupPayload('{"notes":[{"id":"1"}]}')).toThrow();
    expect(() => validateBackupPayload('{"invalid":true}')).toThrow();
  });
});
