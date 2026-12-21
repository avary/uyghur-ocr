/**
 * Recovering lines Tesseract's page segmentation skipped.
 *
 * On ordinary single-column pages Tesseract sometimes reports a text block
 * spanning the whole page but returns no lines for part of it — one or two
 * full lines silently vanish. On the benchmark (bench/) this was the largest
 * single source of character errors, and it is invisible to the user: the
 * output reads fluently, it is just missing a sentence.
 *
 * The gap is detectable from geometry alone. Inside one block, lines sit at a
 * steady pitch; a vertical gap with room for at least one more line is either
 * a paragraph break or a missed line. Re-recognising just that strip as a
 * single block (PSM 6) costs a fraction of a page and, on a paragraph break,
 * simply returns nothing. On the benchmark page that exposed the problem it
 * recovered both missing lines at confidence 92.
 *
 * Geometry decisions are pure functions, tested with synthetic boxes; only
 * `recoverMissedLines` touches a worker.
 */

/** A gap must leave room for this many line heights before it is re-read. */
const MIN_GAP_LINES = 0.8;

/** Recovered lines below this confidence are noise (specks, rules, images). */
const MIN_RECOVERED_CONFIDENCE = 45;

/** Upper bound on extra recognitions per page, so a sparse page stays cheap. */
const MAX_REGIONS = 12;

/** PSM 6 — "assume a single uniform block of text". */
const PSM_SINGLE_BLOCK = '6';

/** PSM 13 — "raw line": no layout analysis at all, so a verse number set far
 * from its line is read with it instead of being split off and lost. */
const PSM_RAW_LINE = '13';

/** PSM 7 — "single text line", the fallback when the raw read is unsure. */
const PSM_SINGLE_LINE = '7';

/** A skipped row is known to hold ink of line height, so its read is trusted
 * at a lower confidence than a speculative gap re-read. */
const MIN_SKIPPED_LINE_CONFIDENCE = 35;

/** A row counts as inked when this share of a typical text row is dark. */
const INK_LEVEL = 0.2;

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Lines of a raw Tesseract block, in vertical order, with usable boxes. */
function blockLines(block) {
  return (block.paragraphs ?? [])
    .flatMap((p) => p.lines ?? [])
    .filter((l) => l.bbox && l.bbox.y1 > l.bbox.y0 && (l.text ?? '').trim())
    .sort((a, b) => a.bbox.y0 - b.bbox.y0);
}

/**
 * Find strips inside text blocks that probably hold lines Tesseract missed.
 *
 * @param {Array<{bbox: {x0:number,y0:number,x1:number,y1:number}, paragraphs?: Array<{lines?: Array<{bbox: object, text?: string}>}>}>} blocks
 *   Tesseract's `data.blocks`
 * @returns {Array<{blockIndex: number, left: number, top: number, width: number, height: number}>}
 */
export function findMissedRegions(blocks) {
  const regions = [];

  (blocks ?? []).forEach((block, blockIndex) => {
    const lines = blockLines(block);
    if (lines.length < 2) return;

    const lineHeight = median(lines.map((l) => l.bbox.y1 - l.bbox.y0));
    if (lineHeight <= 0) return;
    // Typical whitespace between consecutive lines. The median is robust to
    // the very gaps we are looking for, as long as most lines were found.
    const leading = Math.max(0, median(lines.slice(1).map((l, i) => l.bbox.y0 - lines[i].bbox.y1)));
    const threshold = leading + MIN_GAP_LINES * lineHeight;

    const x0 = Math.min(block.bbox.x0, ...lines.map((l) => l.bbox.x0));
    const x1 = Math.max(block.bbox.x1, ...lines.map((l) => l.bbox.x1));
    const pad = Math.round(leading / 3);

    const push = (top, bottom) => {
      const t = Math.round(top + pad);
      const b = Math.round(bottom - pad);
      if (b - t < lineHeight * 0.6) return;
      regions.push({ blockIndex, left: Math.round(x0), top: t, width: Math.round(x1 - x0), height: b - t });
    };

    // Above the first line and below the last, but still inside the block.
    if (lines[0].bbox.y0 - block.bbox.y0 > threshold) push(block.bbox.y0 - pad, lines[0].bbox.y0);
    for (let i = 1; i < lines.length; i++) {
      const gap = lines[i].bbox.y0 - lines[i - 1].bbox.y1;
      if (gap > threshold) push(lines[i - 1].bbox.y1, lines[i].bbox.y0);
    }
    const last = lines[lines.length - 1];
    if (block.bbox.y1 - last.bbox.y1 > threshold) push(last.bbox.y1, block.bbox.y1 + pad);
  });

  return regions.slice(0, MAX_REGIONS);
}

