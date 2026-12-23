/**
 * Editable document model built from an OCR result.
 *
 * The engine's result is a snapshot: text plus geometry, as recognised. Once
 * the user starts correcting words by clicking boxes, there has to be a single
 * structure that holds both the current text of every word and where that word
 * sits in the image, and that survives edits. This is it.
 *
 * Everything here is pure and immutable — an edit returns a new document. That
 * makes undo trivial for the caller and keeps React re-rendering predictable.
 *
 * A note on right-to-left text: word order within a line is a property of the
 * text, not of the geometry. Tesseract emits words in reading order (rightmost
 * first for Uyghur), and this model preserves that order rather than re-sorting
 * by x-coordinate. Sorting by coordinate would silently reverse every Uyghur
 * line.
 */

import { boundingBox, hasGeometry } from './geometry';

/**
 * @typedef {object} DocWord
 * @property {string} id
 * @property {string} text          current text, possibly edited
 * @property {string} originalText  as recognised, for reverting and for diffing
 * @property {number} confidence
 * @property {import('./geometry').Box} bbox
 * @property {boolean} edited
 * @property {import('./types').OcrCell} [cell]  if it stands in a table
 *
 * @typedef {object} DocLine
 * @property {string} id
 * @property {DocWord[]} words
 * @property {import('./geometry').Box} bbox
 * @property {number} confidence
 *
 * @typedef {object} OcrDocument
 * @property {DocLine[]} lines
 * @property {{width: number, height: number}} imageSize
 * @property {boolean} hasGeometry   false when the source had no usable boxes
 */

/**
 * Build a document from an OCR result.
 *
 * @param {import('./types').OcrResult} result
 * @returns {OcrDocument}
 */
export function fromResult(result) {
  const lines = (result?.lines ?? []).map((line, lineIndex) => {
    const words = (line.words ?? []).map((word, wordIndex) => ({
      id: `w${lineIndex}-${wordIndex}`,
      text: word.text,
      originalText: word.text,
      confidence: word.confidence ?? 0,
      bbox: word.bbox ?? { x0: 0, y0: 0, x1: 0, y1: 0 },
      edited: false,
      ...(word.cell && { cell: word.cell }),
    }));

    return {
      id: `l${lineIndex}`,
      words,
      // Fall back to the union of the word boxes when the line box is missing.
      bbox: line.bbox && hasGeometry(line.bbox)
        ? line.bbox
        : (boundingBox(words.map((w) => w.bbox)) ?? { x0: 0, y0: 0, x1: 0, y1: 0 }),
      confidence: line.confidence ?? 0,
    };
  });

  return {
    lines,
    imageSize: result?.imageSize ?? { width: 0, height: 0 },
    hasGeometry: lines.some((line) => line.words.some((word) => hasGeometry(word.bbox))),
  };
}

/**
 * Render the document back to plain text.
 *
 * Words within a line are joined with a single space in their existing order,
 * and lines with a newline. This does not attempt to reproduce Tesseract's own
 * paragraph spacing — the caller decides when to swap this text in, precisely
 * because it is a regeneration rather than the original string.
 *
 * @param {OcrDocument} doc
 * @returns {string}
 */
export function toText(doc) {
  return (doc?.lines ?? [])
    .map((line) => line.words.map((word) => word.text).filter(Boolean).join(' '))
    .filter((line) => line.length > 0)
    .join('\n');
}

/**
 * Replace the text of one word.
 *
 * @param {OcrDocument} doc
 * @param {string} wordId
 * @param {string} text
 * @returns {OcrDocument} a new document; the original is untouched
 */
export function updateWord(doc, wordId, text) {
  return mapWords(doc, (word) => (
    word.id === wordId
      ? { ...word, text, edited: text !== word.originalText }
      : word
  ));
}

/**
 * Restore one word to what was recognised.
 * @param {OcrDocument} doc
 * @param {string} wordId
 * @returns {OcrDocument}
 */
export function revertWord(doc, wordId) {
  return mapWords(doc, (word) => (
    word.id === wordId
      ? { ...word, text: word.originalText, edited: false }
      : word
  ));
}

/** Restore every word. */
export function revertAll(doc) {
  return mapWords(doc, (word) => ({ ...word, text: word.originalText, edited: false }));
}

