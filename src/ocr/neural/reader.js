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

import { likeliestLetters } from './beam';
import { findBoxes, isInside, joinPieces, outerBox, partOf } from './boxes';
import { closerLook, columnGaps, FINDER_SIZE, inkOf, lineInput, pageInput } from './crop';
import { lettersSeen, toReadingOrder, toWords } from './decode';
import { cutAtGutters } from './gutters';
import { habitsOf, scoresOf, traceOf } from './habits';
import { median } from './level';
import { readingOrder } from './order';
import { sidesOf } from './sides';

/** White space to take along when a line is cut out, in line heights. */
const MARGIN_ENDS = 0.3;
const MARGIN_SIDES = 0.06;

/** What a box has beyond the side of a cell is no cell, if it is narrower than this (line heights). */
const SLIVER = 0.35;

/** The line reader gives one answer per this many pixels of its input. */
const STEP = 8;

/** White between two columns, in line heights. */
const MIN_WHITE = 0.6;

/** A box over two columns is at least this long, in line heights. */
const MIN_JOINED = 11;

/** Large letters are looked for with the picture this small (longest side, in pixels) ... */
const FAR = 320;

/** ... and this high (pixels) they have to be then: from near, four times as much. */
const LARGE = 40;

/** Below this a "line" is a pattern or a picture, not text ... */
const MIN_CONFIDENCE = 0.4;

/**
 * ... on a page. A word by itself, on a sign or a cover, is often read rightly and
 * with more doubt than that. Where there is no other, it is better than nothing if
 * it is as sure and as long (letters) as this. So it is in a cell with printed
 * borders: there is text in it, and a gap in the table would be worse.
 */
const MIN_ALONE = 0.2;
const WORD = 3;

/**
 * A line cut out of the picture, ready for the reader. Plain data, so that it
 * can be handed to another worker.
 * @typedef {object} LineCut
 * @property {Float32Array} data
 * @property {number} width
 * @property {number} height
 * @property {number} scale   picture pixels per pixel of the cut, along the line
 * @property {import('./boxes').TiltedBox} box  the part of the picture it shows
 */

/**
 * A line that has been read.
 * @typedef {object} ReadLine
 * @property {import('../types').OcrWord[]} words  in reading order; confidence 0..1
 * @property {(import('./habits').SeenLine & {box: object, scale: number})|null} seen
 *   for a second look; none without a word list
 */

/**
 * @param {object} options
 * @param {object} options.ort       onnxruntime (web or node)
 * @param {ArrayBuffer|Uint8Array} options.finder  the line finder, ONNX
 * @param {ArrayBuffer|Uint8Array} options.lines   the line reader, ONNX
 * @param {string[]} options.classes characters of the line reader; class 0 is "nothing new"
 * @param {ReturnType<typeof import('./spelling').createSpelling>} [options.spelling]
 *   helps where the picture leaves a letter open
 */
