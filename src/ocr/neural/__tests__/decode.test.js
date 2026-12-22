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

  it('keeps figures with the Latin letters they are written to', () => {
    expect(read('راب 5G')).toBe('5G بار');
    expect(read('رەۋ 1.5GB ۇئ')).toBe('ئۇ 1.5GB ۋەر');
    expect(read('ىس 120km/h ۇئ')).toBe('ئۇ 120km/h سى');
  });

  it('keeps a whole address, and a list of Latin words with Uyghur commas', () => {
    expect(read('اد www.idirak.com/ocr?a=1&b=2')).toBe('www.idirak.com/ocr?a=1&b=2 دا');
    expect(read('ەۋ Apple، Google، Intel')).toBe('Apple، Google، Intel ۋە');
    // Here the comma stands before the number: that part runs from right to left.
    expect(read('ڭىن NASA ،2019')).toBe('2019، NASA نىڭ');
  });

  it('keeps brackets with the Latin words before them, and turns them the right way', () => {
    // The reader names a bracket as in Uyghur text, whatever stands in it.
    expect(read('ڭىن BBC )British Broadcasting(')).toBe('BBC (British Broadcasting) نىڭ');
    expect(read('ىن Windows 11 )64-bit( ۇئ')).toBe('ئۇ Windows 11 (64-bit) نى');
    expect(read('اد )NASA( ۇئ')).toBe('ئۇ (NASA) دا');
    expect(read('ىتىزېگ »Huffington Post«')).toBe('«Huffington Post» گېزىتى');
  });

  it('reads a line without a Uyghur letter from left to right', () => {
    expect(read('A line of English )with an aside(.')).toBe('A line of English (with an aside).');
    // ... but not the end of a Uyghur sentence, with its full stop on the left.
    expect(read('.Minecraft')).toBe('Minecraft.');
  });

  it('reads a range or a percentage at the start of a line from left to right', () => {
    expect(read('ادىللىي 1958-1960')).toBe('1958-1960 يىللىدا');
    expect(read('25%')).toBe('25%');
  });

  it('sees that a range was turned by a letter on the line above', () => {
    expect(read('ڭىن )2003-1935')).toBe('1935-2003) نىڭ');
    expect(read('ۇدىتاۋۇلوب %9-8')).toBe('8-9% بولۇۋاتىدۇ');
    // Not a range, or in rising order already: as it stands.
    expect(read('ىرىمون 5551-123')).toBe('5551-123 نومىرى');
    expect(read('ۇدىتاۋۇلوب 8-9')).toBe('8-9 بولۇۋاتىدۇ');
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
