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

/** A number with its separators. */
const NUMBER = '[0-9]+(?:[.,:/،][0-9]+)*';

/** What may stand between two Latin words. A mark behind a space ends it: it
 * belongs to the word on its right, so there the line runs from right to left. */
const BETWEEN = `(?:(?! [.,:;!?،])[A-Za-z0-9 .,:;!?،/_@&'"+=#%*°№€$-])*`;
const MORE = `(?:${BETWEEN}[A-Za-z0-9])?`;

/** Latin words, with the figures in front ("5G") and the brackets behind that go with them. */
const LATIN = `(?:${NUMBER})?[A-Za-z]${MORE}(?: ?[)\\]][A-Za-z0-9]${MORE}[(\\[]${MORE})*`;

/** These run from left to right inside a Uyghur line. */
const LEFT_TO_RIGHT = new RegExp(`${LATIN}|${NUMBER}`, 'g');

/** At the start of a line (its right end) a range or a percentage does as well:
 * no letter comes before it to turn it round. */
const LEADING_NUMBER = /[0-9]+(?:[-.,:/،+][0-9]+)*%?$/;
const LATIN_END = new RegExp(`[A-Za-z]${BETWEEN}$`);

/** Unless the line goes on from the one above: then a letter there has turned it.
 * "2003-1935" is such a line; years, pages and grades are given in rising order. */
const isTurned = (lead) => {
  const [, first, second] = /^([0-9]+)-([0-9]+)$/.exec(lead) ?? [];
  return first?.length === second?.length && first > second;
};

/** A line without a Uyghur letter, unless it begins with the mark that ends the line above. */
const ALL_LATIN = /^(?![.,:;!?،؛؟])[^\u0621-\u06d5]*[A-Za-z][^\u0621-\u06d5]*$/;

/** The reader calls "(" the bracket that opens a Uyghur aside, which is drawn
 * like ")". Among Latin words it is the other one. */
const TURNED = { '(': ')', ')': '(', '[': ']', ']': '[', '«': '»', '»': '«' };
const asLatin = (item) => (TURNED[item.text] ? { ...item, text: TURNED[item.text] } : item);

/**
 * Items in page order (left to right) → reading order, for a right-to-left line.
 * What Unicode's rules for mixed text do, the other way round.
 *
 * @template {{text: string}} T
 * @param {T[]} items  one character each
 * @returns {T[]}
 */
export function toReadingOrder(items) {
  const text = items.map((i) => i.text).join('');
  if (text.length !== items.length) return [...items].reverse();
  if (ALL_LATIN.test(text)) return items.map(asLatin);
  const found = LATIN_END.test(text) ? '' : (text.match(LEADING_NUMBER)?.[0] ?? '');
  const lead = isTurned(found) ? '' : found;
  const end = text.length - lead.length;
  const units = [];
  let at = 0;
  for (const run of text.slice(0, end).matchAll(LEFT_TO_RIGHT)) {
    for (; at < run.index; at++) units.push([items[at]]);
    units.push(items.slice(at, at + run[0].length).map(asLatin));
    at += run[0].length;
  }
  for (; at < end; at++) units.push([items[at]]);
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
