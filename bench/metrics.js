/**
 * OCR accuracy metrics.
 *
 * Plain Levenshtein, not the confusion-weighted distance in
 * the edit distance in `@uyghurcommunity/spell`: these numbers are meant to be comparable with
 * the CER/WER figures published for other OCR systems, which all use unit
 * costs. The weighted distance is a ranking heuristic, not a metric.
 */

import { normalize } from '@uyghurcommunity/spell';
import { words as tokenWords } from '@uyghurcommunity/spell';

/** Unit-cost edit distance between two sequences (strings or arrays). */
export function levenshtein(a, b) {
  const n = a.length;
  const m = b.length;
  if (!n) return m;
  if (!m) return n;
  let prev = new Uint32Array(m + 1);
  let curr = new Uint32Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[m];
}

/**
 * Text as compared for scoring: safe normalisation, and all whitespace runs
 * (including line breaks) collapsed to one space. Line breaks are layout, not
 * content — a page that wraps differently is not misrecognised.
 */
export function canonical(text) {
  return normalize(text ?? '').replace(/\s+/g, ' ').trim();
}

/** Word sequence of a text, using the app's own tokenizer. */
export function wordList(text) {
  return tokenWords(canonical(text)).map((t) => t.text);
}

const SAME_LETTER = { 'ی': 'ى', 'ک': 'ك', 'ہ': 'ھ', 'ه': 'ھ' };

/**
 * The words of a text as compared between different OCR tools: without
 * punctuation, stretched joins and invisible characters, and with one code for
 * the letters some keyboards give another. The tools have different habits
 * there, and none of them makes a text wrong.
 */
export function comparedWords(text) {
  return text.normalize('NFKC')
    .replace(/[\p{Cf}ـ]/gu, '')
    .replace(/[یکہه]/g, (c) => SAME_LETTER[c])
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/).filter(Boolean);
}

/** Character error rate: edits per reference character. */
export function cer(reference, hypothesis) {
  const ref = [...canonical(reference)];
  const hyp = [...canonical(hypothesis)];
  return ref.length ? levenshtein(ref, hyp) / ref.length : hyp.length ? 1 : 0;
}

/** Word error rate: word edits per reference word. */
export function wer(reference, hypothesis) {
  const ref = wordList(reference);
  const hyp = wordList(hypothesis);
  return ref.length ? levenshtein(ref, hyp) / ref.length : hyp.length ? 1 : 0;
}

/**
 * Align two word sequences and return the operations.
 *
 * @param {string[]} ref
 * @param {string[]} hyp
 * @returns {Array<{op: 'match'|'sub'|'ins'|'del', ref?: string, hyp?: string, hypIndex?: number}>}
 */
export function alignWords(ref, hyp) {
  const n = ref.length;
  const m = hyp.length;
  const d = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    }
  }

  const ops = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1)) {
      const same = ref[i - 1] === hyp[j - 1];
      ops.push({ op: same ? 'match' : 'sub', ref: ref[i - 1], hyp: hyp[j - 1], hypIndex: j - 1 });
      i--;
      j--;
    } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) {
      ops.push({ op: 'ins', hyp: hyp[j - 1], hypIndex: j - 1 });
      j--;
    } else {
      ops.push({ op: 'del', ref: ref[i - 1] });
      i--;
    }
  }
  return ops.reverse();
}

/**
 * Score the correction engine's suggestions against the truth.
 *
 * For every OCR word aligned one-to-one with a reference word:
 *   - a mismatch is an error the engine should catch;
 *   - a match that the engine flags is a false alarm.
 * For caught errors, records whether the true word is the top suggestion or
 * among the first five. Insertions and deletions (split or merged words) are
 * counted but not scored, because no single-word suggestion can fix them.
 *
 * @param {string} reference
 * @param {string} hypothesis  the OCR text
 * @param {Array<{original: string, suggestions: Array<{text: string}>}>} issues
 *   unknown-word issues from `analyze(hypothesis)`, in text order
 */
export function scoreSuggestions(reference, hypothesis, issues) {
  const hypTokens = tokenWords(canonical(hypothesis)).map((t) => t.text);
  const ops = alignWords(wordList(reference), hypTokens);

  // Issues carry offsets into the original text; match them to word positions
  // by order of occurrence of the (normalised) surface form.
  const flaggedAt = new Map();
  const remaining = issues.map((issue) => ({ word: canonical(issue.original), issue }));
  hypTokens.forEach((word, index) => {
    const k = remaining.findIndex((r) => r.word === word);
    if (k !== -1) {
      flaggedAt.set(index, remaining[k].issue);
      remaining.splice(k, 1);
    }
  });

  const s = { words: 0, errors: 0, splitsOrMerges: 0, flagged: 0, falseAlarms: 0, caught: 0, top1: 0, top5: 0 };
  for (const op of ops) {
    if (op.op === 'ins' || op.op === 'del') {
      s.splitsOrMerges++;
      continue;
    }
    s.words++;
    const issue = flaggedAt.get(op.hypIndex);
    if (issue) s.flagged++;
    if (op.op === 'match') {
      if (issue) s.falseAlarms++;
      continue;
    }
    s.errors++;
    if (!issue) continue;
    s.caught++;
    const texts = issue.suggestions.map((x) => canonical(x.text));
    if (texts[0] === op.ref) s.top1++;
    if (texts.slice(0, 5).includes(op.ref)) s.top5++;
  }
  return s;
}

/** Sum stat objects field by field. */
export function sumStats(list) {
  const out = {};
  for (const item of list) for (const [k, v] of Object.entries(item)) out[k] = (out[k] ?? 0) + v;
  return out;
}
