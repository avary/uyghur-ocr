/**
 * What is peculiar to the typeface of a page, learnt from a first reading of it.
 *
 * In a typeface the line reader has not seen before it makes the same mistake all
 * over the page: it takes the white between two letters that do not join for a
 * space, or a narrow space for none, or one letter for another. The words it got
 * right tell. Inside a word of the list there is no space, and between two of them
 * there is one: how much the network saw of a space in each case shows how this
 * typeface sets them. And where many words become words of the list with the same
 * other letter in one place, of which the network saw a trace each time, that is
 * what the letter looks like here.
 *
 * And the less sure the network is of the letters of a page, the more spelling counts.
 *
 * With this in mind the letters are searched for again (beam.js). The network does
 * not run a second time: what it saw is kept.
 */
import { isLetter } from './spelling';

/** Less than this is not worth keeping of what the network says. */
const TRACE = 1e-4;

/** In most typefaces a space is less likely than the network says, by this much (log odds). */
const USUAL = -1.6;

/** A page may be this far from it before many words are needed as a proof. */
const SPREAD = 2;

/** A smaller difference than this is no peculiarity, a larger one than this a misunderstanding. */
const LEAST = 0.5;
const MOST = 9;

/** The other letter must be right in this many words, and in this share of the
 * words that have the first one. */
const MIN_WORDS = 2;
const MIN_SHARE = 0.1;

/** In a shorter word one letter more or less makes another word too easily. */
const MIN_LENGTH = 4;

/** Doubt begins where the letters of a page are this unlikely (mean of -log of their chances), and is complete here. */
const UNSURE = 0.05;
const LOST = 0.2;

/**
 * What the network saw in a line, and what was read there: enough to search
 * for the letters again. Plain data, so that it can be handed to another worker.
 * @typedef {object} SeenLine
 * @property {import('./decode').SeenLetter[]} letters  left to right
 * @property {number} steps
 * @property {Float32Array} trace  step, class, chance; step, class, chance; ...
 */

/**
 * @typedef {object} Habits
 * @property {number} space  what a space earns in the search
 * @property {Array<{read: string, is: string, share: number}>} letters  what looks like something else, and how often
 * @property {number} doubt  0 to 1: how unsure the network is of its letters
 */

/**
 * The few chances of a line that matter.
 * @param {Float32Array} scores  probabilities, step after step
 * @param {number} steps
 * @returns {Float32Array}  see SeenLine
 */
export function traceOf(scores, steps) {
  const count = scores.length / steps;
  const trace = [];
  scores.forEach((chance, at) => { if (chance > TRACE) trace.push(Math.floor(at / count), at % count, chance); });
  return Float32Array.from(trace);
}

/**
 * All of them again, as the search wants them.
 * @param {SeenLine} line
 * @param {string[]} classes
 * @param {Habits['letters']} [letters]  where the one was seen, the other may be as well
 */
export function scoresOf({ steps, trace }, classes, letters = []) {
  const scores = new Float32Array(steps * classes.length);
  for (let i = 0; i < trace.length; i += 3) scores[trace[i] * classes.length + trace[i + 1]] = trace[i + 2];
  const pairs = letters.map(({ read, is, share }) => [classes.indexOf(read), classes.indexOf(is), share]);
  for (let at = 0; at < scores.length && pairs.length; at += classes.length) {
    const seen = pairs.map(([read, , share]) => share * scores[at + read]);
    pairs.forEach(([, is], i) => { scores[at + is] = Math.min(1, scores[at + is] + seen[i]); });
  }
  return scores;
}

/**
 * @param {SeenLine[]} lines  of one page
 * @param {string[]} classes
 * @param {ReturnType<typeof import('./spelling').createSpelling>} spelling
 * @returns {Habits|null}  null: a typeface like any other
 */
