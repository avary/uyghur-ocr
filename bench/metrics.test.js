import { describe, expect, it } from 'vitest';
import { alignWords, canonical, cer, comparedWords, levenshtein, scoreSuggestions, sumStats, wer } from './metrics';

describe('levenshtein', () => {
  it('counts unit edits on strings and arrays', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein(['a', 'b'], ['a', 'b'])).toBe(0);
  });
});

describe('comparedWords', () => {
  it('leaves out what differs between tools without being wrong', () => {
    expect(comparedWords('«ئۇيغۇر» تىلى، ك-ى!')).toEqual(['ئۇيغۇر', 'تىلى', 'ك', 'ى']);
    expect(comparedWords('کىـــتاب\u200c ھەمىشە')).toEqual(comparedWords('كىتاب ہەمىشە'));
    expect(comparedWords(' \n ')).toEqual([]);
  });

  it('keeps what makes a word another word', () => {
    expect(comparedWords('ئۇ')).not.toEqual(comparedWords('ئۈ'));
    expect(comparedWords('ياخشى كۈن')).not.toEqual(comparedWords('ياخشىكۈن'));
    expect(comparedWords('12')).not.toEqual(comparedWords('21'));
  });
});

describe('cer / wer', () => {
  it('is zero for identical text regardless of line wrapping', () => {
    expect(cer('ئۇيغۇر تىلى\nبۇ', 'ئۇيغۇر  تىلى بۇ')).toBe(0);
    expect(wer('ئۇيغۇر تىلى\nبۇ', 'ئۇيغۇر تىلى بۇ')).toBe(0);
  });

  it('ignores encoding variants that normalise to the same letter', () => {
    // U+06A9 and U+0643 are the same letter.
    expect(cer('كىتاب', 'کىتاب')).toBe(0);
    expect(canonical('ک')).toBe('ك');
  });

  it('measures one substituted letter and one wrong word', () => {
    expect(cer('كىتاب', 'كىتاپ')).toBeCloseTo(1 / 5);
    expect(wer('بۇ كىتاب ياخشى', 'بۇ كىتاپ ياخشى')).toBeCloseTo(1 / 3);
  });

  it('handles empty reference', () => {
    expect(cer('', '')).toBe(0);
    expect(cer('', 'x')).toBe(1);
  });
});

describe('alignWords', () => {
  it('labels matches, substitutions and indels', () => {
    const ops = alignWords(['a', 'b', 'c'], ['a', 'x', 'c', 'd']).map((o) => o.op);
    expect(ops).toEqual(['match', 'sub', 'match', 'ins']);
    expect(alignWords(['a', 'b'], ['a']).map((o) => o.op)).toEqual(['match', 'del']);
  });
});

describe('scoreSuggestions', () => {
  it('scores caught errors, top-k hits and false alarms', () => {
    const ref = 'بۇ كىتاب ناھايىتى ياخشى';
    const hyp = 'بۇ كىتاپ ناھايىتى ياخشى';
    const issues = [
      { original: 'كىتاپ', suggestions: [{ text: 'كىتاب' }] },
      { original: 'ياخشى', suggestions: [{ text: 'ياخشىلىق' }] },
    ];
    expect(scoreSuggestions(ref, hyp, issues)).toEqual({
      words: 4, errors: 1, splitsOrMerges: 0, flagged: 2, falseAlarms: 1, caught: 1, top1: 1, top5: 1,
    });
  });

  it('counts an uncaught error and a top-5 but not top-1 hit', () => {
    const s = scoreSuggestions('a b c', 'x y c', [
      { original: 'y', suggestions: [{ text: 'q' }, { text: 'b' }] },
    ]);
    expect(s).toMatchObject({ errors: 2, caught: 1, top1: 0, top5: 1, falseAlarms: 0 });
  });

  it('sums stats', () => {
    expect(sumStats([{ a: 1, b: 2 }, { a: 3 }])).toEqual({ a: 4, b: 2 });
  });
});
