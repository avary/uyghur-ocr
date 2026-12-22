/**
 * Reading a page with two small neural networks: one finds the lines, the
 * other reads them, one line at a time.
 *
 * Tesseract does both itself, and its page analysis is the weak part: on a
 * scan with some grain, a photo, or a page in two columns it joins, cuts and
 * skips lines that are perfectly legible. The networks see lines where a
 * person does.
 *
 * This file knows nothing of the browser: the runtime and the models come in
 * from outside (worker.js in the app, bench/ on the command line).
 */

import { findBoxes, outerBox } from './boxes';
import { lineInput, pageInput } from './crop';
import { lettersSeen, toReadingOrder, toWords } from './decode';
import { readingOrder } from './order';

/** White space to take along when a line is cut out, in line heights. */
const MARGIN_ENDS = 0.3;
const MARGIN_SIDES = 0.06;

/** The line reader gives one answer per this many pixels of its input. */
const STEP = 8;

/** Below this a "line" is a pattern or a picture, not text. */
const MIN_CONFIDENCE = 0.4;

/**
 * @param {object} options
 * @param {object} options.ort       onnxruntime (web or node)
 * @param {ArrayBuffer|Uint8Array} options.finder  the line finder, ONNX
 * @param {ArrayBuffer|Uint8Array} options.lines   the line reader, ONNX
 * @param {string[]} options.classes characters of the line reader; class 0 is "nothing new"
 */
export async function createReader({ ort, finder, lines, classes }) {
  const settings = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 };
  const findSession = await ort.InferenceSession.create(finder, settings);
  const readSession = await ort.InferenceSession.create(lines, settings);

  const run = async (session, { data, width, height }) => {
    const input = new ort.Tensor('float32', data, [1, 3, height, width]);
    const result = await session.run({ [session.inputNames[0]]: input });
    return result[session.outputNames[0]];
  };

  return {
    /**
     * Tilted boxes round the lines of a picture.
     * @param {{data: Uint8ClampedArray, width: number, height: number}} image  RGBA
     * @returns {Promise<import('./boxes').TiltedBox[]>}
     */
    async find(image) {
      const input = pageInput(image);
      const map = await run(findSession, input);
      return findBoxes(
        { data: map.data, width: input.width, height: input.height },
        { scaleX: input.scaleX, scaleY: input.scaleY },
      );
    },

    /**
     * The words in one box, in reading order, with where each stands in the picture.
     * @returns {Promise<import('../types').OcrWord[]>}  confidence 0..1
     */
    async readLine(image, box) {
      const wide = {
        ...box,
        width: box.width + 2 * MARGIN_ENDS * box.height,
        height: box.height * (1 + 2 * MARGIN_SIDES),
      };
      const input = lineInput(image, wide);
      const scores = await run(readSession, input);
      const letters = toReadingOrder(lettersSeen(scores.data, scores.dims[1], classes));
      return toWords(letters).map(({ text, confidence, from, to }) => ({
        text,
        confidence,
        bbox: partOf(wide, from * STEP * input.scale, (to + 1) * STEP * input.scale),
      }));
    },

    release: () => Promise.all([findSession.release(), readSession.release()]),
  };
}

/**
 * Put the page together from its boxes and the words read in each.
 *
 * @param {import('./boxes').TiltedBox[]} boxes
 * @param {Array<Array<{text: string, confidence: number, bbox: object}>>} found  words per box
 * @param {{direction?: 'rtl'|'ltr'}} [options]
 * @returns {{text: string, confidence: number, lines: import('../types').OcrLine[]}}
 */
export function assemblePage(boxes, found, { direction = 'rtl' } = {}) {
  // Order only what turned out to be text: a pattern the finder took for a
  // line must not open a gutter or a paragraph.
  const kept = boxes.map((_, i) => i).filter((i) => found[i]?.length && confidenceOf(found[i]) >= MIN_CONFIDENCE);
  const rows = readingOrder(kept.map((i) => boxes[i]), { direction });
  const lines = rows.map((row) => {
    const items = row.items.map((k) => kept[k]);
    const words = items.flatMap((i) => found[i]);
    return {
      text: words.map((w) => w.text).join(' '),
      confidence: 100 * confidenceOf(words),
      bbox: around(items.map((i) => outerBox(boxes[i]))),
      words: words.map((w) => ({ ...w, confidence: 100 * w.confidence })),
    };
  });
  return {
    text: lines.map((line, i) => `${i ? (rows[i].paragraph ? '\n\n' : '\n') : ''}${line.text}`).join(''),
    confidence: Math.round(100 * confidenceOf(kept.flatMap((i) => found[i]))),
    lines,
  };
}

/** Mean confidence, longer words counting for more. */
export function confidenceOf(words) {
  const letters = words.reduce((sum, w) => sum + w.text.length, 0);
  return letters ? words.reduce((sum, w) => sum + w.confidence * w.text.length, 0) / letters : 0;
}

/** The upright box round the part of a tilted one between two distances from its left end. */
function partOf(box, from, to) {
  const start = Math.max(0, Math.min(box.width - 1, from));
  const end = Math.max(start + 1, Math.min(box.width, to));
  const shift = (start + end) / 2 - box.width / 2;
  return round(outerBox({
    ...box,
    cx: box.cx + shift * Math.cos(box.angle),
    cy: box.cy + shift * Math.sin(box.angle),
    width: end - start,
  }));
}

function around(boxes) {
  return round({
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  });
}

const round = ({ x0, y0, x1, y1 }) => ({ x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(x1), y1: Math.round(y1) });
