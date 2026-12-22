import { describe, expect, it } from 'vitest';
import { createSpelling } from '../spelling';
import { likeliestLetters } from '../beam';
import { lettersSeen } from '../decode';

// A tiny word list: endings and stems that share letters.
const LIST = ['كىتاب\t50', 'كىتابلار\t20', 'مەكتەپ\t40', 'مەكتەپلەر\t10', 'قەلەم\t30', 'ياخشى\t60', 'كۈن\t80', 'گۈل\t70'].join('\n');
const spelling = createSpelling(LIST, { bits: 12 });

/** What a word costs, letter by letter, the way the reader meets it: last letter first. */
function costOf(word, model = spelling) {
  let { start: state } = model;
  let sum = 0;
  for (const letter of [...word].reverse().concat(' ')) {
    const step = model.after(state, letter);
    sum += step.cost ?? 0;
    ({ state } = step);
  }
  return sum;
}

describe('createSpelling', () => {
  it('prefers words from the list to misspelt ones', () => {
    expect(costOf('كىتاب')).toBeLessThan(costOf('كىتات'));
    expect(costOf('گۈل')).toBeLessThan(costOf('گۇل'));
    expect(costOf('مەكتەپلەر')).toBeLessThan(costOf('مەكتەپلار'));
  });

  it('finds a new word with a known ending likelier than letters at random', () => {
    expect(costOf('قەلەملەر')).toBeLessThan(costOf('قەلەمخژف'));
    expect(costOf('قەلەمخژف')).toBeLessThan(Infinity);
  });

  it('has nothing to say between words, about numbers and marks', () => {
    const afterSpace = spelling.after(spelling.start, ' ');
    expect(afterSpace.cost).toBeNull();
    expect(spelling.after(afterSpace.state, '1').cost).toBeNull();
    expect(spelling.after(afterSpace.state, 'ب').cost).toBeGreaterThan(0);
  });

  it('gives likelihoods that add up to one', () => {
    const { state } = spelling.after(spelling.start, 'ب');
    const sum = [...'ئابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيە '].reduce((total, letter) => total + Math.exp(-spelling.after(state, letter).cost), 0);
    expect(sum).toBeCloseTo(1, 2);
  });

  it('knows whole words', () => {
    expect(spelling.known('گۈل')).toBe(1);
    expect(spelling.known('گۇل')).toBe(0);
    expect(spelling.known('')).toBe(0);
  });

  it('does not take an ending in the list for a word', () => {
    // From behind quotation marks and figures: «كىتاب»لار, 5دىن.
    const model = createSpelling(`${LIST}\nلار\t900\nنىڭ\t900\nدىن\t90`, { bits: 12 });
    expect(['لار', 'نىڭ', 'دىن', 'گۈل'].map(model.known)).toEqual([0, 0, 1, 1]);
    expect(['لار', 'نىڭ', 'دىن', 'گۈل'].map(model.isEnding)).toEqual([true, true, true, false]);
    // It still teaches how words end, but not that one begins there.
    const { state } = [...'لار'].reverse().reduce(({ state: at }, letter) => model.after(at, letter), { state: model.start });
    expect(Math.exp(-model.after(state, ' ').cost)).toBeLessThan(0.05);
  });

  it('survives an empty or broken list', () => {
    const empty = createSpelling('', { bits: 8 });
    expect(costOf('كىتاب', empty)).toBeGreaterThan(0);
    expect(costOf('كىتاب', createSpelling('كىتاب\nكۈن\tx\n\n', { bits: 8 }))).toBeGreaterThan(0);
  });
});

