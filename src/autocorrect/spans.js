/**
 * Where the automatic corrections of a page are in its text now.
 *
 * Changes are recorded with offsets in the corrected text (`autocorrect.text`).
 * The person edits that text afterwards, so the corrected text and the text
 * now are compared word by word (each word is one token, and every other
 * character is a token of its own, so spaces and punctuation still line the
 * words up): a change keeps its mark only if its word is still
 * there as the same whole token, and it moves by exactly what the edits before
 * it added or removed. A change whose word an edit touched is dropped.
 * Comparing whole words matters: letter by letter, new text that starts with
 * the same letters as a corrected word (ئۇنىڭ before ئۇيغۇر) would split that
 * word between two runs and lose its mark. It is never moved to another place where the same
 * word happens to stand: undoing it there would write an OCR error into text
 * that was right.
 */
import { tokenize, WORD_CHAR } from './tokenize.js';

/** Largest number of edits the comparison follows before it keeps only the untouched start and end. */
const MAX_EDITS = 2000;

/**
 * The runs that an edit did not touch: [{from, to, length}], `from` in
 * `before`, `to` in `after`. Works on strings (runs of characters) and on
 * arrays of strings (runs of items, compared with ===).
 */
export function unchangedRuns(before, after) {
  let start = 0;
  const limit = Math.min(before.length, after.length);
  while (start < limit && before[start] === after[start]) start++;
  let end = 0;
  while (end < limit - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  const runs = [];
  if (start) runs.push({ from: 0, to: 0, length: start });
  const a = before.slice(start, before.length - end);
  const b = after.slice(start, after.length - end);
  for (const run of middleRuns(a, b)) runs.push({ from: run.from + start, to: run.to + start, length: run.length });
  if (end) runs.push({ from: before.length - end, to: after.length - end, length: end });
  return runs;
}

/**
 * Myers' diff of the middle part, as runs of equal characters. Past MAX_EDITS
 * it gives none: only the untouched start and end are then trusted.
 */
function middleRuns(a, b) {
  const n = a.length;
  const m = b.length;
  if (!n || !m) return [];
  const max = Math.min(n + m, MAX_EDITS);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b, d, offset);
    }
  }
  return [];
}

function backtrack(trace, a, b, dEnd, offset) {
  const runs = [];
  let x = a.length;
  let y = b.length;
  for (let d = dEnd; d >= 0; d--) {
    const prev = trace[d];
    const k = x - y;
    const down = k === -d || (k !== d && prev[offset + k - 1] < prev[offset + k + 1]);
    const prevK = down ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : prev[offset + prevK];
    const prevY = prevX - prevK;
    const startX = d === 0 ? 0 : down ? prevX : prevX + 1;
    const startY = d === 0 ? 0 : startX - k;
    if (x > startX) runs.push({ from: startX, to: startY, length: x - startX });
    x = d === 0 ? 0 : prevX;
    y = d === 0 ? 0 : prevY;
  }
  return runs.reverse();
}

/** Whole words, and every other character on its own. */
function diffTokens(text) {
  const out = [];
  for (const t of tokenize(text)) {
    if (t.type === 'word') out.push(t);
    else for (let i = t.start; i < t.end; i++) out.push({ type: 'other', text: text[i], start: i, end: i + 1 });
  }
  return out;
}

function isWordAt(text, start, end) {
  return !WORD_CHAR.test(text[start - 1] ?? '') && !WORD_CHAR.test(text[end] ?? '');
}

/**
 * @param {string} text  the page's text now
 * @param {{text: string, changes: Array<{start: number, end: number, original: string, correction: string|null, reverted?: boolean}>}} autocorrect
 * @returns {Array<object>} the changes still visible, with `start`/`end` in `text`, in order
 */
export function autocorrectSpans(text, autocorrect) {
  if (!autocorrect?.changes?.length || !text) return [];
  const base = autocorrect.text ?? text;
  const baseTokens = diffTokens(base);
  const nowTokens = base === text ? baseTokens : diffTokens(text);
  const runs = base === text
    ? [{ from: 0, to: 0, length: baseTokens.length }]
    : unchangedRuns(baseTokens.map((t) => t.text), nowTokens.map((t) => t.text));
  const tokenAt = new Map(baseTokens.map((t, i) => [t.start, i]));
  const out = [];
  for (const [index, change] of autocorrect.changes.entries()) {
    if (change.reverted) continue;
    const i = tokenAt.get(change.start);
    if (i === undefined || baseTokens[i].end !== change.end) continue;
    const run = runs.find((r) => i >= r.from && i < r.from + r.length);
    if (!run) continue;
    const token = nowTokens[run.to + (i - run.from)];
    const { start, end } = token;
    if (text.slice(start, end) !== base.slice(change.start, change.end) || !isWordAt(text, start, end)) continue;
    out.push({ ...change, index, start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}