/**
 * Find a word by id.
 * @param {OcrDocument} doc
 * @param {string} wordId
 * @returns {{word: DocWord, line: DocLine} | null}
 */
export function findWord(doc, wordId) {
  for (const line of doc?.lines ?? []) {
    const word = line.words.find((w) => w.id === wordId);
    if (word) return { word, line };
  }
  return null;
}

/**
 * The word whose box contains a point in image space.
 *
 * When boxes overlap — which happens on tightly-set or skewed lines — the
 * smallest match wins, since that is the one the user was aiming at.
 *
 * @param {OcrDocument} doc
 * @param {{x: number, y: number}} point
 * @param {number} [padding] hit-area padding in image pixels
 * @returns {DocWord | null}
 */
export function wordAt(doc, point, padding = 0) {
  let best = null;
  let bestArea = Infinity;

  for (const line of doc?.lines ?? []) {
    for (const word of line.words) {
      if (!hasGeometry(word.bbox)) continue;
      if (!containsPoint(word.bbox, point, padding)) continue;
      const area = areaOf(word.bbox);
      if (area < bestArea) {
        best = word;
        bestArea = area;
      }
    }
  }
  return best;
}

/**
 * Words at or below a confidence threshold, in reading order.
 *
 * This is what makes the overlay worth opening: it turns "somewhere in this
 * page the OCR is wrong" into a short list of places to look.
 *
 * @param {OcrDocument} doc
 * @param {number} [threshold]
 * @returns {DocWord[]}
 */
export function lowConfidenceWords(doc, threshold = 70) {
  const found = [];
  for (const line of doc?.lines ?? []) {
    for (const word of line.words) {
      if (word.confidence < threshold) found.push(word);
    }
  }
  return found;
}

/**
 * Flat list of every word, in reading order.
 * @param {OcrDocument} doc
 * @returns {DocWord[]}
 */
export function allWords(doc) {
  return (doc?.lines ?? []).flatMap((line) => line.words);
}

/**
 * Summary counts for the editor header.
 * @param {OcrDocument} doc
 * @returns {{words: number, edited: number, lowConfidence: number}}
 */
export function stats(doc, threshold = 70) {
  const words = allWords(doc);
  return {
    words: words.length,
    edited: words.filter((word) => word.edited).length,
    lowConfidence: words.filter((word) => word.confidence < threshold).length,
  };
}

/**
 * The word that follows `wordId` in reading order, wrapping at the end.
 * Lets the user tab through a page without returning to the mouse.
 *
 * @param {OcrDocument} doc
 * @param {string} wordId
 * @param {{onlyLowConfidence?: boolean, threshold?: number, direction?: 1|-1}} [options]
 * @returns {DocWord | null}
 */
export function nextWord(doc, wordId, { onlyLowConfidence = false, threshold = 70, direction = 1 } = {}) {
  const pool = onlyLowConfidence ? lowConfidenceWords(doc, threshold) : allWords(doc);
  if (!pool.length) return null;

  const index = pool.findIndex((word) => word.id === wordId);
  if (index === -1) return pool[0];

  // Wrap, so stepping past the last word returns to the first.
  const next = (index + direction + pool.length) % pool.length;
  return pool[next];
}

/** @private */
function mapWords(doc, fn) {
  return {
    ...doc,
    lines: (doc?.lines ?? []).map((line) => ({
      ...line,
      words: line.words.map(fn),
    })),
  };
}

/** @private — inlined rather than imported to keep this module free of cycles. */
function containsPoint(box, point, padding) {
  const x0 = Math.min(box.x0, box.x1) - padding;
  const x1 = Math.max(box.x0, box.x1) + padding;
  const y0 = Math.min(box.y0, box.y1) - padding;
  const y1 = Math.max(box.y0, box.y1) + padding;
  return point.x >= x0 && point.x <= x1 && point.y >= y0 && point.y <= y1;
}

/** @private */
function areaOf(box) {
  return Math.abs(box.x1 - box.x0) * Math.abs(box.y1 - box.y0);
}

