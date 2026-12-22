/**
 * OCR engine: everything Tesseract-specific lives behind this module.
 *
 * Responsibilities kept here deliberately:
 *  - worker lifecycle (creation, reuse, termination)
 *  - page segmentation mode, which the previous implementation never set and
 *    which materially changes accuracy on anything that is not a full page
 *  - normalising the raw result into the shared `OcrResult` shape
 *
 * The UI should not import `tesseract.js` directly; swapping engines or adding
 * a second one then stays a change to this file alone.
 */

import { createWorker, PSM } from 'tesseract.js';
import { recoverMissedLines } from './recovery';
import { loadGray } from './pixels';
import { assetPaths } from './assets';
import { modelsFor } from './models';
import { analyzeLayout, directionFor } from './layout';

/**
 * Page segmentation modes worth exposing.
 *
 * Tesseract's default (AUTO) runs full layout analysis, which is right for a
 * page but actively harmful on a single line or a photographed sign: it hunts
 * for columns that are not there and splits the text. Letting the user say what
 * they are looking at is one of the cheapest accuracy improvements available.
 */
export const SEGMENTATION_MODES = [
  { id: 'auto', psm: PSM.AUTO, label: 'Page', hint: 'Full layout analysis (default)' },
  // Same Tesseract mode as `auto`, but reading order is rebuilt from geometry
  // afterwards so columns read in script order — right to left for Uyghur.
  // Opt-in rather than automatic: a table also has gutters, and reading a table
  // column by column is worse than Tesseract's row order.
  { id: 'columns', psm: PSM.AUTO, label: 'Columns', hint: 'Newspapers and books — columns read in script order' },
  { id: 'block', psm: PSM.SINGLE_BLOCK, label: 'Block', hint: 'One uniform block of text' },
  { id: 'line', psm: PSM.SINGLE_LINE, label: 'Line', hint: 'A single line — signs, captions' },
  { id: 'word', psm: PSM.SINGLE_WORD, label: 'Word', hint: 'A single word' },
  { id: 'sparse', psm: PSM.SPARSE_TEXT, label: 'Sparse', hint: 'Scattered text, no layout' },
];

const DEFAULT_MODE = 'auto';

/** Modes that segment a whole page, where skipped lines can happen. */
const RECOVERY_MODES = new Set(['auto', 'columns', 'block']);

/**
 * Workers, kept alive between runs: starting one dominates the cost of a
 * short recognition (it downloads and initialises the WASM core and the
 * traineddata), so reusing them is the difference between a snappy tool and
 * a sluggish one.
 *
 * Usually one worker. While a multi-page document is read, the caller can
 * allow a few (setWorkerPoolSize) so pages are read side by side; each
 * recognition borrows a free worker for its whole run and gives it back.
 *
 * Progress is reported as `onProgress(percent, phase)`: 'load' while a worker
 * starts (and, the first time, downloads the language model), then the
 * worker's `phase` while text is recognised ('read', or 'recover' while
 * skipped lines are re-read).
 *
 * @type {Array<{language: string, worker: import('tesseract.js').Worker|null,
 *   ready: Promise<void>, busy: boolean, onProgress: Function|null, phase: string}>}
 */
const pool = [];
/** Callers waiting for a worker to come free. */
const waiting = [];
let poolSize = 1;

/** How many workers recognitions may use at once (1–4). */
export function setWorkerPoolSize(size) {
  poolSize = Math.max(1, Math.min(4, Math.floor(Number(size) || 1)));
  // Shrinking: let go of idle workers beyond the new size now.
  const idle = pool.filter((h) => !h.busy);
  while (pool.length > poolSize && idle.length) discard(idle.pop());
}

export function getWorkerPoolSize() {
  return poolSize;
}

/**
 * createWorker, but a failed start rejects. tesseract.js 5.1.1 only reports a
 * model that cannot be loaded to `errorHandler` and never settles its promise,
 * which would leave the user waiting for ever.
 */
