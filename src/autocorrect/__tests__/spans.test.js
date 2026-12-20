import { describe, expect, it } from 'vitest';
import { autocorrectSpans, unchangedRuns } from '../spans';

const corrected = 'ئۇيغۇر تىلى ناھايىتى گۈزەل';
const autocorrect = {
  text: corrected,
  changes: [
    { start: 0, end: 6, original: 'ئۇيغۇز', correction: 'ئۇيغۇر', suggestions: [], kind: 'corrected' },
    { start: 12, end: 20, original: 'ناھايىتى', correction: null, suggestions: ['ناھايەت'], kind: 'uncertain' },
  ],
};
const shown = (text, ac) => autocorrectSpans(text, ac).map((s) => `${text.slice(s.start, s.end)}@${s.start}`);

describe('autocorrectSpans', () => {
  it('finds each change at its place in the untouched text', () => {
    expect(shown(corrected, autocorrect)).toEqual(['ئۇيغۇر@0', 'ناھايىتى@12']);
  });

  it('follows a word that an edit before it moved', () => {
    expect(shown(`بۇ ${corrected}`, autocorrect)).toEqual(['ئۇيغۇر@3', 'ناھايىتى@15']);
  });

  it('follows words through several edits, before and after them', () => {
    const edited = `بۇ ${corrected.replace('تىلى', 'تىلىنىڭ')} ئىكەن`;
    expect(shown(edited, autocorrect)).toEqual(['ئۇيغۇر@3', 'ناھايىتى@18']);
  });

  it('keeps a mark when new text before it starts with the same letters', () => {
    // Letter by letter, ئۇنىڭ shares ئۇ with ئۇيغۇر and splits it; word by word it does not.
    expect(shown(`ئۇنىڭ ${corrected}`, autocorrect)).toEqual(['ئۇيغۇر@6', 'ناھايىتى@18']);
    expect(shown(corrected.replace('ئۇيغۇر', 'ئۇ ئۇيغۇر'), autocorrect)).toEqual(['ئۇيغۇر@3', 'ناھايىتى@15']);
  });

  it('never gives the mark of a deleted word to the same word next to it', () => {
    // The corrected ئۇيغۇر is deleted and punctuation changes around it; the
    // second ئۇيغۇر was never corrected (Undo there would write ئۇيغۇز).
    const ac = {
      text: 'تىلى ئۇيغۇر، ئۇيغۇر گۈزەل',
      changes: [{ start: 5, end: 11, original: 'ئۇيغۇز', correction: 'ئۇيغۇر', suggestions: [], kind: 'corrected' }],
    };
    expect(autocorrectSpans('تىلى ، ئۇيغۇر گۈزەل!', ac)).toEqual([]);
  });

  it('drops a change whose word was edited', () => {
    const edited = corrected.replace('ئۇيغۇر', 'ئۇيغۇرچە');
    expect(autocorrectSpans(edited, autocorrect).map((s) => s.original)).toEqual(['ناھايىتى']);
  });

  it('never moves a change to another place where the same word stands', () => {
    // ئۇيغۇز ئۇيغۇر, corrected; then the first word is edited away. The second,
    // correct ئۇيغۇر must not take its mark (Undo there would write ئۇيغۇز).
    const ac = {
      text: 'ئۇيغۇر ئۇيغۇر',
      changes: [{ start: 0, end: 6, original: 'ئۇيغۇز', correction: 'ئۇيغۇر', suggestions: [], kind: 'corrected' }],
    };
    expect(autocorrectSpans('ئۇيغۇرچە ئۇيغۇر', ac)).toEqual([]);
    expect(autocorrectSpans('خەلق ئۇيغۇر', ac)).toEqual([]);
  });

  it('keeps a mark on a word right before the Arabic full stop ۔', () => {
    const ac = { text: 'ئۇيغۇر۔', changes: [{ start: 0, end: 6, original: 'ئۇيغۇز', correction: 'ئۇيغۇر', suggestions: [], kind: 'corrected' }] };
    expect(shown('ئۇيغۇر۔', ac)).toEqual(['ئۇيغۇر@0']);
  });

  it('drops a change marked as reverted', () => {
    const reverted = { ...autocorrect, changes: [{ ...autocorrect.changes[0], reverted: true }, autocorrect.changes[1]] };
    expect(autocorrectSpans(corrected, reverted).map((s) => s.original)).toEqual(['ناھايىتى']);
  });

  it('gives nothing for a page with no corrections', () => {
    expect(autocorrectSpans(corrected, null)).toEqual([]);
  });
});

describe('unchangedRuns', () => {
  it('lists the untouched runs of two texts', () => {
    expect(unchangedRuns('abcdef', 'abXdef')).toEqual([
      { from: 0, to: 0, length: 2 },
      { from: 3, to: 3, length: 3 },
    ]);
    expect(unchangedRuns('abc def ghi', 'abc ZZ def ghi YY')).toEqual([
      { from: 0, to: 0, length: 4 },
      { from: 4, to: 7, length: 7 },
    ]);
  });
});
