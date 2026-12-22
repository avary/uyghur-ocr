/**
 * Reading a Uyghur page with the two networks: the way tried first.
 *
 * Tesseract (engine.js) stays for everything else: other languages, a clean-up
 * chosen by hand, browsers without WebAssembly, and every page on which
 * something here goes wrong. So `readWithNetworks` never throws: null means
 * "read this page the other way".
 */

import { LINE_READER_PRESET, runPipelineOffThread, toDataUrl, toRaster } from '../../preprocess';
import { rotateDataUrl } from '../../utils/rotateImage';
import { letterCount } from '../fallback';
import { isSupported, readPage, stopReaders, warmUp, workersFor } from './client';

export { stopReaders };

/** The longest side of the picture the lines are cut from. */
const MAX_EDGE = 3200;
const MAX_EDGE_MOBILE = 2400;

/** Clean-ups in the settings that leave the picture as it is. The others were made for Tesseract. */
const CLEANUPS = new Set(['auto', 'none']);

/**
 * What the layouts in the settings mean here. The lines and the columns are
 * found anyway, so only one makes a difference.
 */
const LAYOUTS = { block: { across: true } };

/** After this many pages in a row went wrong, the networks are left alone. */
const GIVE_UP_AFTER = 2;
let failures = 0;

/** @param {{language: string, cleanup?: string}} options  cleanup: a clean-up preset from the settings */
export function canReadWithNetworks({ language, cleanup = 'auto' }) {
  return language === 'uig' && CLEANUPS.has(cleanup) && failures < GIVE_UP_AFTER && isSupported();
}

/** Somebody has chosen a picture: load the networks while they look at it. */
export function warmReader(options) {
  if (canReadWithNetworks(options)) warmUp();
}

/**
 * @param {string|Blob} source
 * @param {object} options
 * @param {string} options.language
 * @param {string} [options.mode]            id of a SEGMENTATION_MODES entry
 * @param {string} [options.cleanup]         a clean-up preset from the settings
 * @param {{brightness?: number, contrast?: number, rotation?: number}} [options.adjustments]
 * @param {boolean} [options.straighten]     cut a photographed page out and correct its perspective
 * @param {boolean} [options.mobile]
 * @param {string[]} [options.steps]         what was done to the picture before
 * @param {(percent: number, phase: 'prepare'|'load'|'read') => void} [options.onProgress]
 * @returns {Promise<{result: import('../types').OcrResult, info: object}|null>}
 */
export async function readWithNetworks(source, {
  language, mode = 'auto', cleanup, adjustments, straighten = true, mobile = false, steps = [], onProgress,
}) {
  if (!canReadWithNetworks({ language, cleanup })) return null;
  const started = Date.now();
  try {
    const prepared = await runPipelineOffThread(await toRaster(source), {
      preset: LINE_READER_PRESET, adjustments, straighten, maxEdge: mobile ? MAX_EDGE_MOBILE : MAX_EDGE,
    });
    const { image } = prepared;
    // The picture as it is read, for the word boxes: the original where nothing changed.
    const dataUrl = prepared.steps.length || typeof source !== 'string' ? toDataUrl(image, { type: 'image/jpeg', quality: 0.92 }) : source;
    onProgress?.(100, 'prepare');

    const { turn, ...page } = await readPage(image, { ...LAYOUTS[mode], workers: workersFor({ mobile }), onProgress });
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