function startWorker(models, options) {
  return new Promise((resolve, reject) => {
    createWorker(models, 1, {
      ...options,
      errorHandler: (error) => {
        options.errorHandler(error);
        reject(error instanceof Error ? error : new Error(String(error))); // no effect once started
      },
    }).then(resolve, reject);
  });
}

function createHolder(language) {
  const holder = { language, worker: null, busy: true, onProgress: null, phase: 'read' };
  const options = {
    // Self-hosted asset paths when configured; otherwise tesseract.js's CDN
    // defaults. See assets.js for why this is configurable.
    ...assetPaths(),
    logger: (m) => {
      if (typeof holder.onProgress !== 'function') return;
      const percent = Math.round((m.progress ?? 0) * 100);
      if (m.status === 'recognizing text') holder.onProgress(percent, holder.phase);
      else if (/^(loading|initializ)/.test(m.status ?? '')) holder.onProgress(percent, 'load');
    },
    errorHandler: (err) => {
      console.error('Tesseract worker error:', err);
    },
  };
  const { models, langPath } = modelsFor(language);
  holder.ready = (models === language
    ? startWorker(language, options)
    : startWorker(models, { ...options, langPath }).catch((error) => {
      // The pair did not start (no download, too little memory): read with
      // the standard model alone, as before there were two.
      console.warn('Reading with the standard Uyghur model only:', error);
      return startWorker(language, options);
    })
  ).then((worker) => { holder.worker = worker; });
  pool.push(holder);
  return holder;
}

/** Remove a worker from the pool and stop it. */
function discard(holder) {
  const i = pool.indexOf(holder);
  if (i >= 0) pool.splice(i, 1);
  holder.ready.then(() => holder.worker?.terminate()).catch(() => {});
  // A place came free.
  waiting.shift()?.();
}

/**
 * Borrow a worker for `language`: a free one, a new one while the pool has
 * room, or else the next one to come free.
 */
async function acquireWorker(language, onProgress) {
  // Workers for another language are of no use now; stop the idle ones.
  for (const holder of pool.filter((h) => h.language !== language && !h.busy)) discard(holder);
  for (;;) {
    let holder = pool.find((h) => h.language === language && !h.busy);
    if (holder) holder.busy = true;
    else if (pool.length < poolSize) holder = createHolder(language);
    if (holder) {
      holder.onProgress = onProgress;
      holder.phase = 'read';
      try {
        await holder.ready;
      } catch (error) {
        discard(holder);
        throw error;
      }
      return holder;
    }
    await new Promise((resolve) => waiting.push(resolve));
  }
}

/**
 * Make sure one worker for `language` is ready (downloading and caching the
 * language model the first time), without reading anything. Call it before
 * starting several reads at once: otherwise each new worker downloads the
 * model itself on a first run.
 */
export async function warmUpWorker(language, onProgress) {
  const holder = await acquireWorker(language, onProgress);
  releaseWorker(holder);
}

function releaseWorker(holder) {
  holder.busy = false;
  holder.onProgress = null;
  if (pool.length > poolSize) discard(holder);
  else waiting.shift()?.();
}

/**
 * Stop every worker. Call when the page is being unloaded or when memory needs
 * reclaiming; the next `recognize` transparently starts a new one.
 */
export async function terminateWorker() {
  const all = pool.splice(0, pool.length);
  await Promise.all(all.map(async (holder) => {
    try {
      await holder.ready;
      await holder.worker?.terminate();
    } catch {
      // Termination failures are not actionable — the worker is being discarded.
    }
  }));
  while (waiting.length) waiting.shift()();
}