/** Page text from blocks: lines joined by newlines, blocks by a blank line. */
function pageText(blocks) {
  const text = blocks
    .map((block) => blockLines(block).map((l) => l.text.replace(/\n+$/, '')).join('\n'))
    .filter(Boolean)
    .join('\n\n');
  return `${text}\n`;
}

/** Character-pair (Dice) similarity of two texts, ignoring spaces: 0..1. */
export function textSimilarity(a, b) {
  const pairs = (t) => {
    const s = String(t ?? '').replace(/\s+/g, '');
    const out = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const pair = s.slice(i, i + 2);
      out.set(pair, (out.get(pair) ?? 0) + 1);
    }
    return out;
  };
  const pa = pairs(a);
  const pb = pairs(b);
  let total = 0;
  let shared = 0;
  for (const n of pa.values()) total += n;
  for (const n of pb.values()) total += n;
  for (const [pair, n] of pa) shared += Math.min(n, pb.get(pair) ?? 0);
  return total ? (2 * shared) / total : 0;
}

/**
 * Whether a re-read line mostly repeats a line next to it: a strip that
 * caught part of a neighbour reads that neighbour again, and the page would
 * then carry the same words twice.
 */
export function repeatsNeighbour(line, others) {
  const height = line.bbox.y1 - line.bbox.y0;
  const middle = (line.bbox.y0 + line.bbox.y1) / 2;
  return others.some((o) => o !== line && o.bbox
    && Math.abs((o.bbox.y0 + o.bbox.y1) / 2 - middle) < height * 1.5
    && textSimilarity(line.text, o.text) >= 0.5);
}

const overlapRatio = (a, b) => {
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  if (h <= 0 || w <= 0) return 0;
  const area = (a.x1 - a.x0) * (a.y1 - a.y0);
  return area > 0 ? (h * w) / area : 0;
};

/**
 * Insert recovered lines into their blocks and rebuild the page text.
 *
 * Returns `data` unchanged when nothing usable was recovered, so a clean page
 * keeps Tesseract's own text (and its paragraph decisions) byte for byte.
 *
 * @param {object} data  Tesseract page result (`data.blocks`, `data.text`)
 * @param {Array<{blockIndex: number, lines: Array<object>}>} recovered
 * @returns {object} a page result in the same shape, with `recoveredLines`
 */
