/**
 * How likely a letter is after the letters before it: Uyghur spelling, learnt
 * from the word list the site loads anyway (public/lexicon).
 *
 * Where the picture leaves two letters open, spelling often does not. The
 * reader walks along the line from left to right and so meets the last letter
 * of a Uyghur word first; the model counts the words backwards for that reason.
 *
 * It knows sequences of letters, so that a name or an ending that is not in the
 * list is less likely, never impossible, and which whole words are in the list.
 */

/** The letters of the Uyghur alphabet, with the hamza carrier. */
const LETTERS = 'ئابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيە';

/** Anything else ends a word. Symbols are 1-based: a key never starts with 0. */
const EDGE = 1;
const SYMBOL = new Map([...LETTERS].map((letter, i) => [letter, i + 2]));
const SYMBOLS = LETTERS.length + 1;
const BASE = 64;

/** Letters looked back at. */
const REACH = 5;

/** A common word counts for more than a rare one, but not by its full number:
 * this power of it. */
const FREQUENCY_POWER = 0.6;

/**
 * Endings, which do not stand alone behind a word: in 160,000 words of running
 * text they did 122 times, most of them slips of the pen. The list has them all
 * the same, from behind quotation marks, figures and Latin names, and counted as
 * words they would earn the search something for every ending it cuts off.
 */
const ENDINGS = new Set((
  'نىڭ نى غا قا گە كە دا دە تە تىن دىكى تىكى لىك لىق لۇق لۈك لار لەر مۇ دۇر لا چى چە دەك تەك غىچە گىچە '
  + 'لارنىڭ لەرنىڭ لارنى لەرنى لارغا لەرگە لاردا لەردە لاردىن لەردىن لاردىكى لەردىكى لارمۇ لەرمۇ '
  + 'لىرى لىرىنى لىرىنىڭ لىرىغا لىرىدىن لىرىدا لىرىدىكى لىرىمۇ سى سىنى سىنىڭ سىدۇر سىدە سىدا سىگە سىغا سىدىن '
  + 'ى ىنى ىنىڭ ىدىن ىغا ىگە ىدە ىدا ىدىكى ىڭ ىم ىڭىز ڭىز مىز ىمىز لىقى لىكى لىقىنى لىكىنى لىققا لىككە '
  + 'نىمۇ نىڭمۇ چىلىق چىلىك چىلار چۇ'
).split(' '));

/** These are words as well. */
const WORDS_TOO = new Set(['دىن', 'تا']);

/** A mark after a mark, a figure after a figure. */
const OUTSIDE = { cost: null, state: EDGE };

/** Numbers by key, in typed arrays: some hundred thousand entries. */
class Table {
  constructor(bits) {
    this.mask = 2 ** bits - 1;
    this.keys = new Float64Array(2 ** bits);
    this.counts = new Float32Array(2 ** bits);
    this.kinds = new Uint8Array(2 ** bits);
    this.size = 0;
  }

  /** Where `key` is, or the free place where it belongs. */
  slot(key) {
    let at = (Math.imul(key % 4294967296, 0x9e3779b1) ^ Math.imul((key / 4294967296) | 0, 0x85ebca6b)) >>> 0;
    at = (at ^ (at >>> 15)) & this.mask;
    while (this.keys[at] !== 0 && this.keys[at] !== key) at = (at + 1) & this.mask;
    return at;
  }

  add(key, count) {
    const at = this.slot(key);
    const isNew = this.keys[at] === 0;
    if (isNew) {
      this.keys[at] = key;
      this.size += 1;
    }
    this.counts[at] += count;
    return isNew;
  }
}

/** Is this a letter of a Uyghur word, not a mark, a figure or a space? */
export const isLetter = (character) => SYMBOL.has(character);

/**
 * @param {string} tsv  "word<TAB>count" lines
 * @returns {{after: (state: number, letter: string) => {cost: number|null, state: number}, start: number, known: (word: string) => number, isEnding: (word: string) => boolean}}
 *   `after`: the cost (minus the logarithm of the likelihood) of a character
 *   after what `state` stands for, and the state behind it. The cost is null
 *   where spelling has nothing to say: between words, for numbers and marks.
 *   `known`: 1 for a word of the list, 0 for any other, and for a mere ending.
 *   `isEnding`: may it follow a figure or a Latin name without a space?
 */
export function createSpelling(tsv, { reach = REACH, power = FREQUENCY_POWER, bits = 19 } = {}) {
  const table = new Table(bits);
  const words = new Set();
  const room = 0.8 * (table.mask + 1);
  let total = 0;
  const single = new Float64Array(SYMBOLS + 2);
  for (const row of tsv.split('\n')) {
    const [word, count] = row.split('\t');
    if (!word) continue;
    const isEnding = ENDINGS.has(word);
    if (word.length > 1 && !isEnding) words.add(word);
    if (table.size > room) continue;
    const weight = Number(count) ** power || 1;
    const symbols = [EDGE];
    for (let i = word.length - 1; i >= 0; i--) symbols.push(SYMBOL.get(word[i]) ?? EDGE);
    // No word begins where an ending does.
    if (!isEnding) symbols.push(EDGE);
    table.add(EDGE, weight);
    for (let i = 1; i < symbols.length; i++) {
      single[symbols[i]] += weight;
      total += weight;
      let key = 0;
      let scale = 1;
      // Every run of up to `reach` symbols that ends here, with the one before.
      for (let back = 0; back <= reach && i - back >= 0; back++) {
        key += symbols[i - back] * scale;
        scale *= BASE;
        // The run without its last symbol is the context; it has one more kind of follower.
        if (table.add(key, weight) && back > 0) table.kinds[table.slot(Math.floor(key / BASE))] += 1;
      }
    }
  }
  const alone = Array.from(single, (n) => (n + 1) / (total + SYMBOLS));
  const limits = Array.from({ length: reach + 1 }, (_, n) => BASE ** n);

  const cache = new Map();
  /** Likelihood of `symbol` after `state` (the last symbols, as a key). */
  function likelihood(state, symbol) {
    let p = alone[symbol];
    for (let n = 1; n <= reach; n++) {
      if (n > 1 && state < limits[n - 1]) break;
      const context = state % limits[n];
      const at = table.slot(context);
      const seen = table.counts[at];
      if (table.keys[at] !== context || !seen) break;
      const next = table.slot(context * BASE + symbol);
      const kinds = Math.max(1, table.kinds[at]);
      p = ((table.keys[next] ? table.counts[next] : 0) + kinds * p) / (seen + kinds);
    }
    return p;
  }

  return {
    start: EDGE,
    size: table.size,
    known: (word) => (words.has(word) ? 1 : 0),
    isEnding: (word) => ENDINGS.has(word) || WORDS_TOO.has(word),
    after(state, letter) {
      const symbol = SYMBOL.get(letter) ?? EDGE;
      if (symbol === EDGE && state === EDGE) return OUTSIDE;
      const key = state * BASE + symbol;
      let known = cache.get(key);
      if (!known) {
        const wide = symbol === EDGE ? EDGE : key;
        known = { cost: -Math.log(likelihood(state, symbol)), state: wide >= limits[reach] ? wide % limits[reach] : wide };
        if (cache.size > 200000) cache.clear();
        cache.set(key, known);
      }
      return known;
    },
  };
}