/**
 * Run OCR on an image.
 *
 * @param {string | Blob} image  a data URL, object URL or Blob
 * @param {object} options
 * @param {string} options.language              traineddata code, e.g. 'uig'
 * @param {string} [options.mode]                id from SEGMENTATION_MODES
 * @param {(progress: number, phase: string) => void} [options.onProgress]
 *   percent of the current step, and the step: 'load', 'read' or 'recover'
 * @param {{width: number, height: number}} [options.imageSize]
 * @param {string[]} [options.preprocessSteps]
 * @param {boolean} [options.pdf]                also return a searchable-PDF byte array
 * @param {boolean} [options.recover]            re-read gaps where whole lines were skipped
 *                                               (page/columns/block modes; see recovery.js)
 * @returns {Promise<import('./types').OcrResult & {pdf?: number[]}>}
 */
export async function recognize(image, {
  language = 'uig',
  mode = DEFAULT_MODE,
  onProgress,
  imageSize,
  preprocessSteps,
  pdf = false,
  recover = true,
} = {}) {
  const started = Date.now();
  const segmentation = SEGMENTATION_MODES.find((m) => m.id === mode) ?? SEGMENTATION_MODES[0];
  const holder = await acquireWorker(language, onProgress);
  const { worker } = holder;
  let data;
  try {
    await worker.setParameters({ tessedit_pageseg_mode: segmentation.psm });

    ({ data } = await worker.recognize(
      image,
      {},
      // `blocks` carries the per-word geometry the correction editor needs; the
      // other renderers are skipped because generating them is not free.
      { text: true, blocks: true, hocr: false, tsv: false, pdf },
    ));

    // The searchable PDF Tesseract rendered above does not include recovered
    // lines, so recovery is skipped when the caller asked for it.
    if (recover && !pdf && RECOVERY_MODES.has(segmentation.id)) {
      holder.phase = 'recover';
      data = await recoverMissedLines(worker, image, data, {
        restorePsm: segmentation.psm,
        pixels: await loadGray(image),
      });
    }
  } catch (error) {
    // A failed run (on a phone, usually the WASM heap) may leave the worker
    // unusable: replace it, without stopping the others.
    discard(holder);
    throw error;
  }
  releaseWorker(holder);

  const normalized = applyReadingOrder(attachPunctuation(fixUyghurComma(normalize(data), language), language), {
    mode: segmentation.id,
    direction: directionFor(language),
  });

  return {
    ...normalized,
    language,
    source: 'tesseract',
    mode: segmentation.id,
    durationMs: Date.now() - started,
    imageSize: imageSize ?? { width: 0, height: 0 },
    preprocessSteps: preprocessSteps ?? [],
    recoveredLines: data.recoveredLines ?? 0,
    ...(pdf && data.pdf ? { pdf: data.pdf } : {}),
  };
}

/**
 * Flatten Tesseract's block/paragraph/line/word tree into the flat line list the
 * rest of the app works with, dropping the empty entries Tesseract emits for
 * layout regions that turned out to contain nothing.
 *
 * @param {import('tesseract.js').Page} data
 * @returns {{text: string, confidence: number, lines: import('./types').OcrLine[]}}
 */
export function normalize(data) {
  const lines = [];

  // Tesseract 5 returns geometry under `blocks`; older shapes exposed a flat
  // `lines` array. Accept either so the module is not pinned to one version.
  const rawLines = data.blocks
    ? data.blocks.flatMap((block) => (block.paragraphs ?? []).flatMap((p) => p.lines ?? []))
    : (data.lines ?? []);

  for (const line of rawLines) {
    const words = (line.words ?? [])
      .filter((w) => w.text && w.text.trim())
      .map((w) => ({
        text: w.text,
        confidence: w.confidence ?? 0,
        bbox: toBox(w.bbox),
      }));

    const text = (line.text ?? words.map((w) => w.text).join(' ')).replace(/\n+$/, '');
    if (!text.trim()) continue;

    lines.push({
      text,
      confidence: line.confidence ?? meanConfidence(words),
      bbox: toBox(line.bbox),
      words,
    });
  }

  // Prefer Tesseract's own text: it preserves the layout decisions (paragraph
  // breaks, reading order) that a naive join of the line list would lose.
  const text = typeof data.text === 'string' && data.text.trim()
    ? data.text
    : lines.map((l) => l.text).join('\n');

  return {
    text,
    confidence: Math.round(
      typeof data.confidence === 'number' && data.confidence > 0
        ? data.confidence
        : meanConfidence(lines),
    ),
    lines,
  };
}