export function mergeRecovered(data, recovered) {
  const existing = (data.blocks ?? []).flatMap(blockLines);
  const additions = new Map();

  for (const { blockIndex, lines, trusted } of recovered) {
    for (const line of lines ?? []) {
      if (!(line.text ?? '').trim() || !line.bbox) continue;
      if (!trusted && (line.confidence ?? 0) < MIN_RECOVERED_CONFIDENCE) continue;
      // A line Tesseract already returned, seen again through a loose strip.
      if (existing.some((l) => overlapRatio(line.bbox, l.bbox) > 0.5)) continue;
      if (repeatsNeighbour(line, existing)) continue;
      if (!additions.has(blockIndex)) additions.set(blockIndex, []);
      additions.get(blockIndex).push(line);
    }
  }
  if (!additions.size) return data;

  const blocks = (data.blocks ?? []).map((block, index) => {
    const extra = additions.get(index);
    if (!extra) return block;
    const lines = [...blockLines(block), ...extra].sort((a, b) => a.bbox.y0 - b.bbox.y0);
    // Paragraph structure inside a repaired block is not trustworthy any more;
    // one paragraph in vertical order is the honest representation.
    return { ...block, paragraphs: [{ bbox: block.bbox, lines }] };
  });

  // Lines that fell between blocks become blocks of their own, placed before
  // the first block that starts below them.
  for (const line of (additions.get(-1) ?? []).sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
    const own = { bbox: line.bbox, paragraphs: [{ bbox: line.bbox, lines: [line] }] };
    const at = blocks.findIndex((b) => b.bbox && b.bbox.y0 > line.bbox.y0);
    blocks.splice(at < 0 ? blocks.length : at, 0, own);
  }

  const text = pageText(blocks);

  const recoveredLines = [...additions.values()].reduce((n, l) => n + l.length, 0);
  return { ...data, blocks, text, recoveredLines: (data.recoveredLines ?? 0) + recoveredLines };
}

/** A slice is at most this share of the height of the line it lies in. */
const SLICE_HEIGHT = 0.65;

/** ... and at least this share of its width: a small mark is not a slice. */
const SLICE_WIDTH = 0.5;

/** How much surer the whole line must be. */
const SLICE_CONFIDENCE_MARGIN = 10;

/**
 * Lines that are only a slice of another line. On large, sharp type the page
 * read often takes the tops of a row of letters for a line of their own and
 * reads them as symbols ("و , † 9 +0"), beside the good read of the same row.
 * The boxes give it away: the slice lies inside the other line's box, about
 * as wide and much less tall, and was read less surely.
 *
 * A box far taller than the page's lines covers two printed lines (see
 * `findMergedLines`); what lies inside that one may well be real.
 *
 * @param {Array<object>} lines  every line of the page
 * @returns {Set<object>}
 */
export function findSlices(lines) {
  const boxes = (lines ?? []).filter((l) => l.bbox && l.bbox.y1 > l.bbox.y0);
  const heightOf = (l) => l.bbox.y1 - l.bbox.y0;
  const widthOf = (l) => l.bbox.x1 - l.bbox.x0;
  const heights = boxes.map(heightOf).sort((a, b) => a - b);
  const lineHeight = heights[heights.length >> 1];
  return new Set(boxes.filter((slice) => boxes.some((line) => line !== slice
    && heightOf(line) < lineHeight * MERGED_LINE_HEIGHT
    && heightOf(slice) <= heightOf(line) * SLICE_HEIGHT
    && widthOf(slice) >= widthOf(line) * SLICE_WIDTH
    && overlapRatio(slice.bbox, line.bbox) > 0.75
    && (line.confidence ?? 0) >= (slice.confidence ?? 0) + SLICE_CONFIDENCE_MARGIN)));
}

/** The page without its slices; the same object when it has none. */
export function dropSlices(data) {
  const slices = findSlices((data.blocks ?? []).flatMap(blockLines));
  if (!slices.size) return data;
  const blocks = replaceLines(data.blocks, new Map([...slices].map((l) => [l, []])));
  return { ...data, blocks, text: pageText(blocks) };
}

/**
 * Otsu's threshold for a grey-level image: the level that best separates ink
 * from paper.
 *
 * @param {Uint8Array|Uint8ClampedArray} data  one byte per pixel
 * @returns {number}
 */
export function otsuThreshold(data) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < data.length; i++) hist[data[i]]++;
  let total = 0;
  for (let i = 0; i < 256; i++) total += i * hist[i];

  let below = 0;
  let belowSum = 0;
  let best = -1;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    below += hist[t];
    if (!below) continue;
    const above = data.length - below;
    if (!above) break;
    belowSum += t * hist[t];
    const spread = below * above * (belowSum / below - (total - belowSum) / above) ** 2;
    if (spread > best) {
      best = spread;
      threshold = t;
    }
  }
  return threshold;
}

