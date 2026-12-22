/**
 * Reading a Uyghur page with the two networks: the way tried first.
 *
 * Tesseract (engine.js) stays for everything else: other languages, the
 * layouts chosen by hand, browsers without WebAssembly, and every page on which
 * something here goes wrong. So `readWithNetworks` never throws: null means
 * "read this page the other way".
 */

import { LINE_READER_PRESET, runPipelineOffThread, toDataUrl, toRaster } from '../../preprocess';
import { rotateDataUrl } from '../../utils/rotateImage';
import { letterCount } from '../fallback';
import { isSupported, readPage, stopReaders, workersFor } from './client';

export { stopReaders };

/** The longest side of the picture the lines are cut from. */
const MAX_EDGE = 3200;
const MAX_EDGE_MOBILE = 2400;

/** Layouts in the settings that this way reads: it finds the columns itself. */
const MODES = new Set(['auto', 'columns']);

/** After this many pages in a row went wrong, the networks are left alone. */
const GIVE_UP_AFTER = 2;
let failures = 0;

export function canReadWithNetworks({ language, mode }) {
  return language === 'uig' && MODES.has(mode) && failures < GIVE_UP_AFTER && isSupported();
}

/**
 * @param {string|Blob} source
 * @param {object} options
 * @param {string} options.language
 * @param {string} options.mode              id of a SEGMENTATION_MODES entry
 * @param {{brightness?: number, contrast?: number, rotation?: number}} [options.adjustments]
 * @param {boolean} [options.straighten]     cut a photographed page out and correct its perspective
 * @param {boolean} [options.mobile]
 * @param {string[]} [options.steps]         what was done to the picture before
 * @param {(percent: number, phase: 'prepare'|'load'|'read') => void} [options.onProgress]
 * @returns {Promise<{result: import('../types').OcrResult, info: object}|null>}
 */
export async function readWithNetworks(source, {
  language, mode, adjustments, straighten = true, mobile = false, steps = [], onProgress,
}) {
  if (!canReadWithNetworks({ language, mode })) return null;
  const started = Date.now();
  try {
    const prepared = await runPipelineOffThread(await toRaster(source), {
      preset: LINE_READER_PRESET, adjustments, straighten, maxEdge: mobile ? MAX_EDGE_MOBILE : MAX_EDGE,
    });
    const { image } = prepared;
    // The picture as it is read, for the word boxes: the original where nothing changed.
    const dataUrl = prepared.steps.length || typeof source !== 'string' ? toDataUrl(image, { type: 'image/jpeg', quality: 0.92 }) : source;
    onProgress?.(100, 'prepare');

    const { turn, ...page } = await readPage(image, { workers: workersFor({ mobile }), onProgress });
    failures = 0;
    if (!letterCount(page.text)) return null;
    const allSteps = [...steps, ...prepared.steps, ...(turn ? [`turned the page by ${90 * turn}°`] : [])];
    const { width, height } = page.imageSize;
    return {
      result: {
        ...page, language, mode, source: 'line-reader', durationMs: Date.now() - started, preprocessSteps: allSteps, recoveredLines: 0,
      },
      info: {
        preset: LINE_READER_PRESET, steps: allSteps, skewAngle: 0, straightened: prepared.straightened, width, height,
        dataUrl: turn ? await rotateDataUrl(dataUrl, 90 * turn) : dataUrl,
      },
    };
  } catch (error) {
    failures += 1;
    console.warn('Reading this page with Tesseract instead:', error);
    return null;
  }
}