/**
 * Rebuild reading order from geometry when the page has several columns.
 *
 * Only the `columns` mode is touched — see SEGMENTATION_MODES for why this is
 * opt-in. A page that turns out to have a single column keeps Tesseract's own
 * text, which carries its paragraph decisions.
 *
 * @param {{text: string, confidence: number, lines: import('./types').OcrLine[]}} result
 * @param {{mode: string, direction: 'rtl'|'ltr'}} options
 */
export function applyReadingOrder(result, { mode, direction }) {
  if (mode !== 'columns') return result;

  const layout = analyzeLayout(result.lines, { direction });
  if (layout.columns < 2) return { ...result, columns: 1 };

  return { ...result, text: layout.text, lines: layout.lines, columns: layout.columns };
}

/**
 * Tesseract's Uyghur model reads the Arabic comma ، as › (U+203A), which
 * Uyghur text never uses. Mapping it back is lossless, and it matters beyond
 * looks: the searchable PDF and every export carry the recognised characters.
 *
 * @template {{text: string, lines: Array<{text: string, words: Array<{text: string}>}>}} T
 * @param {T} result
 * @param {string} language
 * @returns {T}
 */
export function fixUyghurComma(result, language) {
  if (!String(language ?? '').split('+').includes('uig')) return result;
  const fix = (text) => (typeof text === 'string' ? text.replaceAll('›', '،') : text);
  return {
    ...result,
    text: fix(result.text),
    lines: result.lines.map((line) => ({
      ...line,
      text: fix(line.text),
      words: line.words.map((word) => ({ ...word, text: fix(word.text) })),
    })),
  };
}

const LOOSE_MARKS = /(\S)[ \t]+([.،؛؟!:]+)(?=\s|$)/g;
const ONLY_MARKS = /^[.،؛؟!:]+$/;

/**
 * Join closing punctuation to the word before it ("سۆز ." → "سۆز."): Uyghur is
 * written without a space there, but the models often report one. A mark read
 * as a word of its own becomes part of the previous word, box included, so the
 * words and the text stay the same.
 *
 * @template {{text: string, lines: Array<{text: string, words: Array<{text: string, bbox: object}>}>}} T
 * @param {T} result
 * @param {string} language
 * @returns {T}
 */
export function attachPunctuation(result, language) {
  if (!String(language ?? '').split('+').includes('uig')) return result;
  const join = (text) => (typeof text === 'string' ? text.replace(LOOSE_MARKS, '$1$2') : text);
  return {
    ...result,
    text: join(result.text),
    lines: result.lines.map((line) => {
      const words = [];
      for (const word of line.words) {
        const previous = words[words.length - 1];
        if (previous && ONLY_MARKS.test(word.text)) {
          words[words.length - 1] = {
            ...previous,
            text: previous.text + word.text,
            bbox: {
              x0: Math.min(previous.bbox.x0, word.bbox.x0),
              y0: Math.min(previous.bbox.y0, word.bbox.y0),
              x1: Math.max(previous.bbox.x1, word.bbox.x1),
              y1: Math.max(previous.bbox.y1, word.bbox.y1),
            },
          };
        } else words.push(word);
      }
      return { ...line, text: join(line.text), words };
    }),
  };
}

function toBox(bbox) {
  if (!bbox) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return { x0: bbox.x0 ?? 0, y0: bbox.y0 ?? 0, x1: bbox.x1 ?? 0, y1: bbox.y1 ?? 0 };
}

function meanConfidence(items) {
  if (!items.length) return 0;
  return items.reduce((sum, i) => sum + (i.confidence ?? 0), 0) / items.length;
}