/**
 * Rows of the page that carry ink, from the horizontal ink profile.
 *
 * A row is inked when its dark share reaches a fifth of a typical text row's,
 * so the faint strokes and specks between lines do not join neighbouring lines
 * into one band.
 *
 * @param {{data: Uint8Array|Uint8ClampedArray, width: number, height: number, threshold?: number}} gray
 * @param {{x0: number, y0: number, x1: number, y1: number}} [region]  only this part of the page
 * @returns {Array<{top: number, bottom: number, left: number, right: number}>}
 */
export function inkBands(gray, region) {
  const { data, width, height } = gray ?? {};
  if (!data || !width || !height) return [];

  const threshold = gray.threshold ?? otsuThreshold(data);
  const x0 = Math.max(0, Math.floor(region?.x0 ?? 0));
  const x1 = Math.min(width, Math.ceil(region?.x1 ?? width));
  const y0 = Math.max(0, Math.floor(region?.y0 ?? 0));
  const y1 = Math.min(height, Math.ceil(region?.y1 ?? height));
  if (x1 <= x0 || y1 <= y0) return [];

  const rows = new Float32Array(y1 - y0);
  for (let y = y0; y < y1; y++) {
    let dark = 0;
    const offset = y * width;
    for (let x = x0; x < x1; x++) if (data[offset + x] <= threshold) dark++;
    rows[y - y0] = dark / (x1 - x0);
  }

  const inked = [...rows].filter((r) => r > 0.002).sort((a, b) => a - b);
  if (!inked.length) return [];
  const level = Math.max(0.004, INK_LEVEL * inked[Math.floor(inked.length * 0.75)]);

  const bands = [];
  let start = -1;
  for (let y = 0; y <= rows.length; y++) {
    const on = y < rows.length && rows[y] > level;
    if (on && start < 0) start = y;
    if (!on && start >= 0) {
      bands.push({ top: y0 + start, bottom: y0 + y, ...inkColumns(data, width, threshold, y0 + start, y0 + y) });
      start = -1;
    }
  }
  return bands;
}

/** Leftmost and rightmost columns with ink between two rows. */
function inkColumns(data, width, threshold, top, bottom) {
  let left = width;
  let right = 0;
  for (let y = top; y < bottom; y++) {
    const offset = y * width;
    for (let x = 0; x < left; x++) {
      if (data[offset + x] <= threshold) { left = x; break; }
    }
    for (let x = width - 1; x > right; x--) {
      if (data[offset + x] <= threshold) { right = x + 1; break; }
    }
  }
  return left < right ? { left, right } : { left: 0, right: width };
}

/**
 * Rows of ink no recognised line covers: whole lines Tesseract's layout
 * analysis dropped. This catches what `findMissedRegions` cannot, because it
 * does not depend on the lost line sharing a block with others: a heading
 * line under a heading, a couplet set apart with its verse number, a body
 * line between two blocks.
 *
 * @param {Array<{top: number, bottom: number, left: number, right: number}>} bands  from `inkBands`
 * @param {Array<{bbox: {x0:number,y0:number,x1:number,y1:number}}>} lines  every recognised line
 * @param {{width: number, height: number}} size  the image
 * @returns {Array<{left: number, top: number, width: number, height: number}>}
 */