export function habitsOf(lines, classes, spelling) {
  const space = classes.indexOf(' ');
  const others = classes.flatMap((text, c) => (isLetter(text) ? [{ text, c }] : []));
  const inside = [];
  const between = [];
  const mixed = new Map();
  const right = new Map();
  const met = new Set();
  const add = (counts, key, n) => counts.set(key, (counts.get(key) ?? 0) + n);

  for (const line of lines) {
    const scores = scoresOf(line, classes);
    /** The highest chance of a class between two steps, both included. */
    const highest = (c, from, to) => {
      let best = 0;
      for (let step = from; step <= to; step++) best = Math.max(best, scores[step * classes.length + c]);
      return best;
    };
    let before = null;
    for (const { word, letters, end } of wordsOf(line.letters)) {
      const isSure = letters.length > 2 && spelling.known(word);
      if (isSure) letters.slice(1).forEach((letter, i) => inside.push(highest(space, letters[i].from, letter.to)));
      if (isSure && before) between.push(before.confidence);
      before = isSure && end?.text === ' ' ? end : null;

      // A name that comes ten times on a page is one case, not ten.
      if (letters.length < 2 || met.has(word)) continue;
      met.add(word);
      if (spelling.known(word)) letters.forEach(({ text }) => add(right, text, 1));
      if (spelling.known(word) || letters.length < MIN_LENGTH) continue;
      const cases = letters.flatMap(({ text, from, to }, i) => others.flatMap((other) => {
        // The letters on both sides have places of their own.
        if ([text, letters[i - 1]?.text, letters[i + 1]?.text].includes(other.text) || highest(other.c, from, to) <= TRACE) return [];
        return spelling.known(spell(letters.map((letter, k) => (k === i ? other.text : letter.text)))) ? [text + other.text] : [];
      }));
      for (const pair of cases) add(mixed, pair, 1 / cases.length);
    }
  }

  const earns = spaceHabit(inside, between);
  const letters = [...mixed].map(([pair, n]) => ({ read: pair[0], is: pair[1], n, share: n / (n + (right.get(pair[0]) ?? 0)) }))
    .filter(({ n, share }) => n >= MIN_WORDS && share >= MIN_SHARE).map(({ read, is, share }) => ({ read, is, share }));
  const doubt = doubtOf(lines);
  return earns || letters.length || doubt ? { space: earns, letters, doubt } : null;
}

/** @param {SeenLine[]} lines */
function doubtOf(lines) {
  const letters = lines.flatMap((line) => line.letters).filter(({ text }) => isLetter(text));
  const mean = letters.reduce((sum, { confidence }) => sum - Math.log(Math.max(1e-3, confidence)), 0) / (letters.length || 1);
  return Math.min(1, Math.max(0, (mean - UNSURE) / (LOST - UNSURE)));
}

/** The letters come from left to right, a word begins at its right end. */
const spell = (letters) => letters.reduceRight((word, letter) => word + letter, '');

/** Letters next to each other, and what ends them. */
function wordsOf(letters) {
  const words = [];
  let run = [];
  for (const letter of [...letters, null]) {
    if (letter && isLetter(letter.text)) {
      run.push(letter);
      continue;
    }
    words.push({ word: spell(run.map(({ text }) => text)), letters: run, end: letter });
    run = [];
  }
  return words;
}

const oddsOf = (chance) => {
  const p = Math.min(1 - 1e-5, Math.max(1e-5, chance));
  return Math.log(p / (1 - p));
};
const chanceOf = (odds) => 1 / (1 + Math.exp(-odds));

/**
 * By how much must the network's chances of a space be moved, so that there are
 * spaces between the words and none inside them? (Logistic regression with one
 * number to find, which is near the usual one unless the page says otherwise.)
 * @param {number[]} inside   chances of a space seen inside words
 * @param {number[]} between  ... and of the spaces between them
 * @returns {number}  how far it is from the usual, 0 for not much
 */
function spaceHabit(inside, between) {
  const cases = [...inside.map((chance) => [oddsOf(chance), 0]), ...between.map((chance) => [oddsOf(chance), 1])];
  let shift = USUAL;
  for (let round = 0; round < 20; round++) {
    let slope = (USUAL - shift) / SPREAD ** 2;
    let bend = 1 / SPREAD ** 2;
    for (const [odds, isSpace] of cases) {
      const chance = chanceOf(odds + shift);
      slope += isSpace - chance;
      bend += chance * (1 - chance);
    }
    shift += Math.max(-3, Math.min(3, slope / bend));
  }
  const habit = shift - USUAL;
  return Math.abs(habit) < LEAST ? 0 : Math.max(-MOST, Math.min(MOST, habit));
}