export function createReader({ ort, finder, lines, classes, spelling = null }) {
  // Each network starts when it is first needed: a worker that only reads
  // lines never pays for the finder.
  const started = new Map();
  const start = (model) => {
    if (!started.has(model)) {
      started.set(model, ort.InferenceSession.create(model, {
        executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3,
      }));
    }
    return started.get(model);
  };

  /** Letters become words that know where they stand in the picture. */
  const placed = (letters, { box, scale }) => toWords(toReadingOrder(letters)).map(({ text, confidence, from, to }) => ({
    text,
    confidence,
    bbox: round(outerBox(partOf(box, from * STEP * scale, (to + 1) * STEP * scale))),
  }));

  /** Tilted boxes round what the finder sees in a picture this large. */
  const look = async (image, longest) => {
    const input = pageInput(image, longest);
    const map = await run(finder, input);
    return findBoxes(
      { data: map.data, width: input.width, height: input.height },
      { scaleX: input.scaleX, scaleY: input.scaleY },
    );
  };

  const run = async (model, { data, width, height }) => {
    const session = await start(model);
    const input = new ort.Tensor('float32', data, [1, 3, height, width]);
    const result = await session.run({ [session.inputNames[0]]: input });
    return result[session.outputNames[0]];
  };

  return {
    /** Start both networks now rather than with the first page. */
    warm: () => Promise.all([start(finder), start(lines)]),

    /**
     * Tilted boxes round the lines of a picture.
     * @param {{data: Uint8ClampedArray, width: number, height: number}} image  RGBA
     * @returns {Promise<import('./boxes').TiltedBox[]>}
     */
    async find(image) {
      const boxes = await look(image);
      const closer = closerLook(image, median(boxes.map((box) => Math.min(box.width, box.height))));
      if (!closer) return boxes;
      try {
        return await look(image, closer);
      } catch {
        // A small device may not have the memory for it.
        return boxes;
      }
    },

    /**
     * Large lines only, seen from far away. See large.js.
     * @param {{data: Uint8ClampedArray, width: number, height: number}} image  RGBA
     * @param {boolean} [always]  in a small picture as well, where letters are not that large
     * @returns {Promise<import('./boxes').TiltedBox[]>}
     */
    async findLarge(image, always = false) {
      const longest = Math.max(image.width, image.height);
      if (Math.min(FINDER_SIZE, longest) < (always ? 1 : 2) * FAR) return [];
      const large = (LARGE * longest) / FAR;
      return (await look(image, FAR)).filter((box) => Math.min(box.width, box.height) >= large);
    },

    /**
     * Read one line.
     * @param {LineCut} cut
     * @returns {Promise<ReadLine>}
     */
    async read(cut) {
      const { data, dims: [, steps] } = await run(lines, cut);
      if (!spelling) return { words: placed(lettersSeen(data, steps, classes), cut), seen: null };
      const letters = likeliestLetters(data, steps, classes, spelling);
      return { words: placed(letters, cut), seen: { letters, steps, trace: traceOf(data, steps), box: cut.box, scale: cut.scale } };
    },

    /**
     * A second look at the lines of a page, now that all of them have been read
     * once and show what is peculiar to its typeface.
     * @param {Array<ReadLine['seen']>} page
     * @returns {Promise<Array<import('../types').OcrWord[]>|null>}  the words of each line; null: as before
     */
    async again(page) {
      const habits = habitsOf(page, classes, spelling);
      return habits && page.map((line) => placed(
        likeliestLetters(scoresOf(line, classes, habits.letters), line.steps, classes, spelling, { space: habits.space, doubt: habits.doubt }), line,
      ));
    },

    release: async () => {
      const sessions = [...started.values()];
      started.clear();
      await Promise.all(sessions.map(async (session) => (await session).release()));
    },
  };
}

/**
 * Cut a line out of the picture, with a little of the white round it.
 * @returns {LineCut}
 */
export function cutLine(image, box) {
  const { ink: _, borders: __, room = [Infinity, Infinity], ...line } = box;
  const [left, right] = room.map((most) => Math.min(most, MARGIN_ENDS * box.height));
  const wide = {
    ...line,
    cx: box.cx + ((right - left) / 2) * Math.cos(box.angle),
    cy: box.cy + ((right - left) / 2) * Math.sin(box.angle),
    width: box.width + left + right,
    height: box.height * (1 + 2 * MARGIN_SIDES),
  };
  return { ...lineInput(image, wide), box: wide };
}

/**
 * Everything the reader may need of a picture, so that the picture itself can go.
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image
 * @param {import('./boxes').TiltedBox[]} lines  as the finder found them
 * @returns {{boxes: import('./boxes').TiltedBox[], cuts: LineCut[], whole: LineCut|null}}
 *   whole: the picture as one line, where that is a possibility
 */
export function cutPage(image, lines) {
  const { width, height } = image;
  const boxes = toLines(image, lines);
  const row = boxes.every((box) => Math.abs(box.cy - boxes[0].cy) < 0.6 * Math.max(box.height, boxes[0].height));
  const all = { cx: width / 2, cy: height / 2, width, height, angle: 0, score: 1 };
  return {
    boxes,
    cuts: boxes.map((box) => cutLine(image, box)),
    whole: row && width > height ? { ...lineInput(image, all), box: all } : null,
  };
}

/**
 * Read the lines of a page and put it together.
 *
 * @param {ReturnType<typeof cutPage> & {found?: ReadLine[]}} page
 *   `found`: lines that have been read before
 * @param {{read: (cut: LineCut) => Promise<ReadLine>, again?: (page: Array<ReadLine['seen']>) => Promise<Array<import('../types').OcrWord[]>|null>}} reader
 *   read: called for all lines at once, so several workers can share them
 * @param {{direction?: 'rtl'|'ltr', across?: boolean, onProgress?: (share: number) => void}} [options]
 *   direction, across: see readingOrder
 */