export function findSkippedLines(bands, lines, { width, height }) {
  const boxes = (lines ?? []).map((l) => l.bbox).filter((b) => b && b.y1 > b.y0);
  if (!boxes.length || !bands?.length) return [];
  const lineHeight = median(boxes.map((b) => b.y1 - b.y0));

  // Strokes that dip below a line (descenders, dots) can open a hairline gap
  // inside one line of type; close those before measuring.
  const merged = [];
  for (const band of bands) {
    const last = merged[merged.length - 1];
    if (last && band.top - last.bottom < lineHeight * 0.12) {
      last.bottom = band.bottom;
      last.left = Math.min(last.left, band.left);
      last.right = Math.max(last.right, band.right);
    } else {
      merged.push({ ...band });
    }
  }

  const pad = Math.round(lineHeight * 0.2);
  return merged
    // One line of type: shorter is a rule or specks, taller is a picture or
    // lines too close to read apart, both of which a line read turns to noise.
    .filter((b) => b.bottom - b.top > lineHeight * 0.35 && b.bottom - b.top < lineHeight * 1.8)
    .filter((b) => !boxes.some((box) => Math.min(b.bottom, box.y1) - Math.max(b.top, box.y0) > (b.bottom - b.top) * 0.5))
    .slice(0, MAX_REGIONS)
    .map((b) => {
      // A full line height of margin at the sides: without white space beside
      // it, the edge glyph is misread (a verse number 273 comes back as 3).
      // A rectangle starting at column 0 is ignored by tesseract.js, which
      // then reads the whole page; keep a one-pixel margin there.
      const side = Math.round(lineHeight);
      const left = Math.max(1, b.left - side);
      const top = Math.max(0, b.top - pad);
      const right = Math.min(width - 1, b.right + side);
      const bottom = Math.min(height, b.bottom + pad);
      return { left, top, width: right - left, height: bottom - top };
    });
}

