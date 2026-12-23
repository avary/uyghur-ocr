/**
 * Post-OCR correction with a Uyghur word-frequency list.
 *
 * For each Uyghur word of the OCR text that is not a known word, look for
 * known words close to it, measured with the OCR confusion costs of
 * @uyghurcommunity/spell (letters told apart only by their dots cost 0.3
 * to swap, not 1). Correct it only when one candidate clearly wins;
 * otherwise leave it and mark it uncertain, with up to three suggestions.
 *
 * The index is built once. Each word is filed under its SKELETON, the word
 * with every letter replaced by its confusion class (so ب ت ن ي all read
 * alike), and under each skeleton with one letter left out. A lookup reads
 * the query's skeleton and its one-letter-shorter skeletons, so one call
 * finds every word reachable by any number of look-alike swaps plus one
 * other insertion, deletion or substitution, without scanning the list.
 * The weighted edit distance then scores those few candidates.
 */

import { editDistance, CONFUSION_GROUPS } from '@uyghurcommunity/spell';
import { normalize } from './normalize.js';
import { tokenize } from './tokenize.js';

/** Letters OCR confuses that are not Uyghur letters, filed with their look-alikes. */
const EXTRA_LOOKALIKES = [['ه', 'ھ'], ['ی', 'ى'], ['ة', 'ە']];

/** Each letter's confusion class: one representative letter per class. */
function buildClasses() {
  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r);
    parent.set(x, r);
    return r;
  };
  const union = (a, b) => { parent.set(find(a), find(b)); };
  for (const group of CONFUSION_GROUPS) for (const letter of group.letters) union(group.letters[0], letter);
  for (const [a, b] of EXTRA_LOOKALIKES) union(a, b);
  const classes = new Map();
  for (const letter of parent.keys()) classes.set(letter, find(letter));
  return classes;
}
const CLASSES = buildClasses();

/** The word with each letter replaced by its confusion class. */
export function skeleton(word) {
  let out = '';
  for (const ch of word) out += CLASSES.get(ch) ?? ch;
  return out;
}

function oneShorter(text) {
  const chars = [...text];
  const out = new Set();
  for (let i = 0; i < chars.length; i++) out.add(chars.slice(0, i).join('') + chars.slice(i + 1).join(''));
  return out;
}

/** The rules, in one place so the evaluation can report them. */
export const RULES = {
  /** Words shorter than this (in letters) are never corrected. */
  minLength: 2,
  /** Up to this many letters, a candidate may be at most `shortMaxCost` away. */
  shortWordLength: 4,
  shortMaxCost: 1,
  longMaxCost: 2,
  /** A short word is only changed through cheap look-alike edits. */
  shortAutoMaxCost: 0.6,
  /** A very short word (2-3 letters) only through a single dot swap. */
  tinyWordLength: 3,
  tinyAutoMaxCost: 0.35,
  /** A correction must be seen at least this many times in the word list. */
  minCount: 3,
  /** The winner must be this much closer than the runner-up… */
  clearCostMargin: 0.25,
  /** …or, as close, this many times more frequent. */
  clearFrequencyRatio: 10,
  /** Suggestions offered for an uncertain word. */
  maxSuggestions: 3,
  /**
   * Automatic changes go only through look-alike letters: at most this
   * cost (two dot swaps). A bigger change is a suggestion, never automatic.
   */
  autoMaxCost: 0.6,
  /**
   * The correction must look this much more like Uyghur than the word OCR
   * gave (letter-trigram log-probability per letter). A correct rare word
   * looks like Uyghur already; an OCR slip usually does not.
   */
  minPlausibilityGain: 0.1,
  /**
   * Except for a very strong winner: one look-alike swap away (cost at most
   * this), seen at least `strongMinCount` times and `strongRatio` times more
   * often than the runner-up. A common word one dot off is then corrected
   * even where the slip happens to look like Uyghur (ناھايىنى → ناھايىتى).
   */
  strongMaxCost: 0.3,
  strongMinCount: 1000,
  strongRatio: 100,
};

/**
 * How Uyghur-like a word looks: the mean log-probability of its letter
 * trigrams (with word edges), learned from the word list, add-one smoothed.
 */
class TrigramModel {
  constructor(words, frequencies) {
    this.counts = new Map();
    this.contexts = new Map();
    this.alphabet = new Set();
    for (const word of words) {
      const weight = 1 + Math.log1p(frequencies.get(word) ?? 0);
      const chars = ['^', '^', ...word, '$'];
      for (let i = 2; i < chars.length; i++) {
        const ctx = chars[i - 2] + chars[i - 1];
        const gram = ctx + chars[i];
        this.alphabet.add(chars[i]);
        this.counts.set(gram, (this.counts.get(gram) ?? 0) + weight);
        this.contexts.set(ctx, (this.contexts.get(ctx) ?? 0) + weight);
      }
    }
  }

  score(word) {
    const chars = ['^', '^', ...word, '$'];
    const v = this.alphabet.size + 1;
    let sum = 0;
    for (let i = 2; i < chars.length; i++) {
      const ctx = chars[i - 2] + chars[i - 1];
      sum += Math.log(((this.counts.get(ctx + chars[i]) ?? 0) + 1) / ((this.contexts.get(ctx) ?? 0) + v));
    }
    return sum / (chars.length - 2);
  }
}