export async function readLines({ boxes, cuts, whole, found: before = [] }, { read, again }, { onProgress, ...layout } = {}) {
  const total = cuts.reduce((sum, cut) => sum + cut.width, 0) || 1;
  const found = Array.from(cuts, (_, i) => before[i]);
  let done = 0;
  // The longest lines first, so that no worker is left with one at the end.
  const order = cuts.map((cut, i) => i).sort((a, b) => cuts[b].width - cuts[a].width);
  await Promise.all(order.map(async (i) => {
    const size = cuts[i].width;
    found[i] ??= await read(cuts[i]);
    done += size;
    onProgress?.(done / total);
  }));
  // One word cut out of a photo fills the picture to its edges, but the finder
  // needs white round a line. Then the picture itself is the line.
  if (whole) {
    const { words } = await read(whole);
    if (weight(words) > weight(found.flatMap((line) => line.words))) return assemblePage([whole.box], [words], layout);
  }
  // What was read first will do if this goes wrong.
  const better = again && found.length && found.every((line) => line.seen) ? await again(found.map((line) => line.seen)).catch(() => null) : null;
  return assemblePage(boxes, ownWords(boxes, better ?? found.map((line) => line.words)), layout);
}

/**
 * Lines are cut out with a little margin. Where two columns stand close
 * together, the first letters of the next one are in it and are read as a word.
 * Such a word has its middle outside the box of its line and inside another,
 * which has read it, too.
 *
 * @param {import('./boxes').TiltedBox[]} boxes
 * @param {Array<Array<{bbox: object}>>} found  words per box
 */
export function ownWords(boxes, found) {
  return found.map((words, i) => words.filter(({ bbox }) => {
    const middle = [(bbox.x0 + bbox.x1) / 2, (bbox.y0 + bbox.y1) / 2];
    return isInside(boxes[i], ...middle) || !boxes.some((box) => isInside(box, ...middle));
  }));
}

/** Letters read, each counting as much as it is sure. */
const weight = (words) => confidenceOf(words) ** 2 * words.reduce((sum, word) => sum + word.text.length, 0);

/**
 * Make lines of what the finder found: boxes that are pieces of one line are
 * joined, and those that lie over several cells or columns cut at the printed
 * lines between them, or where the gaps are.
 */
export function toLines(image, boxes) {
  const lines = joinPieces(boxes, (box) => inkOf(image, box));
  const sides = sidesOf(image, lines, MARGIN_ENDS);
  const cells = lines.flatMap((box) => cutAtSides(image, box, sides.filter((side) => side.box === box).sort((a, b) => a.from - b.from)));
  return cutAtGutters(cells).flatMap((box) => {
    if (box.width < MIN_JOINED * box.height) return [box];
    const gaps = columnGaps(image, box, MIN_WHITE);
    return [0, ...gaps.map((gap) => gap.to)].map((from, i) => partOf(box, from, gaps[i]?.from ?? box.width));
  });
}

/**
 * The parts of a box between the sides of cells. The reader would take a side for a
 * bracket or an ا, so the margin ends before it, too.
 */
function cutAtSides(image, box, sides) {
  if (!sides.length) return [box];
  const parts = [...sides, null].flatMap((side, i) => {
    const from = sides[i - 1]?.to ?? -Infinity;
    const to = side?.from ?? Infinity;
    if (Math.min(to, box.width) - Math.max(from, 0) < SLIVER * box.height) return [];
    const part = partOf(box, from, to);
    return [{ ...part, ...inkOf(image, part), room: [Math.max(0, -from), Math.max(0, to - box.width)] }];
  });
  return parts.length ? parts : [box];
}

/**
 * Put the page together from its boxes and the words read in each.
 *
 * @param {import('./boxes').TiltedBox[]} boxes
 * @param {Array<Array<{text: string, confidence: number, bbox: object}>>} found  words per box
 * @param {{direction?: 'rtl'|'ltr', across?: boolean}} [layout]  see readingOrder
 * @returns {{text: string, confidence: number, lines: import('../types').OcrLine[], columns: number}}
 */
