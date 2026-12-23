/**
 * The most likely letters along a line, by the picture and by spelling.
 *
 * `lettersSeen` in decode.js takes the best letter at every step. This keeps
 * several readings of the line so far side by side, adds up all the ways each
 * can come about (prefix beam search for CTC), and lets a spelling model have
 * a say whenever a letter is added and whenever a word is complete.
 */
import { isLatin } from './runs';
import { isLetter } from './spelling';

/** Readings kept side by side. */
const WIDTH = 24;

/** A letter less likely than this at a step is not considered there. */
const MIN_CHANCE = 1e-3;

/** Weight of spelling against the picture, and on a page where the network is far from sure of its letters. */
const SPELLING = 0.3;
const SPELLING_IN_DOUBT = 0.5;

/** What every letter earns: spelling makes each one cost something, and without
 * this the search would leave out letters it can hardly see. */
const LETTER = 1.8;

/** A space earns nothing, unless the typeface has shown that it sets its spaces
 * narrower or wider than others do (habits.js). In many the gap after a letter that
 * does not join is as wide as a space, and each half of a word cut there may be a word. */
const SPACE = 0;

/** Spelling may take a space away, but not put one where the picture shows none: it would
 * cut up every name and compound that is not in the list. Where the typeface sets narrow
 * spaces, a trace of one is enough: the more a space earns, the less has to be seen of it. */
const MIN_SPACE = 0.03;

/** What a known word earns once it is complete. */
const WORD = 2;

/** What it costs to cut an ending off its word. */
const CUT_ENDING = 2;

/** What it costs to write a Uyghur letter and a figure or a Latin letter together. There is a
 * space or a hyphen between them, except before an ending. */
const TOGETHER = { figure: 2, latin: 4 };

const kindOf = (character) => {
  if (isLetter(character)) return 'letter';
  if (/[0-9]/.test(character)) return 'figure';
  return isLatin(character) ? 'latin' : 'other';
};

/**
 * @param {Float32Array} scores  probabilities, step after step
 * @param {number} steps
 * @param {string[]} classes  character of each class; class 0 is "nothing new"
 * @param {ReturnType<typeof import('./spelling').createSpelling>} spelling
 * @returns {import('./decode').SeenLetter[]}  left to right
 */
export function likeliestLetters(scores, steps, classes, spelling, {
  width = WIDTH, doubt = 0, weight = SPELLING + doubt * (SPELLING_IN_DOUBT - SPELLING), bonus = LETTER, space = SPACE, wordBonus = WORD, minChance = MIN_CHANCE,
  minSpace = Math.max(minChance, MIN_SPACE * Math.min(1, Math.exp(-space))),
} = {}) {
  const count = scores.length / steps;
  const kinds = classes.map(kindOf);
  // What spelling says to one more character after a reading, or to the end of the line.
  // `word`: the one that is complete now.
  const extraFor = (node, cost, c, word) => {
    const extra = cost === null ? 0 : (classes[c] === ' ' ? space : bonus) - weight * cost;
    if (kinds[c] === 'letter') return extra - (TOGETHER[kinds[node.type]] ?? 0) - (node.isCut ? CUT_ENDING : 0);
    if (!word) return extra;
    return extra + wordBonus * spelling.known(word) - (spelling.isEnding(word) ? 0 : TOGETHER[kinds[c]] ?? 0);
  };
  // A reading is the chain of its letters. `blank` and `letter` are the chances
  // of all ways to it that end in "nothing new" and in its last letter. `isCut`:
  // it ends in a space, with a mere ending on the left of it.
  const root = { parent: null, type: 0, state: spelling.start, extra: 0, isCut: false, next: new Map(), from: 0, to: 0, peak: 0, blank: 1, letter: 0, newBlank: 0, newLetter: 0, step: -1, rank: 0 };
  let beam = [root];

  for (let step = 0; step < steps; step++) {
    const offset = step * count;
    const nothing = scores[offset];
    const seen = [];
    for (let c = 1; c < count; c++) if (scores[offset + c] > (classes[c] === ' ' ? minSpace : minChance)) seen.push(c);

    const reached = [];
    const reach = (node) => {
      if (node.step !== step) {
        node.step = step;
        node.newBlank = 0;
        node.newLetter = 0;
        reached.push(node);
      }
      return node;
    };
    for (const node of beam) {
      const all = node.blank + node.letter;
      reach(node).newBlank += nothing * all;
      for (const c of seen) {
        const chance = scores[offset + c];
        if (c === node.type) {
          node.newLetter += chance * node.letter;
          // The letter goes on. After "nothing new" it would be the same one again.
          if (node.letter > node.blank) {
            if (chance > node.peak) node.peak = chance;
            if (chance > 0.5 * node.peak) node.to = step;
          }
          if (!node.blank) continue;
        }
        let child = node.next.get(c);
        if (!child) {
          const { cost, state } = spelling.after(node.state, classes[c]);
          const word = kinds[c] === 'letter' ? '' : lastWord(node, classes);
          const isCut = classes[c] === ' ' && spelling.isEnding(word) && !spelling.known(word);
          child = { parent: node, type: c, state, extra: node.extra + extraFor(node, cost, c, word), isCut, next: new Map(), from: step, to: step, peak: 0, blank: 0, letter: 0, newBlank: 0, newLetter: 0, step: -1, rank: 0 };
          node.next.set(c, child);
        }
        if (chance > child.peak) {
          child.peak = chance;
          child.to = step;
          if (chance > 0.5 && child.from < step && !child.letter) child.from = step;
        }
        reach(child).newLetter += chance * (c === node.type ? node.blank : all);
      }
    }
    let best = 0;
    for (const node of reached) {
      node.blank = node.newBlank;
      node.letter = node.newLetter;
      const sum = node.blank + node.letter;
      if (sum > best) best = sum;
      node.rank = Math.log(sum) + node.extra;
    }
    beam = reached.filter((node) => node.rank > -Infinity).sort((a, b) => b.rank - a.rank).slice(0, width);
    // Keep the numbers in range: only their proportions matter.
    if (best < 1e-30) for (const node of beam) { node.blank *= 1e30; node.letter *= 1e30; }
  }

  // The end of the line ends the last word.
  let winner = root;
  let high = -Infinity;
  for (const node of beam) {
    const { cost } = spelling.after(node.state, ' ');
    const rank = node.rank + extraFor(node, cost, -1, lastWord(node, classes));
    if (rank > high) { high = rank; winner = node; }
  }
  const letters = [];
  for (let node = winner; node.parent; node = node.parent) letters.push({ text: classes[node.type], confidence: node.peak, from: node.from, to: node.to });
  return letters.reverse();
}

/** The word a reading ends in. Its first letter was read last. */
function lastWord(node, classes) {
  let word = '';
  for (let at = node; at.parent && isLetter(classes[at.type]); at = at.parent) word += classes[at.type];
  return word;
}
