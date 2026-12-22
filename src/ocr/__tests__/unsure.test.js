import { describe, expect, it } from 'vitest';
import { doubtfulWords, unsureBelow, unsureSpans } from '../unsure';

const result = (words) => ({ lines: [{ words: words.map(([text, confidence]) => ({ text, confidence })) }] });

describe('unsureSpans', () => {
  it('marks the low-confidence words at their place in the text', () => {
    const text = 'ئۇيغۇر تىلى گۈزەل';
    const spans = unsureSpans(text, result([['ئۇيغۇر', 95], ['تىلى', 40], ['گۈزەل', 91]]));
    expect(spans).toHaveLength(1);
    expect(text.slice(spans[0].start, spans[0].end)).toBe('تىلى');
    expect(spans[0].confidence).toBe(40);
  });

  it('finds the right occurrence of a repeated word', () => {
    const text = 'بىر ئىككى بىر';
    const spans = unsureSpans(text, result([['بىر', 90], ['ئىككى', 92], ['بىر', 30]]));
    expect(spans).toEqual([{ start: 10, end: 13, word: 'بىر', confidence: 30 }]);
  });

  it('stops marking a word once it is edited', () => {
    const spans = unsureSpans('ئۇيغۇر تىل گۈزەل', result([['ئۇيغۇر', 95], ['تىلى', 40], ['گۈزەل', 30]]));
    expect(spans.map((s) => s.word)).toEqual(['گۈزەل']);
  });

  it('leaves out single letters, digits and marks', () => {
    const spans = unsureSpans('ۋە 7 ، ب', result([['ۋە', 20], ['7', 10], ['،', 10], ['ب', 10]]));
    expect(spans.map((s) => s.word)).toEqual(['ۋە']);
  });

  it('handles results without word boxes', () => {
    expect(unsureSpans('text', { text: 'text' })).toEqual([]);
    expect(unsureSpans('', result([['a', 1]]))).toEqual([]);
  });

  it('has a limit of its own for each reader', () => {
    const words = [['ئۇيغۇر', 63]];
    expect(unsureSpans('ئۇيغۇر', result(words))).toHaveLength(1);
    expect(unsureSpans('ئۇيغۇر', { ...result(words), source: 'line-reader' })).toHaveLength(0);
    expect(unsureBelow({ source: 'line-reader' })).toBeLessThan(unsureBelow({ source: 'tesseract' }));
  });
});

describe('doubtfulWords', () => {
  it('lists the words the line reader was not sure of', () => {
    const read = result([['ئۇيغۇر', 99], ['تىلى', 71], ['گۈزەل.', 40]]);
    expect(doubtfulWords({ ...read, source: 'line-reader' })).toEqual(['تىلى', 'گۈزەل.']);
    expect(doubtfulWords({ source: 'line-reader' })).toEqual([]);
  });

  it('leaves it open for Tesseract', () => {
    expect(doubtfulWords(result([['ئۇيغۇر', 40]]))).toBeNull();
  });
});
