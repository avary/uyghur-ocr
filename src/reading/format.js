/**
 * "Format for reading": a reading copy of one page's OCR text.
 *
 * OCR gives back the page line by line, exactly as it was typeset: every
 * wrapped line ends in a newline, words split at a line end keep their
 * hyphen, and a page number or a stray mark sits on a line of its own. That
 * is right for the searchable PDF (whose text must sit on the image) and for
 * proofreading, but it reads like a list. This module builds a separate
 * reading copy that joins wrapped lines back into paragraphs where the
 * evidence says they belong together, and leaves everything else alone.
 *
 * What it never does:
 *   - change the original text or the boxes (it returns a new string);
 *   - change a word's spelling, drop a character it cannot account for, or
 *     add one (the only characters it removes are surplus spaces, surplus
 *     blank lines, and a line-end hyphen when the joined word is known);
 *   - reverse or reshape strings for right-to-left display. Text is stored in
 *     logical order and stays that way; the browser lays it out.
 *
 * Evidence, strongest first:
 *   blank lines in the OCR text     a paragraph (or stanza) break
 *   line boxes, when they match     vertical gap, short last line, indented
 *     the text line for line        first line, line height (headings), and
 *                                   which column a line sits in
 *   the text itself                 dialogue dashes, list markers, isolated
 *                                   punctuation, line-end hyphens
 *
 * Every join is a "break" between two neighbouring lines with an id. The UI
 * lets the reader override any break (join it, or keep it as a line break);
 * overrides are applied last, so the reader always has the final say.
 *
 * Pure: no DOM, no network, no randomness. Everything is tested directly.
 */

import { analyzeLayout } from '../ocr/layout';

/** @typedef {'original'|'auto'|'prose'|'poem'} ReadingMode */
export const READING_MODES = /** @type {const} */ (['original', 'auto', 'prose', 'poem']);

/**
 * How two neighbouring lines are joined in the reading copy.
 *   space      one ordinary space: the same paragraph
 *   word       the line-end hyphen is removed and the halves joined: one word
 *   hyphen     joined with the hyphen kept and no space (a hyphenated compound)
 *   line       a line break, as in the original
 *   paragraph  a blank line: a new paragraph or stanza
 * @typedef {'space'|'word'|'hyphen'|'line'|'paragraph'} JoinDecision
 */

/** What the reader can ask for at one break. */
/** @typedef {'join'|'keep'|'join-word'|'join-hyphen'} BreakOverride */

const SEPARATOR = { space: ' ', word: '', hyphen: '', line: '\n', paragraph: '\n\n' };

/**
 * A hyphen-like character ending a line after a letter: a candidate split
 * word. U+00AD is a soft hyphen. OCR often reads the hyphen as detached
 * ("مەك -"), so one space before it is allowed.
 */
