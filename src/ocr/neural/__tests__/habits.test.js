import { describe, expect, it } from 'vitest';
import { likeliestLetters } from '../beam';
import { habitsOf, scoresOf, traceOf } from '../habits';
import { createSpelling } from '../spelling';

const LIST = ['مەكتەپ\t40', 'مۇئەللىم\t30', 'ئالما\t50', 'مېۋە\t20', 'ياخشى\t60', 'كىتاب\t50', 'ھاۋا\t40', 'بالىلار\t30', 'ئىسىم\t20', 'كېيىن\t30', 'مەدەنىيەت\t20'];
const spelling = createSpelling(LIST.join('\n'), { bits: 12 });
const classes = ['', ...'ئابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيە', ' ', '.'];

/**
 * What the network says to a line, from the left to the right, and what is read there.
 * @param {string} text  as it is read, words from the right
 * @param {(letter: string, i: number) => object} [see]  the chances at a letter; the letter itself unless told otherwise
 * @param {number} [gap]  the chance of a space between two letters of a word
 */
function lineOf(text, { see = (letter) => ({ [letter]: 0.99 }), gap = 0, space = 0.99 } = {}) {
  const steps = [...text].reverse().flatMap((letter) => [letter === ' ' ? { ' ': space } : see(letter), { ' ': gap }]);
  const scores = new Float32Array(steps.length * classes.length);
  steps.forEach((step, t) => {
    let rest = 1;
    for (const [letter, chance] of Object.entries(step)) {
      scores[t * classes.length + classes.indexOf(letter)] = Math.max(chance, scores[t * classes.length + classes.indexOf(letter)]);
      rest -= chance;
    }
    scores[t * classes.length] = Math.max(0, rest);
  });
  return { letters: likeliestLetters(scores, steps.length, classes, spelling), steps: steps.length, trace: traceOf(scores, steps.length) };
}

const read = (line, habits) => likeliestLetters(scoresOf(line, classes, habits?.letters), line.steps, classes, spelling, { space: habits?.space })
  .map(({ text }) => text).reverse().join('');

const TEXT = ['ياخشى كىتاب ئالما', 'مېۋە ئالما مەكتەپ', 'كىتاب ياخشى مۇئەللىم', 'ھاۋا ياخشى كېيىن', 'بالىلار كىتاب ئىسىم', 'مەدەنىيەت ياخشى ئالما'];

describe('traceOf, scoresOf', () => {
  it('keep what the network sees, and nothing else', () => {
    const scores = new Float32Array(3 * classes.length);
    scores[2] = 0.75;
    scores[classes.length + 5] = 0.25;
    scores[classes.length + 6] = 0.00001;
    scores[3 * classes.length - 1] = 0.5;
    const trace = traceOf(scores, 3);
    expect([...trace]).toEqual([0, 2, 0.75, 1, 5, 0.25, 2, classes.length - 1, 0.5]);
    scores[classes.length + 6] = 0;
    expect(scoresOf({ steps: 3, trace }, classes)).toEqual(scores);
  });

  it('let one letter stand for another', () => {
    const scores = new Float32Array(classes.length);
    const [he, mim] = [classes.indexOf('ھ'), classes.indexOf('م')];
    scores[he] = 0.8;
    scores[mim] = 0.1;
    const mixed = scoresOf({ steps: 1, trace: traceOf(scores, 1) }, classes, [{ read: 'ھ', is: 'م', share: 0.5 }]);
    expect(mixed[he]).toBeCloseTo(0.8);
    expect(mixed[mim]).toBeCloseTo(0.5);
    const sure = scoresOf({ steps: 1, trace: traceOf(scores, 1) }, classes, [{ read: 'ھ', is: 'م', share: 2 }]);
    expect(sure[mim]).toBe(1);
  });
});