/**
 * Bring the document's words into line with text the user has since edited.
 *
 * Exports that need geometry — the searchable PDF, the training-data ZIP — are
 * built from the document, but the user's corrections often happen in the text
 * box rather than in the box editor. This carries those corrections back onto
 * the boxes wherever the correspondence is unambiguous:
 *
 *   - Same number of lines, same number of words in a line: word by word.
 *   - Same number of lines, different word count: the line's text replaces the
 *     line as a single span over the line box. Search still lands on the right
 *     line; it just cannot land on the right word. In a table there is one such
 *     span for each cell.
 *   - Same total number of words, lines re-broken: word by word in order.
 *   - Anything else: the recognised words stand. Wrong placement is worse than
 *     slightly stale text.
 *
 * @param {OcrDocument} doc
 * @param {string} text
 * @returns {OcrDocument}
 */
export function alignText(doc, text) {
  if (!doc?.lines?.length || typeof text !== 'string') return doc;
  if (text === toText(doc)) return doc;

  const docLines = doc.lines.filter((line) => line.words.length > 0);
  const textLines = text.split('\n').map((line) => line.trim()).filter(Boolean);

  if (textLines.length === docLines.length) {
    const replaced = new Map();
    docLines.forEach((line, index) => {
      const tokens = textLines[index].split(/\s+/);
      if (tokens.length === line.words.length) {
        replaced.set(line.id, line.words.map((word, i) => withWordText(word, tokens[i])));
      } else {
        replaced.set(line.id, wordsByCell(line, tokens).map(({ cell, words, text: own }, i) => ({
          id: `${line.id}-span${i || ''}`,
          text: own,
          originalText: words.map((w) => w.originalText).join(' '),
          confidence: line.confidence,
          bbox: cell ? boundingBox(words.map((w) => w.bbox)) : line.bbox,
          edited: own !== words.map((w) => w.originalText).join(' '),
          ...(cell && { cell }),
        })));
      }
    });
    return {
      ...doc,
      lines: doc.lines.map((line) => (replaced.has(line.id) ? { ...line, words: replaced.get(line.id) } : line)),
    };
  }

  const tokens = text.split(/\s+/).filter(Boolean);
  const words = allWords(doc);
  if (tokens.length === words.length) {
    let cursor = 0;
    return mapWords(doc, (word) => withWordText(word, tokens[cursor++]));
  }

  return doc;
}

/**
 * Which of the new words of a line stand in which cell of a table? Those before and
 * after the change are where they were. What is new stands where the old words were,
 * or, if there were none, in the cell before.
 * @returns {Array<{cell: object|undefined, words: DocWord[], text: string}>}  one, where there is no table
 * @private
 */
function wordsByCell(line, tokens) {
  const { words } = line;
  if (!words.some((word) => word.cell)) return [{ cell: undefined, words, text: tokens.join(' ') }];
  const same = (i, j) => tokens[i] !== undefined && tokens[i] === words[j]?.text;
  let start = 0;
  while (same(start, start)) start += 1;
  let end = 0;
  while (end < Math.min(tokens.length, words.length) - start && same(tokens.length - 1 - end, words.length - 1 - end)) end += 1;
  const place = words.length - end > start ? start : Math.max(0, start - 1);

  const cells = [];
  words.forEach((word, i) => {
    const last = cells[cells.length - 1];
    const isSame = last && last.cell?.row === word.cell?.row && last.cell?.column === word.cell?.column;
    const cell = isSame ? last : { cell: word.cell, words: [], tokens: [] };
    if (!isSame) cells.push(cell);
    cell.words.push(word);
    if (i < start || i >= words.length - end) cell.tokens.push(word.text);
    if (i === place) cell.tokens.push(...tokens.slice(start, tokens.length - end));
  });
  return cells.filter((one) => one.tokens.length).map(({ cell, words: own, tokens: some }) => ({ cell, words: own, text: some.join(' ') }));
}

/**
 * Each line as one text span with its box, in reading order — the unit the
 * training-data export works in.
 *
 * @param {OcrDocument} doc
 * @returns {Array<{id: string, text: string, bbox: import('./geometry').Box}>}
 */
export function lineSpans(doc) {
  return (doc?.lines ?? [])
    .map((line) => ({
      id: line.id,
      text: line.words.map((word) => word.text).filter(Boolean).join(' ').trim(),
      bbox: line.bbox,
    }))
    .filter((span) => span.text && hasGeometry(span.bbox));
}

/** @private */
function withWordText(word, text) {
  return { ...word, text, edited: text !== word.originalText };
}