const LINE_END_HYPHEN = /(\p{L}\p{M}*)( ?[-\u2010\u2011\u00AD])$/u;
/** A lone bidi mark between spaces: Tesseract emits these as "words" in wide gaps. */
const LONE_BIDI_MARK = /(^|[ \t])[\u200E\u200F\u061C]+(?=[ \t]|$)/g;
/** Tokens that are only stray marks (OCR noise in wide gaps), left in place for review. */
const STRAY_TOKEN = /(?:^|\s)([_~^|`#*•·]+)(?=\s|$)/gu;
/** A dash that opens a speaker's turn (or a list item set with a dash). */
const TURN_DASH = /^[—–―‒-]\s*\S/u;
const LIST_MARKER = /^(?:[•·▪◦●○■□*]\s+|[①-⑳]\s*|(?:\d{1,3}|[٠-٩]{1,3}|[۰-۹]{1,3})[.)]\s+|\(?(?:\d{1,3}|[٠-٩]{1,3}|[۰-۹]{1,3})\)\s+)/u;
/** Sentence-final or clause-final punctuation at a line end, Latin and Arabic script. */
const CLAUSE_END = /[.!?;:…,،؛؟»”"')\]]$/u;
const SENTENCE_END = /[.!?…؟:»”"]$/u;

/**
 * @typedef {object} ReadingLine
 * @property {number} index              position among the page's non-empty text lines
 * @property {string} text               the line with surplus spaces collapsed
 * @property {boolean} blankBefore       the OCR text had a blank line before it
 * @property {{x0:number,y0:number,x1:number,y1:number}|null} bbox
 * @property {Array<{text:string,bbox:object}>} words
 */

/**
 * Split OCR text into lines, and attach line boxes when — and only when —
 * the text still corresponds to the OCR lines one for one. Text the reader
 * has corrected keeps its corrections; the box just says where it sat.
 *
 * @param {string} text
 * @param {Array<{text?: string, bbox?: object, words?: object[]}>} [ocrLines]
 * @returns {{lines: ReadingLine[], geometry: boolean}}
 */
export function buildLines(text, ocrLines) {
  const lines = [];
  let blank = false;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const clean = raw.replace(LONE_BIDI_MARK, '$1').replace(/[ \t]+/g, ' ').trim();
    if (!clean) {
      if (lines.length) blank = true;
      continue;
    }
    lines.push({ index: lines.length, text: clean, blankBefore: blank, bbox: null, words: [] });
    blank = false;
  }

  const boxed = (ocrLines ?? []).filter((line) => lineTextOf(line));
  const geometry = boxed.length > 0
    && boxed.length === lines.length
    && boxed.every((line) => usable(line.bbox));
  if (geometry) {
    boxed.forEach((line, i) => {
      lines[i].bbox = normal(line.bbox);
      lines[i].words = (line.words ?? []).filter((w) => usable(w.bbox));
    });
  }
  return { lines, geometry };
}

/**
 * @typedef {object} ReadingBreak
 * @property {string} id                 stable across modes: `${from}>${to}` by original line index
 * @property {number} from
 * @property {number} to
 * @property {JoinDecision} decision     what the reading copy does
 * @property {JoinDecision} suggested    what the formatter chose before any override
 * @property {'line'|'paragraph'} original  what the OCR text had
 * @property {string} reason             short machine-readable cause
 * @property {boolean} hyphen            the first line ends in a hyphen after a letter
 * @property {boolean} overridden
 *
 * @typedef {object} ReviewItem
 * @property {'split-word'|'isolated'|'unsure-block'|'columns-unsure'|'columns'|'no-layout'} kind
 * @property {string} [breakId]
 * @property {number[]} [lines]          original line indexes concerned
 * @property {string} [text]
 *
 * @typedef {object} ReadingResult
 * @property {ReadingMode} mode
 * @property {string} text               the reading copy
 * @property {Array<{type:'line', index:number, text:string, droppedHyphen?:string}|({type:'break'} & ReadingBreak)>} pieces
 * @property {ReadingBreak[]} breaks
 * @property {ReviewItem[]} review
 * @property {boolean} geometry          line boxes were used
 * @property {number} columns            columns read in script order (1 when not reordered)
 * @property {'rtl'|'ltr'} direction
 * @property {boolean} changed           the reading copy differs from the original text
 */

/**
 * Build the reading copy of one page.
 *
 * @param {object} input
 * @param {string} input.text                     the page's current OCR text
 * @param {object[]} [input.ocrLines]             the OCR result's lines (boxes)
 * @param {ReadingMode} input.mode
 * @param {'rtl'|'ltr'} [input.direction]         script direction of the page image
 * @param {Record<string, BreakOverride>} [input.overrides]
 * @param {(word: string) => boolean} [input.isWord]  known-word check for hyphen joins
 * @returns {ReadingResult}
 */
export function formatForReading({
  text, ocrLines, mode, direction = 'rtl', overrides = {}, isWord,
}) {
  const source = String(text ?? '');
  if (mode === 'original' || !READING_MODES.includes(mode)) {
    return {
      mode: 'original', text: source, pieces: [], breaks: [], review: [], geometry: false, columns: 1, direction, changed: false,
    };
  }

  const built = buildLines(source, ocrLines);
  const review = [];
  let { lines } = built;
  let columns = 1;
  let unsureLayout = false;

  // ── Reading order: only change it when the columns are unmistakable. ─────
  if (built.geometry) {
    const ordered = orderColumns(lines, direction);
    if (ordered.status === 'reordered') {
      lines = ordered.lines;
      columns = ordered.columns;
      review.push({ kind: 'columns', text: String(columns) });
    } else if (ordered.status === 'unsure') {
      review.push({ kind: 'columns-unsure' });
      unsureLayout = true;
    }
  } else if (mode === 'auto') {
    review.push({ kind: 'no-layout' });
  }

  const page = built.geometry ? measure(lines, direction) : null;
  const info = lines.map((line, k) => classifyLine(line, k, page));

  // Auto decides per block whether it is prose, verse, or unclear.
  const blockKind = mode === 'auto' && page && !unsureLayout ? classifyBlocks(lines, info, page) : null;
  if (blockKind) {
    let start = -1;
    for (let k = 0; k <= lines.length; k++) {
      const unsure = k < lines.length && blockKind[k] === 'unsure';
      if (unsure && start === -1) start = k;
      if (!unsure && start !== -1) {
        if (k - start >= 2) review.push({ kind: 'unsure-block', lines: lines.slice(start, k).map((l) => l.index) });
        start = -1;
      }
    }
  }

  for (let k = 0; k < lines.length; k++) {
    if (info[k].isolated) {
      review.push({ kind: 'isolated', lines: [lines[k].index], text: lines[k].text });
      continue;
    }
    for (const match of lines[k].text.matchAll(STRAY_TOKEN)) {
      review.push({ kind: 'stray-mark', lines: [lines[k].index], text: match[1] });
    }
  }

  // ── Decide every break. ──────────────────────────────────────────────────
  const breaks = [];
  for (let k = 1; k < lines.length; k++) {
    const a = lines[k - 1];
    const b = lines[k];
    const original = b.blankBefore ? 'paragraph' : 'line';
    const id = `${a.index}>${b.index}`;
    const hyphen = LINE_END_HYPHEN.test(a.text) && /^\p{L}/u.test(b.text);

    let suggested;
    let reason;
    if (mode === 'poem') {
      [suggested, reason] = poemBreak(k, lines, info, page);
    } else if (mode === 'prose') {
      [suggested, reason] = proseBreak(k, lines, info, page, isWord);
    } else if (!page || unsureLayout) {
      // Auto without boxes, or with a layout it cannot read with confidence
      // (side-by-side verse, a table, columns that do not fill): nothing changes.
      [suggested, reason] = [original, page ? 'unsure-layout' : 'no-layout'];
    } else {
      const kindA = blockKind[k - 1];
      const kindB = blockKind[k];
      if (kindA !== kindB || info[k].hardBefore) {
        [suggested, reason] = hardBreak(k, lines, info, page);
      } else if (kindA === 'prose') {
        [suggested, reason] = proseBreak(k, lines, info, page, isWord);
      } else if (kindA === 'verse') {
        [suggested, reason] = poemBreak(k, lines, info, page);
      } else {
        [suggested, reason] = [original, 'unsure'];
      }
    }

    // A split word the formatter could not confirm stays split, for review.
    if (hyphen && reason === 'split-unsure') review.push({ kind: 'split-word', breakId: id, lines: [a.index, b.index], text: `${a.text.split(' ').pop()} ${b.text.split(' ')[0]}` });

    const decision = applyOverride(overrides[id], { suggested, original, hyphen });
    breaks.push({
      id, from: a.index, to: b.index, decision, suggested, original, reason, hyphen, overridden: decision !== suggested,
    });
  }

  // ── Assemble. ────────────────────────────────────────────────────────────
  const pieces = [];
  lines.forEach((line, k) => {
    const next = breaks[k];
    let lineText = line.text;
    let droppedHyphen;
    if (next?.decision === 'word') {
      droppedHyphen = lineText.match(LINE_END_HYPHEN)[2];
      lineText = lineText.slice(0, -droppedHyphen.length);
    }
    pieces.push({ type: 'line', index: line.index, text: lineText, ...(droppedHyphen ? { droppedHyphen } : {}) });
    if (next) pieces.push({ type: 'break', ...next });
  });

  const out = pieces.map((p) => (p.type === 'line' ? p.text : SEPARATOR[p.decision])).join('');
  return {
    mode, text: out, pieces, breaks, review, geometry: built.geometry, columns, direction, changed: out !== source,
  };
}

/** The reading copy with any overrides, as plain text. Convenience for exports. */
export function readingText(input) {
  return formatForReading(input).text;
}

/**
 * Next override for a break when the reader activates its toggle. Plain
 * breaks flip between joined and kept; a hyphenated line end cycles through
 * the three readings it can have.
 *
 * @param {ReadingBreak} brk
 * @returns {BreakOverride}
 */
export function nextOverride(brk) {
  if (brk.hyphen) {
    if (brk.decision === 'word') return 'join-hyphen';
    if (brk.decision === 'hyphen') return 'keep';
    return 'join-word';
  }
  return brk.decision === 'space' ? 'keep' : 'join';
}

// ─── Break rules ──────────────────────────────────────────────────────────────

function applyOverride(override, { suggested, original, hyphen }) {
  switch (override) {
    case 'keep': return original;
    case 'join': return hyphen ? 'word' : 'space';
    case 'join-word': return hyphen ? 'word' : 'space';
    case 'join-hyphen': return hyphen ? 'hyphen' : 'space';
    default: return suggested;
  }
}

/** Article / Story: join wrapped lines unless something says the paragraph ends. */
function proseBreak(k, lines, info, page, isWord) {
  const a = lines[k - 1];
  const b = lines[k];
  const original = b.blankBefore ? 'paragraph' : 'line';
  // Stray marks and page numbers keep their own line, exactly where they were.
  if (info[k - 1].isolated || info[k].isolated) return [original, 'isolated'];
  if (info[k - 1].heading || info[k].heading) return ['paragraph', 'heading'];
  if (info[k].turn) return ['paragraph', 'dialogue'];
  if (info[k].item) return ['paragraph', 'list'];
  // OCR engines also insert blank lines of their own. With boxes, one is
  // ignored only when the page plainly continues: no extra space, the line
  // before runs to the edge and stops mid-sentence, the next is not indented.
  if (b.blankBefore && !(page && page.midParagraph(k) && !SENTENCE_END.test(a.text))) return ['paragraph', 'blank-line'];
  if (page) {
    const cause = page.paragraphCause(k);
    if (cause) return ['paragraph', cause];
  }
  if (LINE_END_HYPHEN.test(a.text) && /^\p{L}/u.test(b.text)) {
    return splitWord(a.text, b.text, isWord) ? ['word', 'split-word'] : ['line', 'split-unsure'];
  }
  return ['space', b.blankBefore ? 'ocr-blank-line' : page ? 'wrapped' : 'same-paragraph'];
}

/** Poem: every line stays a line; a blank line or a wide gap is a stanza. */
function poemBreak(k, lines, info, page) {
  const b = lines[k];
  if (info[k - 1].heading) return ['paragraph', 'heading'];
  if (page && page.region[k] !== page.region[k - 1]) return ['paragraph', 'column'];
  if (page && page.gap(k) > page.stanzaGap) return ['paragraph', 'gap'];
  // With boxes, the space on the page decides what is a stanza; a blank line
  // the OCR engine added between evenly spaced lines is not one.
  if (b.blankBefore) return page ? ['line', 'ocr-blank-line'] : ['paragraph', 'blank-line'];
  return ['line', 'verse'];
}

/** Between Auto blocks of different kinds. */
function hardBreak(k, lines, info, page) {
  const b = lines[k];
  const original = b.blankBefore ? 'paragraph' : 'line';
  if (info[k - 1].isolated || info[k].isolated) return [original, 'isolated'];
  if (info[k - 1].heading || info[k].heading) return ['paragraph', 'heading'];
  if (b.blankBefore) return ['paragraph', 'blank-line'];
  if (page.region[k] !== page.region[k - 1]) return ['paragraph', 'column'];
  if (page.gap(k) > page.stanzaGap) return ['paragraph', 'gap'];
  return [original, 'block-edge'];
}

/**
 * Whether a line-end hyphen splits one word, on strong evidence only.
 *
 * A soft hyphen (U+00AD) is a typesetter's discretionary break, so it always
 * qualifies. Otherwise the joined form must be a known word, and the two
 * halves must not both be words in their own right — in Uyghur, a hyphen
 * between two words is usually a compound (ئاتا-ئانا) and must stay.
 */
export function splitWord(lineA, lineB, isWord) {
  const match = lineA.match(LINE_END_HYPHEN);
  if (!match) return false;
  if (match[2].trim() === '\u00AD') return true;
  if (typeof isWord !== 'function') return false;
  const tail = lineA.slice(0, -match[2].length).split(/\s+/).pop().replace(/^[^\p{L}\p{M}]+/u, '');
  const head = lineB.split(/\s+/)[0].replace(/[^\p{L}\p{M}]+$/u, '');
  if (!tail || !head || !/^[\p{L}\p{M}]+$/u.test(tail) || !/^[\p{L}\p{M}]+$/u.test(head)) return false;
  const safe = (word) => {
    try { return Boolean(isWord(word)); } catch { return false; }
  };
  if (!safe(tail + head)) return false;
  return !(safe(tail) && safe(head));
}

// ─── Line classification ──────────────────────────────────────────────────────

function classifyLine(line, k, page) {
  const t = line.text;
  // Only punctuation, symbols and digits: a page number, an ornament, a stray mark.
  const isolated = /^[\p{P}\p{S}\p{N}\s]+$/u.test(t) && t.replace(/\s/g, '').length <= 8;
  const turn = !isolated && TURN_DASH.test(t);
  const item = !isolated && !turn && LIST_MARKER.test(t);
  const heading = Boolean(page && !isolated && page.isHeading(k));
  return { isolated, turn, item, heading, hardBefore: false };
}

/**
 * Auto: split the page into blocks at hard boundaries, then call each block
 * prose, verse or unsure. A block is prose only when its wrapped lines run
 * to the column edge (justified text) and mostly break mid-sentence — what wrapped,
 * justified text looks like. Verse needs mostly short lines. Anything in
 * between is unsure and keeps its original lines: flattening a poem into
 * prose is the one mistake this must not make.
 */
function classifyBlocks(lines, info, page) {
  const n = lines.length;
  const blockOf = new Array(n).fill(0);
  for (let k = 1; k < n; k++) {
    // A blank line from the OCR text counts only where the page shows space.
    const hard = (lines[k].blankBefore && !page.midParagraph(k) && page.gap(k) > page.leading + 0.25 * page.H)
      || info[k].isolated || info[k - 1].isolated
      || info[k].heading || info[k - 1].heading
      || page.region[k] !== page.region[k - 1]
      || page.gap(k) > page.stanzaGap;
    info[k].hardBefore = hard;
    blockOf[k] = blockOf[k - 1] + (hard ? 1 : 0);
  }

  const groups = new Map();
  blockOf.forEach((b, k) => {
    if (!groups.has(b)) groups.set(b, []);
    groups.get(b).push(k);
  });

  const kindOf = new Map();
  for (const [b, members] of groups) {
    const body = members.filter((k) => !info[k].isolated && !info[k].heading);
    if (body.length < 3) continue;
    // Lines that end before something that legitimately starts a new line —
    // a dialogue turn or a list item — say nothing about wrapping.
    const ends = body.slice(0, -1).filter((k, i) => !info[body[i + 1]].turn && !info[body[i + 1]].item);
    // Of those, the ones geometry gives no reason to end: wrapped, if prose.
    const wrapped = ends.filter((k) => !page.paragraphCause(body[body.indexOf(k) + 1]));
    // Justified prose reaches both edges of its column: the end edge on every
    // wrapped line, the start edge on every one that does not open a paragraph.
    const reachEnd = wrapped.filter((k) => page.shortfall(k) <= page.edgeTolerance).length;
    const continuing = wrapped.filter((k) => body.indexOf(k) > 0 && !page.paragraphCause(k)
      && !info[k].turn && !info[k].item);
    const reachStart = continuing.filter((k) => page.indent(k) <= page.edgeTolerance).length;
    const punctuated = wrapped.filter((k) => CLAUSE_END.test(lines[k].text)).length;
    const short = body.filter((k) => page.fill(k) < 0.8).length;
    const centred = body.filter((k) => page.centred(k)).length;
    // Lines set in from both edges by the same amount: centred verse, even
    // when the widths are too close for `centred` to notice.
    const symmetric = body.filter((k) => page.symmetric(k)).length;
    // A column of prose carries several words a line; verse lines are short.
    const wordsPerLine = median(wrapped.map((k) => lines[k].text.split(' ').length));

    const prose = wrapped.length >= 2
      // Dialogue makes for many short paragraphs, so a third is enough here;
      // the edge tests below are what keep verse out.
      && wrapped.length >= ends.length / 3
      && reachEnd / wrapped.length >= 0.8
      && (!continuing.length || reachStart / continuing.length >= 0.8)
      && punctuated / wrapped.length < 0.5
      && centred < body.length / 2
      && symmetric < body.length / 2
      && wordsPerLine >= 5;
    if (prose) kindOf.set(b, 'prose');
    else if (short / body.length >= 0.6 || centred / body.length >= 0.6) kindOf.set(b, 'verse');
    else kindOf.set(b, 'unsure');
  }

  // Blocks too small to judge follow the page when the page is of one mind.
  const decided = new Set(kindOf.values());
  const pageKind = decided.size === 1 ? [...decided][0] : 'unsure';
  return blockOf.map((b) => kindOf.get(b) ?? pageKind);
}

// ─── Geometry ─────────────────────────────────────────────────────────────────

/**
 * Column reading order, only when the columns are clear: at least two, each
 * with three or more lines of prose that fill the column. Side-by-side verse
 * (a couplet per row) also leaves a gutter, but its half-lines do not fill
 * their "column", so it is reported as unsure and keeps its order.
 */
function orderColumns(lines, direction) {
  const input = lines.map((line) => ({ text: line.text, bbox: line.bbox, ref: line }));
  const layout = analyzeLayout(input, { direction });
  if (layout.columns < 2) return { status: 'single', lines };

  // Group the reordered lines back into columns, by where each sits.
  const boxes = lines.map((l) => l.bbox);
  const left = Math.min(...boxes.map((b) => b.x0));
  const right = Math.max(...boxes.map((b) => b.x1));
  const spanner = (b) => (b.x1 - b.x0) > (right - left) * 0.6;
  const narrow = lines.filter((l) => !spanner(l.bbox));
  const H = median(boxes.map((b) => b.y1 - b.y0)) || 1;
  const clusters = [];
  for (const line of [...narrow].sort((p, q) => p.bbox.x0 - q.bbox.x0)) {
    const c = clusters.find((cl) => Math.min(cl.x1, line.bbox.x1) - Math.max(cl.x0, line.bbox.x0) > -H);
    if (c) {
      c.x0 = Math.min(c.x0, line.bbox.x0);
      c.x1 = Math.max(c.x1, line.bbox.x1);
      c.lines.push(line);
    } else {
      clusters.push({ x0: line.bbox.x0, x1: line.bbox.x1, lines: [line] });
    }
  }
  const clear = clusters.length >= 2 && clusters.every((c) => {
    if (c.lines.length < 3) return false;
    const w = c.x1 - c.x0;
    const fills = c.lines.map((l) => (l.bbox.x1 - l.bbox.x0) / w).sort((p, q) => p - q);
    return median(fills) >= 0.8;
  });
  if (!clear) return { status: 'unsure', lines };

  const reordered = layout.lines.map((l) => l.ref);
  const same = reordered.every((l, i) => l === lines[i]);
  return { status: same ? 'single' : 'reordered', lines: reordered, columns: layout.columns };
}

/** Page measurements shared by the rules, all relative to the page's own line height. */
function measure(lines, direction) {
  const boxes = lines.map((l) => l.bbox);
  const H = median(boxes.map((b) => b.y1 - b.y0)) || 1;
  const n = lines.length;

  // Regions: runs of lines that keep moving down and overlap horizontally.
  const region = new Array(n).fill(0);
  for (let k = 1; k < n; k++) {
    const a = boxes[k - 1];
    const b = boxes[k];
    const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const jumped = b.y0 < a.y0 - 0.5 * H || overlap < 0.3 * Math.min(a.x1 - a.x0, b.x1 - b.x0);
    region[k] = region[k - 1] + (jumped ? 1 : 0);
  }
  const extent = new Map();
  boxes.forEach((box, k) => {
    const e = extent.get(region[k]) ?? { left: Infinity, right: -Infinity };
    e.left = Math.min(e.left, box.x0);
    e.right = Math.max(e.right, box.x1);
    extent.set(region[k], e);
  });

  const gaps = [];
  for (let k = 1; k < n; k++) if (region[k] === region[k - 1]) gaps.push(boxes[k].y0 - boxes[k - 1].y1);
  const leading = Math.max(0, median(gaps.filter((g) => g >= 0)));

  const width = (k) => {
    const e = extent.get(region[k]);
    return Math.max(1, e.right - e.left);
  };
  const shortfall = (k) => {
    const e = extent.get(region[k]);
    return direction === 'rtl' ? boxes[k].x0 - e.left : e.right - boxes[k].x1;
  };
  const indent = (k) => {
    const e = extent.get(region[k]);
    return direction === 'rtl' ? e.right - boxes[k].x1 : boxes[k].x0 - e.left;
  };
  const gap = (k) => boxes[k].y0 - boxes[k - 1].y1;
  const fill = (k) => (boxes[k].x1 - boxes[k].x0) / width(k);
  const centred = (k) => {
    const e = extent.get(region[k]);
    const l = boxes[k].x0 - e.left;
    const r = e.right - boxes[k].x1;
    return l > 0.08 * width(k) && r > 0.08 * width(k) && Math.abs(l - r) < 0.25 * Math.max(l, r);
  };

  const symmetric = (k) => {
    const e = extent.get(region[k]);
    const l = boxes[k].x0 - e.left;
    const r = e.right - boxes[k].x1;
    return l > 0.1 * H && r > 0.1 * H && Math.abs(l - r) <= 0.25 * Math.max(l, r) + 1;
  };

  const wordHeight = (k) => {
    const hs = lines[k].words.map((w) => normal(w.bbox)).map((b) => b.y1 - b.y0).filter((h) => h > 0);
    return hs.length ? median(hs) : boxes[k].y1 - boxes[k].y0;
  };
  const typicalWord = median(lines.map((_, k) => wordHeight(k))) || H;
  // A full-width line is body text even when one tall glyph inflates its box.
  const isHeading = (k) => (fill(k) < 0.85 || centred(k))
    && (boxes[k].y1 - boxes[k].y0) >= 1.3 * H
    && wordHeight(k) >= 1.25 * typicalWord
    && lines[k].text.split(/\s+/).length <= 12;

  const paragraphGap = leading + 0.5 * H;
  /** Why line k starts a new paragraph, from geometry alone, or null. */
  const paragraphCause = (k) => {
    if (k === 0) return null;
    if (region[k] !== region[k - 1]) return 'column';
    if (gap(k) > paragraphGap) return 'gap';
    if (shortfall(k - 1) > 0.15 * width(k - 1) && SENTENCE_END.test(lines[k - 1].text)) return 'short-line';
    if (shortfall(k - 1) > 0.3 * width(k - 1)) return 'short-line';
    if (indent(k) > Math.max(1.5 * H, 0.04 * width(k))) return 'indent';
    return null;
  };
  return {
    H, leading, region, gap, fill, centred, symmetric, isHeading, paragraphCause, shortfall, indent,
    stanzaGap: paragraphGap,
    // How far from a column edge a line may stop and still count as reaching it.
    edgeTolerance: 0.35 * H,
    /** No geometric sign of a paragraph break before line k. */
    midParagraph: (k) => k > 0 && region[k] === region[k - 1] && gap(k) <= paragraphGap
      && shortfall(k - 1) <= 0.35 * H && indent(k) <= 0.35 * H,
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function lineTextOf(line) {
  if (!line) return '';
  if (typeof line.text === 'string' && line.text.trim()) return line.text.trim();
  return (line.words ?? []).map((w) => w.text).filter(Boolean).join(' ').trim();
}

function usable(b) {
  return Boolean(b) && [b.x0, b.y0, b.x1, b.y1].every(Number.isFinite) && b.x1 !== b.x0 && b.y1 !== b.y0;
}

function normal(b) {
  return { x0: Math.min(b.x0, b.x1), y0: Math.min(b.y0, b.y1), x1: Math.max(b.x0, b.x1), y1: Math.max(b.y0, b.y1) };
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