describe('habitsOf', () => {
  it('finds nothing peculiar where the words and the spaces are clear', () => {
    expect(habitsOf(TEXT.map((text) => lineOf(text, { gap: 0.01 })), classes, spelling)).toBeNull();
    expect(habitsOf([], classes, spelling)).toBeNull();
    expect(habitsOf([lineOf('')], classes, spelling)).toBeNull();
  });

  it('sees that a typeface sets a wide gap after some letters', () => {
    // As sure of a space inside words as between them, or nearly.
    const lines = TEXT.map((text) => lineOf(text, { gap: 0.6 }));
    const habits = habitsOf(lines, classes, spelling);
    expect(habits.space).toBeLessThan(-1);
    expect(habits.letters).toEqual([]);
    // A name in no list, as the page has it, is no longer cut.
    const name = lineOf('ياخشى خوتەن', { gap: 0.93 });
    expect(read(name).split(' ').length).toBeGreaterThan(2);
    expect(read(name, habits)).toBe('ياخشى خوتەن');
  });

  it('sees that a typeface sets narrow spaces', () => {
    const lines = TEXT.map((text) => lineOf(text, { space: 0.12 }));
    const habits = habitsOf(lines, classes, spelling);
    expect(habits.space).toBeGreaterThan(1);
    const names = lineOf('خوتەن لوپ', { space: 0.1 });
    expect(read(names)).toBe('خوتەنلوپ');
    expect(read(names, habits)).toBe('خوتەن لوپ');
  });

  it('sees which letter looks like another', () => {
    // Every «م» looks like «ھ», with a trace of what it is.
    const see = (letter) => (letter === 'م' ? { ھ: 0.995, م: 0.0002 } : { [letter]: 0.99 });
    const lines = TEXT.map((text) => lineOf(text, { see }));
    expect(read(lines[1])).toBe('ھېۋە ئالھا ھەكتەپ');
    const habits = habitsOf(lines, classes, spelling);
    expect(habits.letters).toEqual([{ read: 'ھ', is: 'م', share: expect.any(Number) }]);
    expect(habits.letters[0].share).toBeGreaterThan(0.5);
    expect(read(lines[1], habits)).toBe('مېۋە ئالما مەكتەپ');
    // What really is a «ھ» stays one.
    expect(read(lines[3], habits)).toBe('ھاۋا ياخشى كېيىن');
  });

  it('lets spelling count for more where the network is unsure of its letters', () => {
    const pale = (chance) => TEXT.map((text) => lineOf(text, { see: (letter) => ({ [letter]: chance }), gap: 0.01 }));
    expect(habitsOf(pale(0.97), classes, spelling)).toBeNull();
    expect(habitsOf(pale(0.7), classes, spelling)).toEqual({ space: 0, letters: [], doubt: 1 });
    const { doubt } = habitsOf(pale(0.9), classes, spelling);
    expect(doubt).toBeGreaterThan(0.2);
    expect(doubt).toBeLessThan(0.6);
    // The picture says «بالىلاۋ», thirty times to one.
    const line = lineOf('كىتاب بالىلار', { see: (letter) => (letter === 'ر' ? { ۋ: 0.9, ر: 0.03 } : { [letter]: 0.99 }) });
    const last = (unsure) => likeliestLetters(scoresOf(line, classes), line.steps, classes, spelling, { doubt: unsure, wordBonus: 0 })[0].text;
    expect([last(0), last(1)]).toEqual(['ۋ', 'ر']);
  });

  it('is not misled by one word, however often it comes, nor by a letter of which there is no trace', () => {
    const once = (letter) => (letter === 'م' ? { ھ: 0.995, م: 0.0002 } : { [letter]: 0.99 });
    const lines = [...TEXT.slice(3, 5), ...Array(9).fill('ئالما كىتاب')].map((text, i) => lineOf(text, { gap: 0.01, ...(i > 1 && { see: once }) }));
    expect(read(lines[2])).toBe('ئالھا كىتاب');
    expect(habitsOf(lines, classes, spelling)).toBeNull();
    const never = (letter) => ({ [letter === 'م' ? 'ھ' : letter]: 0.995 });
    expect(habitsOf(TEXT.map((text) => lineOf(text, { gap: 0.01, see: never })), classes, spelling)).toBeNull();
  });
});
