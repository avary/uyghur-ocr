import { describe, expect, it } from 'vitest';
import { Corrector, skeleton } from '../corrector';

const list = new Map([
  ['ئۇيغۇر', 900], ['تىلى', 800], ['ناھايىتى', 500], ['گۈزەل', 400], ['كىتاب', 600],
  ['كىتابلار', 300], ['مەكتەپ', 250], ['بالىلار', 200], ['ئوقۇيدۇ', 150], ['تارىخى', 120],
  ['بىلەن', 700], ['يىلى', 650], ['بىر', 2000], ['بەر', 40], ['بار', 900], ['تىل', 300],
  ['ئاتا', 90], ['ئانا', 95], ['قازان', 5], ['سۆز', 220], ['شەھەر', 180], ['زامان', 4],
]);
const make = (extra = {}) => new Corrector({ words: [...list.keys()], frequencies: list, ...extra });

describe('skeleton', () => {
  it('gives look-alike letters one class', () => {
    expect(skeleton('بىر')).toBe(skeleton('يىر'));
    expect(skeleton('تىل')).toBe(skeleton('نىل'));
    expect(skeleton('سۆز')).toBe(skeleton('شۆز'));
    expect(skeleton('سۆز')).not.toBe(skeleton('ماز'));
  });
});

describe('Corrector.decide', () => {
  const c = make();

  it('leaves known words alone', () => {
    expect(c.decide('كىتاب').action).toBe('keep');
  });

  it('never touches one-letter words', () => {
    expect(c.decide('ب').action).toBe('keep');
  });

  it('corrects a dot confusion with one clear winner', () => {
    expect(c.decide('كىناب')).toMatchObject({ action: 'correct', correction: 'كىتاب' });
    expect(c.decide('ئۇيغۇز')).toMatchObject({ action: 'correct', correction: 'ئۇيغۇر' });
    expect(c.decide('ناھايىنى')).toMatchObject({ action: 'correct', correction: 'ناھايىتى' });
  });

  it('corrects Arabic heh and yeh that OCR reads for Uyghur letters', () => {
    expect(c.decide('شەھەز')).toMatchObject({ action: 'correct', correction: 'شەھەر' });
  });

  it('only suggests a change that is not a look-alike swap (a dropped letter)', () => {
    const d = c.decide('كىتابلر');
    expect(d.action).toBe('uncertain');
    expect(d.suggestions[0]).toBe('كىتابلار');
  });

  it('does not change a word that already looks like Uyghur into a likelier-looking one less', () => {
    // With the plausibility check off the same slip is corrected; the check
    // only ever holds changes back.
    const loose = make({ rules: { minPlausibilityGain: -Infinity } });
    expect(loose.decide('كىناب').action).toBe('correct');
  });

  it('keeps a word whose candidates are too close to call, with suggestions', () => {
    // ئاتا and ئانا are both one dot away and about as frequent.
    const d = c.decide('ئايا');
    expect(d.action).toBe('uncertain');
    expect(d.suggestions).toEqual(expect.arrayContaining(['ئانا', 'ئاتا']));
    expect(d.suggestions.length).toBeLessThanOrEqual(3);
  });

  it('does not correct towards a word seen too rarely', () => {
    // زامان is near, but seen only 4 times: a rare word is a weak guess.
    expect(make({ rules: { minCount: 5 } }).decide('ذامان').action).toBe('uncertain');
  });

  it('changes a short word only through cheap look-alike edits', () => {
    // تىلا → تىلى would need a non-look-alike vowel change in a 4-letter word.
    expect(c.decide('تىلا').action).not.toBe('correct');
  });

  it('leaves words the app knows (personal dictionary, inflections)', () => {
    const withMine = make({ isKnown: (w) => list.has(w) || w === 'ئايا' });
    expect(withMine.decide('ئايا').action).toBe('keep');
  });

  it('marks a word with no candidates as uncertain, with no suggestions', () => {
    expect(c.decide('خخخخخخ')).toEqual({ action: 'uncertain', suggestions: [] });
  });
});

describe('Corrector.correctText', () => {
  const c = make();
  const text = 'ئۇيغۇز تىلى ناھايىنى گۈزەل، 2026-يىلى «كىناب» OCR.\nئايا!';
  const result = c.correctText(text);

  it('corrects the clear words and keeps everything else exactly', () => {
    expect(result.text).toBe('ئۇيغۇر تىلى ناھايىتى گۈزەل، 2026-يىلى «كىتاب» OCR.\nئايا!');
  });

  it('keeps the original text', () => {
    expect(result.original).toBe(text);
  });

  it('lists each change with its place in the corrected text', () => {
    const corrected = result.changes.filter((ch) => ch.kind === 'corrected');
    expect(corrected.map((ch) => [ch.original, ch.correction])).toEqual([
      ['ئۇيغۇز', 'ئۇيغۇر'], ['ناھايىنى', 'ناھايىتى'], ['كىناب', 'كىتاب'],
    ]);
    for (const ch of result.changes) expect(result.text.slice(ch.start, ch.end)).toBe(ch.correction ?? ch.original);
  });

  it('lists uncertain words without changing them', () => {
    const uncertain = result.changes.filter((ch) => ch.kind === 'uncertain');
    expect(uncertain.map((ch) => ch.original)).toEqual(['ئايا']);
    expect(uncertain[0].correction).toBeNull();
  });

  it('normalizes first, as the word list was', () => {
    expect(c.correctText('كىـــتاب').text).toBe('كىتاب');
  });

  it('changes only the doubtful words, where it is told which they are', () => {
    const { text: fixed, changes } = c.correctText(text, { doubtful: ['«كىناب»'] });
    expect(fixed).toBe('ئۇيغۇز تىلى ناھايىنى گۈزەل، 2026-يىلى «كىتاب» OCR.\nئايا!');
    expect(changes.filter((ch) => ch.kind === 'corrected').map((ch) => ch.original)).toEqual(['كىناب']);
    // The others are marked, with the correction first among the suggestions.
    expect(changes.find((ch) => ch.original === 'ئۇيغۇز')).toMatchObject({ kind: 'uncertain', correction: null });
    expect(changes.find((ch) => ch.original === 'ئۇيغۇز').suggestions[0]).toBe('ئۇيغۇر');
    expect(c.correctText(text, { doubtful: [] }).changes.every((ch) => ch.kind === 'uncertain')).toBe(true);
  });
});