export function assemblePage(boxes, found, layout) {
  // Order only what turned out to be text: a pattern the finder took for a
  // line must not open a gutter or a paragraph.
  const kept = textAmong(boxes, found.map((words) => words ?? []));
  const { rows, columns, cells } = readingOrder(kept.map((i) => withoutLeaders(boxes[i], found[i])), layout);
  const lines = rows.map((row) => {
    const items = row.items.map((k) => kept[k]);
    // Dots are joined box by box, to see which are a line, and then across the boxes of the row.
    const words = joinDots(row.items.flatMap((k) => inCells(joinDots(found[kept[k]]), boxes[kept[k]], cells.get(k))));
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
    columns,
  };
}

/** Which of the lines read are text. */
function textAmong(boxes, found) {
  const isWord = (i) => (found[i].map((word) => word.text).join('').match(/\p{L}/gu) ?? []).length >= WORD;
  const isCell = (i) => boxes[i].borders?.length > 0 || boxes[i].room?.some(Number.isFinite);
  const all = found.map((_, i) => i).filter((i) => found[i].length);
  const isSure = (i) => confidenceOf(found[i]) >= MIN_CONFIDENCE;
  const isAlone = !all.some((i) => isSure(i) && isWord(i));
  const kept = all.filter((i) => isSure(i) || ((isAlone || isCell(i)) && isWord(i) && confidenceOf(found[i]) >= MIN_ALONE));
  // Brackets and dots, and nothing else: a pattern.
  return kept.some((i) => found[i].some((word) => /[\p{L}\p{N}]/u.test(word.text))) ? kept : [];
}

/** How far from the left end of a box, in pixels, is the middle of this one? */
function placeIn(box, { x0, y0, x1, y1 }) {
  return ((x0 + x1) / 2 - box.cx) * Math.cos(box.angle) + ((y0 + y1) / 2 - box.cy) * Math.sin(box.angle) + box.width / 2;
}

/**
 * Note for each word in which cell of a table it stands.
 * @param {Array<{bbox: object}>} words  of one box
 * @param {import('./boxes').TiltedBox} box
 * @param {import('./tables').CellPart[]} [parts]  of this box
 */
export function inCells(words, box, parts) {
  if (!parts) return words;
  return words.map((word) => {
    if (isLeader(word, box)) return word;
    const at = placeIn(box, word.bbox);
    const away = ({ from, to }) => Math.max(from - at, at - to, 0);
    const { table, row, column } = parts.reduce((a, b) => (away(b) < away(a) ? b : a));
    return { ...word, cell: { table, row, column } };
  });
}

/** A dotted line this long (line heights) leads to something, like a page number. */
const LEADER = 2.5;
const isLeader = ({ text, bbox }, { height }) => DOTS.test(text) && bbox.x1 - bbox.x0 > LEADER * height;

/** The dots that lead from one column of a table to the next are not in the way of its white. */
function withoutLeaders(box, words) {
  const leaders = joinDots(words).filter((word) => isLeader(word, box)).map(({ bbox }) => ({ at: placeIn(box, bbox), half: (bbox.x1 - bbox.x0) / 2 }));
  if (!leaders.length || !box.ink) return box;
  return { ...box, ink: box.ink.map((piece) => ({ ...piece, isLeader: leaders.some(({ at, half }) => Math.abs((piece.from + piece.to) / 2 - at) < half) })) };
}

const DOTS = /^\.+$/;

/**
 * A dotted line, as in a table of contents, is read as some dots here and
 * there, the first of them perhaps on the word before. "..." stands for them all.
 */
export function joinDots(words) {
  const out = [];
  for (const word of words) {
    const before = out[out.length - 1];
    const goesOn = before?.text.endsWith('.');
    if (!DOTS.test(word.text) || (word.text === '.' && !goesOn)) {
      out.push(word);
      continue;
    }
    const line = { ...word, text: '...' };
    if (goesOn && DOTS.test(before.text)) {
      out.pop();
      line.confidence = Math.max(before.confidence, word.confidence);
      line.bbox = around([before.bbox, word.bbox]);
    } else if (goesOn) {
      out[out.length - 1] = { ...before, text: before.text.replace(/\.+$/, '') };
    }
    out.push(line);
  }
  return out;
}

/** Mean confidence, longer words counting for more. */
export function confidenceOf(words) {
  const letters = words.reduce((sum, w) => sum + w.text.length, 0);
  return letters ? words.reduce((sum, w) => sum + w.confidence * w.text.length, 0) / letters : 0;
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