export class Corrector {
  /**
   * @param {object} options
   * @param {string[]} options.words  correct words, most frequent first
   * @param {Map<string, number>} [options.frequencies]  word → count
   * @param {(word: string) => boolean} [options.isKnown]  a word to leave as it is
   *   (by default: in the list). The app adds its personal dictionary and the
   *   morphology of @uyghurcommunity/spell, so inflected forms of known words
   *   are not "corrected".
   * @param {Partial<typeof RULES>} [options.rules]
   */
  constructor({ words, frequencies = new Map(), isKnown, rules = {} }) {
    this.rules = { ...RULES, ...rules };
    this.frequencies = frequencies;
    this.words = new Set(words);
    this.isKnown = isKnown ?? ((word) => this.words.has(word));
    /** @type {Map<string, string|string[]>} skeleton (or one-shorter skeleton) → words */
    this.index = new Map();
    for (const word of this.words) {
      const skel = skeleton(word);
      this.#file(skel, word);
      for (const shorter of oneShorter(skel)) this.#file(shorter, word);
    }
    this.model = new TrigramModel(this.words, frequencies);
    /** @type {Map<string, object>} */
    this.cache = new Map();
  }

  #file(key, word) {
    const there = this.index.get(key);
    if (there === undefined) this.index.set(key, word);
    else if (typeof there === 'string') { if (there !== word) this.index.set(key, [there, word]); }
    else if (there[there.length - 1] !== word) there.push(word);
  }

  #lookup(key, into) {
    const there = this.index.get(key);
    if (there === undefined) return;
    if (typeof there === 'string') into.add(there);
    else for (const word of there) into.add(word);
  }

  count(word) {
    return this.frequencies.get(word) ?? 0;
  }

  /** Known words near `word`, closest first, then most frequent. */
  candidates(word) {
    const length = [...word].length;
    const maxCost = length <= this.rules.shortWordLength ? this.rules.shortMaxCost : this.rules.longMaxCost;
    const skel = skeleton(word);
    const found = new Set();
    this.#lookup(skel, found);
    for (const shorter of oneShorter(skel)) this.#lookup(shorter, found);
    const out = [];
    for (const candidate of found) {
      if (candidate === word) continue;
      const cost = editDistance(word, candidate, maxCost);
      if (cost <= maxCost) out.push({ word: candidate, cost: Math.round(cost * 100) / 100, count: this.count(candidate) });
    }
    out.sort((a, b) => a.cost - b.cost || b.count - a.count || a.word.localeCompare(b.word));
    return out;
  }

  /**
   * What to do with one word.
   * @returns {{action: 'keep'|'correct'|'uncertain', correction?: string, suggestions: string[], cost?: number}}
   */
  decide(word) {
    const cached = this.cache.get(word);
    if (cached) return cached;
    const result = this.#decide(word);
    this.cache.set(word, result);
    return result;
  }

  #decide(word) {
    const r = this.rules;
    if ([...word].length < r.minLength || this.isKnown(word)) return { action: 'keep', suggestions: [] };
    const cands = this.candidates(word);
    if (!cands.length) return { action: 'uncertain', suggestions: [] };
    const [best, second] = cands;
    const short = [...word].length <= r.shortWordLength;
    const clear = !second
      || second.cost - best.cost >= r.clearCostMargin
      || best.count >= r.clearFrequencyRatio * Math.max(1, second.count);
    const strong = best.cost <= r.strongMaxCost
      && best.count >= r.strongMinCount
      && best.count >= r.strongRatio * Math.max(1, second?.count ?? 0);
    const ok = clear
      && best.count >= r.minCount
      && best.cost <= r.autoMaxCost
      && (!short || best.cost <= r.shortAutoMaxCost)
      && ([...word].length > r.tinyWordLength || best.cost <= r.tinyAutoMaxCost)
      && (strong || this.model.score(best.word) - this.model.score(word) >= r.minPlausibilityGain);
    const suggestions = cands.slice(0, r.maxSuggestions).map((c) => c.word);
    return ok
      ? { action: 'correct', correction: best.word, cost: best.cost, suggestions: suggestions.filter((s) => s !== best.word) }
      : { action: 'uncertain', suggestions };
  }

  /**
   * Correct a whole text.
   * @param {string} text  the OCR text
   * @param {{doubtful?: string[]|null}} [options]  doubtful: the words the reader
   *   was not sure of, as it read them. Then only those are changed; any other
   *   word is at most marked, with the correction as the first suggestion.
   * @returns {{text: string, original: string, changes: Array<{start: number, end: number,
   *   original: string, correction: string|null, suggestions: string[], kind: 'corrected'|'uncertain'}>}}
   *   `start`/`end` are offsets in the returned text; `original` is the text before
   *   normalization and correction, always kept.
   */
  correctText(text, { doubtful = null } = {}) {
    const normalized = normalize(text);
    const open = doubtful && new Set(doubtful.flatMap((word) => tokenize(normalize(word)).map((token) => token.text)));
    const changes = [];
    let out = '';
    for (const token of tokenize(normalized)) {
      if (token.type !== 'word') { out += token.text; continue; }
      let decision = this.decide(token.text);
      if (decision.action === 'correct' && open && !open.has(token.text)) {
        decision = { action: 'uncertain', suggestions: [decision.correction, ...decision.suggestions].slice(0, this.rules.maxSuggestions) };
      }
      const start = out.length;
      if (decision.action === 'correct') {
        out += decision.correction;
        changes.push({ start, end: out.length, original: token.text, correction: decision.correction, suggestions: decision.suggestions, kind: 'corrected' });
      } else {
        out += token.text;
        if (decision.action === 'uncertain') {
          changes.push({ start, end: out.length, original: token.text, correction: null, suggestions: decision.suggestions, kind: 'uncertain' });
        }
      }
    }
    return { text: out, original: text, changes };
  }
}
