import { describe, expect, it } from 'vitest';
import { lettersSeen, toReadingOrder, toWords } from '../decode';

const classes = ['', 'ا', 'ب', ' ', 'ت'];

/** Scores in which the given class wins each step. */
function scores(best, sure = 0.9) {
  const out = new Float32Array(best.length * classes.length).fill((1 - sure) / (classes.length - 1));
  best.forEach((c, step) => { out[step * classes.length + c] = sure; });
  return out;
}

/** What stands on the page, left to right → what is read. */
const read = (page) => toReadingOrder([...page].map((text) => ({ text }))).map((l) => l.text).join('');

describe('lettersSeen', () => {
  it('joins repeats and drops the empty class', () => {
    const letters = lettersSeen(scores([0, 1, 1, 0, 2, 3, 3, 4]), 8, classes);
    expect(letters.map((l) => l.text).join('')).toBe('اب ت');
    expect(letters[0]).toMatchObject({ from: 1, to: 2 });
    expect(letters[0].confidence).toBeCloseTo(0.9);
  });

  it('keeps a doubled letter when something stands between', () => {
    expect(lettersSeen(scores([1, 0, 1]), 3, classes)).toHaveLength(2);
    expect(lettersSeen(scores([1, 1]), 2, classes)).toHaveLength(1);
  });

  it('returns nothing for an empty line', () => {
    expect(lettersSeen(scores([0, 0, 0]), 3, classes)).toEqual([]);
  });
});

describe('toReadingOrder', () => {
  it('turns Uyghur round', () => {
    expect(read('مالاس')).toBe('سالام');
  });

  it('keeps numbers and Latin words as they stand', () => {
    expect(read('ىلىي-1958')).toBe('1958-يىلى');
    expect(read('رىب Windows 11 ىن')).toBe('نى Windows 11 بىر');
    expect(read('ەت 3:45')).toBe('3:45 تە');
    expect(read('نەۈي 1,250.50 ۇب')).toBe('بۇ 1,250.50 يۈەن');
  });

  it('reads a range or a percentage at the start of a line from left to right', () => {
    expect(read('ادىللىي 1958-1960')).toBe('1958-1960 يىللىدا');
    expect(read('25%')).toBe('25%');
  });

  it('puts a percent sign inside the text after its number', () => {
    // Between Uyghur words the sign stands to the left of the number.
    expect(read('ەۋ %25 مالاس')).toBe('سالام 25% ۋە');
  });

  it('copes with nothing and with numbers alone', () => {
    expect(read('')).toBe('');
    expect(read('2026')).toBe('2026');
  });
});

describe('toWords', () => {
  const letter = (text, from, confidence = 1) => ({ text, from, to: from, confidence });

  it('splits at spaces and keeps where each word stands', () => {
    const words = toWords([letter('ئ', 9), letter('ا', 8), letter(' ', 7), letter('ب', 5), letter('ا', 4)]);
    expect(words.map((w) => w.text)).toEqual(['ئا', 'با']);
    expect(words[0]).toMatchObject({ from: 8, to: 9 });
    expect(words[1]).toMatchObject({ from: 4, to: 5 });
  });

  it('lets one unsure letter lower the confidence of the word', () => {
    const [word] = toWords([letter('ا', 3, 1), letter('ب', 2, 0.4), letter('ا', 1, 1)]);
    expect(word.confidence).toBeCloseTo((0.8 + 0.4) / 2);
  });

  it('ignores spaces at the ends and doubled spaces', () => {
    expect(toWords([letter(' ', 5), letter('ا', 4), letter(' ', 3), letter(' ', 2), letter('ب', 1), letter(' ', 0)])).toHaveLength(2);
  });
});
