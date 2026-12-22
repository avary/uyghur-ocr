/**
 * Public entry point for image preprocessing.
 *
 * Consumers should import from here rather than reaching into the internal
 * modules, so the op-level API stays free to change.
 */

import { toRaster, toDataUrl } from './canvas';
import { PRESETS } from './pipeline';
import { runPipelineOffThread } from './offthread';

export { LINE_READER_PRESET, PRESETS, runPipeline, resolvePreset, upscaleFactor } from './pipeline';
export { analyze } from './analyze';
export { estimateSkew, deskew } from './deskew';
export { findPage, warpPerspective, pageAspect } from './perspective';
export { toRaster, toDataUrl, toBlob, downscaleToDataUrl, getDimensions } from './canvas';
export { runPipelineOffThread } from './offthread';
export { createRaster, rasterFromGray, toGrayArray } from './raster';

/**
 * Human-readable preset labels for the UI.
 * @type {Record<string, {label: string, hint: string}>}
 */
export const PRESET_LABELS = {
  auto: { label: 'Auto', hint: 'Inspect the image and choose' },
  document: { label: 'Scan', hint: 'Flatbed scans and clean pages' },
  photo: { label: 'Photo', hint: 'Phone photos, uneven lighting' },
  screenshot: { label: 'Screen', hint: 'Screenshots and digital exports' },
  handwriting: { label: 'Handwriting', hint: 'Pen and ink, variable stroke weight' },
  none: { label: 'Off', hint: 'Send the image untouched' },
};

/**
 * Preprocess an image source and return a data URL ready for the OCR engine.
 *
 * Decoding and encoding need a canvas and stay on the main thread; the
 * pipeline itself — the expensive part — runs in a Web Worker when available.
 *
 * @param {string | Blob} source
 * @param {import('./pipeline').PreprocessOptions} [options]
 * @returns {Promise<{dataUrl: string, steps: string[], stats: import('./analyze').ImageStats, skewAngle: number, preset: string, width: number, height: number}>}
 */
export async function preprocessImage(source, options = {}) {
  const raster = await toRaster(source);
  const result = await runPipelineOffThread(raster, options);
  return {
    dataUrl: toDataUrl(result.image, { type: 'image/png' }),
    steps: result.steps,
    stats: result.stats,
    skewAngle: result.skewAngle,
    preset: result.preset,
    straightened: result.straightened ?? null,
    width: result.image.width,
    height: result.image.height,
  };
}

/**
 * Convenience guard for callers that want to know whether a preset name is one
 * the pipeline understands before persisting it.
 * @param {string} value
 */
export function isValidPreset(value) {
  return PRESETS.includes(value);
}