describe('likeliestLetters', () => {
  const classes = ['', 'ك', 'گ', 'ۈ', 'ۇ', 'ل', 'ن', ' ', '.'];
  /** Scores from a list of {class: chance}; the rest goes to "nothing new". */
  function line(steps, letters = classes) {
    const scores = new Float32Array(steps.length * letters.length);
    steps.forEach((step, t) => {
      let rest = 1;
      for (const [letter, chance] of Object.entries(step)) {
        scores[t * letters.length + letters.indexOf(letter)] = chance;
        rest -= chance;
      }
      scores[t * letters.length] += Math.max(0, rest);
    });
    return scores;
  }
  const read = (steps, options) => likeliestLetters(line(steps), steps.length, classes, spelling, options).map((l) => l.text).join('');

  it('reads a clear line as it is', () => {
    // From the left: ل ۈ گ, that is "گۈل".
    expect(read([{}, { ل: 0.99 }, {}, { ۈ: 0.99 }, { ۈ: 0.6 }, { گ: 0.98 }, {}])).toBe('لۈگ');
  });

  it('settles a doubtful letter by spelling', () => {
    const steps = [{ ل: 0.99 }, {}, { ۇ: 0.55, ۈ: 0.44 }, {}, { ك: 0.5, گ: 0.49 }];
    expect(lettersSeen(line(steps), steps.length, classes).map((l) => l.text).join('')).toBe('لۇك');
    expect(read(steps)).toBe('لۈگ');
  });

  it('prefers a whole word of the list where letters alone leave it open', () => {
    // Without a say in single letters, only the finished word counts.
    const steps = [{ ل: 0.99 }, {}, { ۇ: 0.55, ۈ: 0.44 }, {}, { گ: 0.99 }, {}];
    expect(read(steps, { weight: 0, bonus: 0, wordBonus: 0 })).toBe('لۇگ');
    expect(read(steps, { weight: 0, bonus: 0, wordBonus: 1 })).toBe('لۈگ');
    expect(read([...steps, { ' ': 0.99 }, {}, { ن: 0.99 }], { weight: 0, bonus: 0, wordBonus: 1 })).toBe('لۈگ ن');
  });

  it('believes the picture when it is clear, whatever the list says', () => {
    expect(read([{ ل: 0.99 }, {}, { ۇ: 0.995, ۈ: 0.004 }, {}, { ك: 0.99 }])).toBe('لۇك');
  });

  it('keeps double letters and does not double single ones', () => {
    expect(read([{ ل: 0.99 }, {}, { ل: 0.99 }])).toBe('لل');
    expect(read([{ ل: 0.99 }, { ل: 0.99 }, { ل: 0.9 }])).toBe('ل');
  });

  it('does not cut a word where the picture shows no gap', () => {
    // Two words of the list written together, as in a compound that is not in it.
    const gul = [{ ل: 0.99 }, { ۈ: 0.99 }, { گ: 0.98 }];
    const steps = [...gul, { ' ': 0.005 }, ...gul];
    expect(read(steps)).toBe('لۈگلۈگ');
    expect(read(steps, { minSpace: 0.001, space: 1.8, weight: 0.8, wordBonus: 3 })).toBe('لۈگ لۈگ');
    expect(read([...gul, { ' ': 0.6 }, ...gul])).toBe('لۈگ لۈگ');
  });

  it('knows where a letter ends, also when the next word begins with the same one', () => {
    const lam = { ل: 0.99 };
    const steps = [{ ل: 0.9 }, lam, { ل: 0.7 }, {}, { ' ': 0.98 }, {}, lam, { ۈ: 0.99 }, { گ: 0.98 }];
    expect(likeliestLetters(line(steps), steps.length, classes, spelling).map(({ text, from, to }) => [text, from, to]))
      .toEqual([['ل', 0, 2], [' ', 4, 4], ['ل', 6, 6], ['ۈ', 7, 7], ['گ', 8, 8]]);
  });

  it('takes the white for more or less of a space, as the typeface has it', () => {
    const letters = ['', 'خ', 'ژ', 'ف', ' '];
    const readWith = (chance, space) => {
      const steps = [{ خ: 0.99 }, { ژ: 0.99 }, { ' ': chance }, { ف: 0.99 }, { خ: 0.99 }];
      return likeliestLetters(line(steps, letters), steps.length, letters, spelling, { space }).map((l) => l.text).join('');
    };
    expect([-3, 0, 3].map((space) => readWith(0.95, space))).toEqual(['خژفخ', 'خژ فخ', 'خژ فخ']);
    expect([-3, 0, 3].map((space) => readWith(0.2, space))).toEqual(['خژفخ', 'خژفخ', 'خژ فخ']);
    expect(readWith(0, 9)).toBe('خژفخ');
  });

  it('does not cut an ending off its word', () => {
    // «گۈل|نىڭ», which is in no list, with a gap that might be a space.
    const letters = ['', 'ڭ', 'ى', 'ن', 'ل', 'ۈ', 'گ', ' '];
    const model = createSpelling(`${LIST}\nنىڭ\t900\nكۆلنىڭ\t20\nمەكتەپنىڭ\t20`, { bits: 12 });
    const readWith = (chance) => likeliestLetters(
      line([{ ڭ: 0.99 }, { ى: 0.99 }, { ن: 0.99 }, { ' ': chance }, { ل: 0.99 }, { ۈ: 0.99 }, { گ: 0.98 }], letters), 7, letters, model,
    ).map((l) => l.text).join('');
    expect(readWith(0.9)).toBe('ڭىنلۈگ');
    expect(readWith(0.99)).toBe('ڭىن لۈگ');
  });

  it('keeps figures and Latin letters apart from Uyghur words, but not from endings', () => {
    const letters = ['', 'ل', 'ۈ', 'گ', 'ڭ', 'ى', 'ن', 'ە', '5', 'a', ' '];
    const readAs = (steps) => likeliestLetters(line(steps, letters), steps.length, letters, spelling).map((l) => l.text).join('');
    const gul = [{ ل: 0.99 }, { ۈ: 0.99 }, { گ: 0.98 }];
    const nig = [{ ڭ: 0.99 }, { ى: 0.99 }, { ن: 0.99 }];
    expect(readAs([...gul, { ' ': 0.5 }, { 5: 0.99 }])).toBe('لۈگ 5');
    expect(readAs([{ 5: 0.99 }, { ' ': 0.2 }, ...gul])).toBe('5 لۈگ');
    expect(readAs([...nig, { ' ': 0.5 }, { 5: 0.99 }])).toBe('ڭىن5');
    // A Latin letter in the middle of a word is a slip of the network.
    expect(readAs([{ ل: 0.99 }, { a: 0.9, ە: 0.09 }, { گ: 0.98 }])).toBe('لەگ');
    expect(readAs([{ a: 0.99 }, { a: 0.02 }, { ' ': 0.9 }, ...gul])).toBe('a لۈگ');
    // Where the picture leaves no doubt they stay together.
    expect(readAs([...gul, { 5: 0.99 }])).toBe('لۈگ5');
  });

  it('sees through a gap inside a word it knows', () => {
    // گ|ۈل: a gap as wide as a space after the first letter.
    expect(read([{ ل: 0.99 }, { ۈ: 0.99 }, { ' ': 0.8 }, { گ: 0.98 }])).toBe('لۈگ');
  });

  it('does not invent marks', () => {
    expect(read([{ ل: 0.99 }, { ۈ: 0.99 }, { گ: 0.98 }, { '.': 0.2 }, {}])).toBe('لۈگ');
    expect(read([{ '.': 0.2 }, {}, { ' ': 0.3 }])).toBe('');
  });

  it('says where each letter stands and how sure it is', () => {
    const steps = [{}, {}, { ل: 0.9 }, { ل: 0.95 }, {}, {}, { ۈ: 0.7, ۇ: 0.3 }];
    const letters = likeliestLetters(line(steps), steps.length, classes, spelling);
    expect(letters[0]).toMatchObject({ text: 'ل', from: 2, to: 3 });
    expect(letters[0].confidence).toBeCloseTo(0.95);
    expect(letters[1]).toMatchObject({ text: 'ۈ', from: 6 });
    expect(letters[1].confidence).toBeCloseTo(0.7);
  });

  it('reads nothing from an empty line, and long lines without losing its numbers', () => {
    expect(read([{}, {}, {}])).toBe('');
    const long = Array.from({ length: 600 }, (_, i) => (i % 2 ? {} : { [['ل', 'ۈ', 'گ', ' '][(i / 2) % 4]]: 0.5 }));
    expect(read(long).length).toBeGreaterThan(200);
  });
});
