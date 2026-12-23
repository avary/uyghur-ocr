/**
 * From the line reader's scores to words.
 *
 * The network walks along the line from left to right and, every eight pixels,
 * says which letter it sees ("nothing new" included). So letters come out in
 * the order they stand on the page. Uyghur is written from right to left, with
 * numbers and Latin words inside it from left to right; `toReadingOrder` puts
 * them in the order they are read and typed.
 *
 * Pure functions.
 *
 * @typedef {object} SeenLetter
 * @property {string} text        one character
 * @property {number} confidence  0..1
 * @property {number} from        first step it was seen at
 * @property {number} to          last step
 */

import { BEFORE_OUR_ERA, falseSpaces, IS_NUMBERED, isStraight, LATIN_END, mendSigns, ONLY_A_MEASURE, ONLY_AN_OWNER, piecesOf, riseOf, RUNS } from './runs';

/**
 * The letters along the line, left to right (greedy CTC decoding): the best
 * class at each step, repeats joined, "nothing new" dropped.
 *
 * @param {Float32Array} scores  probabilities, step after step
 * @param {number} steps
 * @param {string[]} classes  character of each class; class 0 is "nothing new"
 * @returns {SeenLetter[]}
 */
export function lettersSeen(scores, steps, classes) {
  const count = scores.length / steps;
  const letters = [];
  let last = 0;
  for (let step = 0; step < steps; step++) {
    let best = 0;
    let score = -Infinity;
    for (let c = 0; c < count; c++) {
      const value = scores[step * count + c];
      if (value > score) {
        score = value;
        best = c;
      }
    }
    if (best && best !== last) letters.push({ text: classes[best] ?? '', confidence: score, from: step, to: step });
    else if (best) {
      const letter = letters[letters.length - 1];
      letter.to = step;
      letter.confidence = Math.max(letter.confidence, score);
    }
    last = best;
  }
  return letters;
}

/** At the start of a line (its right end) a range or a percentage does as well:
 * no letter comes before it to turn it round. */
const LEADING_NUMBER = /[0-9]+(?:[-.,:/،+][0-9]+)*%?$/;

/** Unless the line goes on from the one above: then a letter there has turned it.
 * "2003-1935" is such a line; years, pages and grades are given in rising order.
 * So is "2555513-0991", where the area code has to come first, and "22-12-2026". */
const isTurned = (lead) => riseOf(lead) < 0 || /^[0-9]{1,2}-[0-9]{1,2}-(?:19|20)[0-9]{2}$/.test(lead);

/** A line without a Uyghur letter, unless it begins with the mark that ends the line above. */
const ALL_LATIN = /^(?![.,:;!?،؛؟/])[^\u0621-\u06d5]*[A-Za-z][^\u0621-\u06d5]*$/;

/** Such a line under a number of a Uyghur list, as in a list of references: the number stands at the
 * right end, and the full stop that ends the line at the left one. "Fig .4" is no item. */
const LATIN_ITEM = /^([.!?]?)([^\u0621-\u06d5]*[A-Za-z]{3}[^\u0621-\u06d5]*[^\s\u0621-\u06d5])( [.)])([1-9][0-9]{0,2})$/;

/** The reader calls "(" the bracket that opens a Uyghur aside, which is drawn
 * like ")". Among Latin words it is the other one. */
const PAIRS = ['()', '[]', '«»', '‹›', '<>', '≤≥'];
const TURNED = Object.fromEntries(PAIRS.flatMap(([a, b]) => [[a, b], [b, a]]));
const asLatin = (item) => (TURNED[item.text] ? { ...item, text: TURNED[item.text] } : item);

const ABBREVIATED = /(?:^|[ (])(?:fig|no|nr|vol|ch|sec|eq|pp?)$/i;

/** The parts of a numbered line in Latin letters, in reading order. */
function latinItem(items, text) {
  const parts = text.match(LATIN_ITEM);
  if (!parts || ABBREVIATED.test(parts[2])) return null;
  let at = 0;
  const [end, words, [space, mark], number] = parts.slice(1).map((part) => items.slice(at, (at += part.length)));
  return [...number, mark, space, ...toReadingOrder(words), ...end];
}

/** What Unicode would turn round if this mark did not stand before it. Nobody sees it. */
const LEFT_TO_RIGHT_MARK = '\u200e';
const keptStraight = ([first, ...rest]) => [{ ...first, text: LEFT_TO_RIGHT_MARK + first.text }, ...rest];

/**
 * Items in page order (left to right) → reading order, for a right-to-left line.
 * What Unicode's rules for mixed text do, the other way round.
 *
 * @template {{text: string}} T
 * @param {T[]} seen  one character each
 * @returns {T[]}
 */
export function toReadingOrder(seen) {
  const line = mendSigns(seen.map((i) => i.text).join(''));
  if (line.length !== seen.length) return [...seen].reverse();
  const isLatin = ALL_LATIN.test(line) && !ONLY_A_MEASURE.test(line) && !ONLY_AN_OWNER.test(line);
  const none = falseSpaces(line, isLatin);
  const items = seen.map((item, i) => (item.text === line[i] ? item : { ...item, text: line[i] })).filter((_, i) => !none.has(i));
  const text = items.map((i) => i.text).join('');
  const item = latinItem(items, text);
  if (item) return item;
  if (isLatin) return items.map(asLatin);
  const rise = BEFORE_OUR_ERA.test([...text].reverse().join('')) ? -1 : 1;
  const isNumbered = (at) => IS_NUMBERED.test(text.slice(0, at));
  const found = LATIN_END.test(text) ? '' : (text.match(LEADING_NUMBER)?.[0] ?? '');
  const last = [...text.matchAll(RUNS)].pop();
  const isInLast = last && isStraight(last) && last.index + last[0].length === text.length && last[0].length > found.length;
  const lead = isInLast || (isTurned(found) && !isNumbered(text.length - found.length)) ? '' : found;
  const end = text.length - lead.length;
  const units = [];
  let at = 0;
  const take = (length) => items.slice(at, (at += length));
  for (const run of text.slice(0, end).matchAll(RUNS)) {
    while (at < run.index) units.push(take(1));
    if (isStraight(run, isNumbered(run.index) ? 0 : rise)) {
      const letters = take(run[0].length).map(asLatin);
      // Nothing comes before the start of the line. A mark there would turn the whole paragraph.
      units.push(at < text.length ? keptStraight(letters) : letters);
    } else for (const piece of piecesOf(run)) units.push(run.groups.turned ? take(piece.length) : take(piece.length).map(asLatin));
  }
  while (at < end) units.push(take(1));
  return [...items.slice(end), ...units.reverse().flat()];
}

/**
 * The words of a line, in reading order.
 *
 * @param {SeenLetter[]} letters  in reading order
 * @returns {Array<{text: string, confidence: number, from: number, to: number}>}
 *   confidence 0..1: that of the least sure letter pulls it down
 */
export function toWords(letters) {
  const words = [];
  let word = [];
  const close = () => {
    if (word.length) {
      const sure = word.map((l) => l.confidence);
      const mean = sure.reduce((a, b) => a + b, 0) / sure.length;
      words.push({
        text: word.map((l) => l.text).join(''),
        confidence: (mean + Math.min(...sure)) / 2,
        from: Math.min(...word.map((l) => l.from)),
        to: Math.max(...word.map((l) => l.to)),
      });
    }
    word = [];
  };
  for (const letter of letters) {
    if (letter.text === ' ') close();
    else word.push(letter);
  }
  close();
  return words;
}