/** Specks read as text at the ends of a line: bars, ticks, underscores. */
const EDGE_JUNK = /^[^\p{L}\p{N}]*[|_`~^ˆ¬¥©®°‰\\][^\p{L}\p{N}]*$|^[^\p{L}\p{N}]{4,}$/u;

/** The same marks stuck to the outer end of the first or last word. */
const STUCK_START = /^[|_`~^ˆ¬]+(?=[\p{L}\p{N}])/u;
const STUCK_END = /(?<=[\p{L}\p{N}.،:؟!»)])[|_`~^ˆ¬]+$/u;

/**
 * Drop the junk a raw line read picks up at either end (the page edge, a
 * stray mark), keeping the words between.
 *
 * @returns {object|null} the line, or null when nothing is left
 */
export function trimLineEdges(line) {
  if (!line) return null;
  if (!line.words?.length) return (line.text ?? '').trim() ? line : null;
  const words = [...line.words];
  while (words.length && EDGE_JUNK.test(words[0].text.trim())) words.shift();
  while (words.length && EDGE_JUNK.test(words[words.length - 1].text.trim())) words.pop();
  if (!words.length) return null;
  const first = words[0].text.replace(STUCK_START, '');
  const last = words[words.length - 1].text.replace(STUCK_END, '');
  if (first !== words[0].text) words[0] = { ...words[0], text: first };
  if (last !== words[words.length - 1].text) words[words.length - 1] = { ...words[words.length - 1], text: last };
  if (words.length === line.words.length && words.every((w, i) => w === line.words[i])) return line;
  return {
    ...line,
    words,
    text: words.map((w) => w.text).join(' '),
    bbox: {
      x0: Math.min(...words.map((w) => w.bbox.x0)),
      y0: Math.min(...words.map((w) => w.bbox.y0)),
      x1: Math.max(...words.map((w) => w.bbox.x1)),
      y1: Math.max(...words.map((w) => w.bbox.y1)),
    },
    confidence: words.reduce((n, w) => n + (w.confidence ?? 0), 0) / words.length,
  };
}

/** A line this many times the median height probably holds two lines of type. */
const MERGED_LINE_HEIGHT = 1.6;

/**
 * Lines Tesseract merged: one box over two printed lines, whose text keeps
 * one of them (often garbled) and loses the other. Returned with the rows of
 * ink inside the box that no other line accounts for, when there are at
 * least two; one row means the box is only tall (a mark above the line), not
 * merged.
 *
 * @param {Array<object>} lines  every recognised line
 * @param {object} pixels  grey page, as for `inkBands`
 * @returns {Array<{line: object, rows: Array<{left: number, top: number, width: number, height: number}>}>}
 */
export function findMergedLines(lines, pixels) {
  const boxes = (lines ?? []).filter((l) => l.bbox && l.bbox.y1 > l.bbox.y0);
  if (boxes.length < 3 || !pixels?.data) return [];
  const lineHeight = median(boxes.map((l) => l.bbox.y1 - l.bbox.y0));
  const pad = Math.round(lineHeight * 0.2);
  const side = Math.round(lineHeight);

  return boxes
    .filter((l) => l.bbox.y1 - l.bbox.y0 > lineHeight * MERGED_LINE_HEIGHT)
    .slice(0, MAX_REGIONS)
    .map((line) => {
      const others = boxes.filter((l) => l !== line).map((l) => l.bbox);
      const rows = inkBands(pixels, line.bbox)
        .filter((b) => b.bottom - b.top > lineHeight * 0.35 && b.bottom - b.top < lineHeight * 1.8)
        .filter((b) => !others.some((o) => Math.min(b.bottom, o.y1) - Math.max(b.top, o.y0) > (b.bottom - b.top) * 0.5))
        .map((b) => {
          const left = Math.max(1, line.bbox.x0 - side);
          const right = Math.min(pixels.width - 1, line.bbox.x1 + side);
          const top = Math.max(0, b.top - pad);
          const bottom = Math.min(pixels.height, b.bottom + pad);
          return { left, top, width: right - left, height: bottom - top };
        });
      return { line, rows };
    })
    .filter(({ rows }) => rows.length >= 2);
}

/** Lines below this confidence are read again on their own. */
export const WEAK_LINE_CONFIDENCE = 60;

/** A re-read must beat the first read by this much to replace it. */
const REREAD_MARGIN = 10;

/** Upper bound on weak lines re-read per page. */
const MAX_WEAK_LINES = 24;

/** Letters and digits in a string. */
const letterCount = (text) => (String(text ?? '').match(/[\p{L}\p{N}]/gu) ?? []).length;

/**
 * Whether a line read on its own should replace the page read of it: clearly
 * more confident, and not shorter. A faint or blurred line confuses the
 * page-level layout analysis far more than a read of that line alone.
 */
export function isBetterReread(original, reread) {
  if (!reread) return false;
  return (reread.confidence ?? 0) >= (original.confidence ?? 0) + REREAD_MARGIN
    && letterCount(reread.text) >= letterCount(original.text) * 0.7;
}

/** The rectangle to re-read one recognised line through, with white space round it. */
function lineRectangle(bbox, pixels) {
  const { x0, y0, x1, y1 } = bbox;
  const height = y1 - y0;
  const pad = Math.round(height * 0.2);
  const left = Math.max(1, x0 - height);
  const top = Math.max(0, y0 - pad);
  const right = pixels?.width ? Math.min(pixels.width - 1, x1 + height) : x1 + height;
  const bottom = pixels?.height ? Math.min(pixels.height, y1 + pad) : y1 + pad;
  return { left, top, width: right - left, height: bottom - top };
}

/** The most confident of a single-line and a raw-line read of one strip. */
async function readLineBoth(worker, image, rectangle) {
  let best = null;
  for (const psm of [PSM_SINGLE_LINE, PSM_RAW_LINE]) {
    await worker.setParameters({ tessedit_pageseg_mode: psm });
    const { data: part } = await worker.recognize(
      image,
      { rectangle },
      { text: false, blocks: true, hocr: false, tsv: false },
    );
    const line = trimLineEdges((part.blocks ?? []).flatMap(blockLines)
      .sort((a, b) => (b.text ?? '').length - (a.text ?? '').length)[0]);
    if (line && (!best || (line.confidence ?? 0) > (best.confidence ?? 0))) best = line;
  }
  return best;
}

/** Upper bound on number-led lines re-read per page. */
const MAX_NUMBERED_LINES = 24;

/**
 * Lines that begin with a number: verse numbers, numbered list items,
 * footnote marks. Page layout analysis tends to split a number set apart from
 * its line and read only its last digit or two (4152 comes back as 2); a raw
 * line read of the same strip keeps the whole number.
 *
 * @param {Array<object>} blocks  Tesseract's `data.blocks`
 * @returns {Array<object>} the raw lines, in page order
 */
export function numberedLines(blocks) {
  return (blocks ?? []).flatMap(blockLines)
    .filter((l) => /^\d+$/.test((l.words?.[0]?.text ?? '').trim()))
    .slice(0, MAX_NUMBERED_LINES);
}

/**
 * The line with its leading number completed from a raw re-read, or null.
 *
 * Only the number changes, and only when the re-read number is longer and
 * ends with the digits first read: layout analysis lost the leading digits
 * (4152 read as 2), it did not misread them. The rest of the line keeps the
 * first read, which had the page context.
 */
export function completeLeadingNumber(original, reread) {
  const first = original.words?.[0];
  const digits = (first?.text ?? '').trim();
  const lead = (reread?.words ?? []).find((w) => /\d/.test(w.text));
  const full = (lead?.text ?? '').trim().match(/^\d+/)?.[0] ?? '';
  if (!/^\d+$/.test(digits) || full.length <= digits.length || !full.endsWith(digits)) return null;

  const bbox = {
    x0: Math.min(first.bbox.x0, lead.bbox.x0),
    y0: Math.min(first.bbox.y0, lead.bbox.y0),
    x1: Math.max(first.bbox.x1, lead.bbox.x1),
    y1: Math.max(first.bbox.y1, lead.bbox.y1),
  };
  return {
    ...original,
    words: [{ ...first, text: full, bbox }, ...original.words.slice(1)],
    text: original.text.replace(digits, full),
  };
}

/** Swap lines in the block tree by identity, keeping everything else. */
function replaceLines(blocks, replacements) {
  return blocks.map((block) => ({
    ...block,
    paragraphs: (block.paragraphs ?? []).map((p) => ({
      ...p,
      lines: (p.lines ?? []).flatMap((l) => replacements.get(l) ?? [l]),
    })),
  }));
}

/** The block a recovered line belongs in, or -1 when it falls between blocks. */
function containingBlock(blocks, box) {
  const middle = (box.y0 + box.y1) / 2;
  return (blocks ?? []).findIndex((b) => b.bbox
    && b.bbox.y0 <= middle && middle <= b.bbox.y1
    && Math.min(b.bbox.x1, box.x1) > Math.max(b.bbox.x0, box.x0));
}

/** Read one skipped row as a raw line, then as a single line if that is unsure. */
async function readSkippedLine(worker, image, rectangle) {
  for (const psm of [PSM_RAW_LINE, PSM_SINGLE_LINE]) {
    await worker.setParameters({ tessedit_pageseg_mode: psm });
    const { data: part } = await worker.recognize(
      image,
      { rectangle },
      { text: false, blocks: true, hocr: false, tsv: false },
    );
    const line = trimLineEdges((part.blocks ?? []).flatMap(blockLines)
      .sort((a, b) => (b.text ?? '').length - (a.text ?? '').length)[0]);
    if (line && (line.confidence ?? 0) >= MIN_SKIPPED_LINE_CONFIDENCE) return line;
  }
  return null;
}

/**
 * Re-read the strips `findMissedRegions` reports and merge what comes back.
 *
 * @param {{recognize: Function, setParameters: Function}} worker  a tesseract.js worker
 * @param {*} image   what was passed to the first `recognize`
 * @param {object} data  that call's result
 * @param {{restorePsm: string|number, pixels?: {data: Uint8Array|Uint8ClampedArray, width: number, height: number}}} options
 *   the page mode to restore afterwards, and the image as one grey byte per
 *   pixel (enables the skipped-row pass; without it only gaps inside blocks
 *   are re-read)
 * @returns {Promise<object>} merged page result
 */
export async function recoverMissedLines(worker, image, data, { restorePsm, pixels } = {}) {
  const regions = findMissedRegions(data.blocks);
  const numbered = numberedLines(data.blocks);
  const replacements = new Map();
  let touched = false;

  const recovered = [];
  try {
    if (regions.length) {
      await worker.setParameters({ tessedit_pageseg_mode: PSM_SINGLE_BLOCK });
      for (const region of regions) {
        const { left, top, width, height, blockIndex } = region;
        const { data: part } = await worker.recognize(
          image,
          { rectangle: { left, top, width, height } },
          { text: false, blocks: true, hocr: false, tsv: false },
        );
        recovered.push({ blockIndex, lines: (part.blocks ?? []).flatMap(blockLines) });
      }
    }

    // From the pixels: first split lines Tesseract merged, one read per
    // printed line, all or nothing.
    if (pixels?.data) {
      for (const { line, rows } of findMergedLines((data.blocks ?? []).flatMap(blockLines), pixels)) {
        const parts = [];
        for (const rectangle of rows) {
          const part = await readSkippedLine(worker, image, rectangle);
          if (!part) break;
          parts.push(part);
        }
        const others = (data.blocks ?? []).flatMap(blockLines).filter((l) => l !== line);
        if (parts.length === rows.length && !parts.some((part) => repeatsNeighbour(part, others))) {
          replacements.set(line, parts);
        }
      }
    }

    // Then rows of ink that no line covers, even after the re-reads above.
    if (pixels?.data) {
      const found = [
        ...(data.blocks ?? []).flatMap(blockLines).flatMap((l) => replacements.get(l) ?? [l]),
        ...recovered.flatMap((r) => r.lines ?? []).filter((l) => (l.confidence ?? 0) >= MIN_RECOVERED_CONFIDENCE),
      ];
      for (const rectangle of findSkippedLines(inkBands(pixels), found, pixels)) {
        const line = await readSkippedLine(worker, image, rectangle);
        if (line) recovered.push({ blockIndex: containingBlock(data.blocks, line.bbox), lines: [line], trusted: true });
      }
    }

    // Weak lines, read again on their own.
    const weak = (data.blocks ?? []).flatMap(blockLines)
      .filter((l) => !replacements.has(l) && (l.confidence ?? 0) < WEAK_LINE_CONFIDENCE)
      .slice(0, MAX_WEAK_LINES);
    if (weak.length) touched = true;
    for (const line of weak) {
      const reread = await readLineBoth(worker, image, lineRectangle(line.bbox, pixels));
      if (isBetterReread(line, reread)) replacements.set(line, [reread]);
    }

    // Third pass: lines led by a number, re-read whole so the number is too.
    if (numbered.length) {
      await worker.setParameters({ tessedit_pageseg_mode: PSM_RAW_LINE });
      for (const line of numbered) {
        if (replacements.has(line)) continue;
        const { data: part } = await worker.recognize(
          image,
          { rectangle: lineRectangle(line.bbox, pixels) },
          { text: false, blocks: true, hocr: false, tsv: false },
        );
        const reread = (part.blocks ?? []).flatMap(blockLines)
          .sort((a, b) => (b.text ?? '').length - (a.text ?? '').length)[0];
        const completed = completeLeadingNumber(line, reread);
        if (completed) replacements.set(line, [completed]);
      }
    }
  } finally {
    if (regions.length || pixels?.data || numbered.length || touched) {
      await worker.setParameters({ tessedit_pageseg_mode: String(restorePsm) });
    }
  }
  let result = data;
  if (replacements.size) {
    const blocks = replaceLines(data.blocks, replacements);
    result = { ...data, blocks, text: pageText(blocks), rereadLines: replacements.size };
    // Lines a split added count as recovered, like any other line won back.
    const added = [...replacements.values()].reduce((n, parts) => n + parts.length - 1, 0);
    if (added) result.recoveredLines = added;
  }
  return dropSlices(recovered.length ? mergeRecovered(result, recovered) : result);
}
