/**
 * Preprocessing pipeline.
 *
 * `runPipeline` is pure: Raster in, Raster out, with a record of every step it
 * took. All canvas/DOM interaction lives in `canvas.js`, which keeps this file
 * unit-testable in Node and makes the decision logic — the part that actually
 * determines OCR accuracy — directly assertable.
 */

import { analyze } from './analyze';
import { removeDotLeaders } from './leaders';
import { deskew as deskewImage } from './deskew';
import { findPage, warpPerspective } from './perspective';
import {
  binarizeGlobal,
  binarizeSauvola,
  brightnessContrast,
  flattenBackground,
  grayscale,
  invert,
  medianFilter,
  paleTextShare,
  pad,
  resize,
  rotate,
  stretchContrast,
} from './ops';

/**
 * Letters shorter than this (type below about 18 px) are read better enlarged,
 * to about TARGET_TEXT_HEIGHT. Taller ones are read worse: measured on rendered
 * pages, doubling 9–16 px type halves the errors, and doubling 32 px type more
 * than triples them. See `measureLetterHeight` for what is measured.
 */
const MIN_TEXT_HEIGHT = 13;
const TARGET_TEXT_HEIGHT = 24;

/** Before a threshold, which leaves no grey edges, type of any size gains from being enlarged. */
const UPSCALE_THRESHOLDED = 2;

/** Never upscale beyond this; past ~3x there is no new information to recover
 * and the memory cost on mobile becomes the binding constraint. */
const MAX_UPSCALE = 3;

/** Hard ceiling on the longest edge of the preprocessed image. Tesseract's WASM
 * heap is the limit here, not the algorithm. */
const MAX_EDGE = 2600;

/**
 * Below this noise estimate, despeckling risks more than it repairs — see the
 * dot-preservation note in `ops.medianFilter`.
 *
 * Calibrated against the synthetic fixtures in `__tests__/fixtures.js`: a clean
 * page measures 0.000, 1% speckle measures 0.008, 3% measures 0.022 and 5%
 * measures 0.033. Sitting the threshold at 0.015 leaves light speckle alone
 * (not worth risking a diacritic over) and catches the rest.
 */
const NOISE_DESPECKLE_THRESHOLD = 0.015;

/** Above this illumination unevenness, a single global threshold cannot be
 * correct across the whole frame. A flat scan measures 0.00; a photo lit
 * noticeably from one side measures 0.15 and up. */
const UNEVEN_ILLUMINATION_THRESHOLD = 0.1;

/**
 * A photo of a page is at least this large (longest side, in pixels). In a smaller
 * picture, such as one word of a sign, what looks like a page is part of the sign.
 */
const MIN_PHOTO = 640;

/** How far inside its outline a photographed page is cut, as a share of its half-width. */
const TRIM = 0.015;

/** Above this unevenness the light is evened out. A flat scan measures 0.00. */
const EVEN_LIGHT_THRESHOLD = 0.04;

/** Pages with more pale-on-dark text than this are thresholded instead. */
const MAX_PALE_TEXT = 0.04;

export const PRESETS = /** @type {const} */ ([
  'auto',
  'document',
  'photo',
  'screenshot',
  'handwriting',
  'none',
]);

/** Not a choice in the settings: what the line reader gets (see runPipeline, 1c). */
export const LINE_READER_PRESET = 'lines';

/**
 * @typedef {object} PreprocessOptions
 * @property {typeof PRESETS[number] | typeof LINE_READER_PRESET} [preset='auto']
 * @property {{brightness?: number, contrast?: number, rotation?: number}} [adjustments]
 *   The user's manual slider values, baked into the pixels handed to OCR.
 * @property {boolean} [deskew]      force on/off, overriding the preset
 * @property {boolean} [denoise]     force on/off, overriding the preset
 * @property {boolean} [binarize]    force on/off, overriding the preset
 * @property {boolean} [upscale]     force on/off, overriding the preset
 * @property {boolean} [straighten]  find a photographed page and correct its
 *   perspective (default on, except for the 'screenshot' and 'none' presets)
 * @property {number} [maxEdge]
 */

/**
 * @typedef {object} PreprocessResult
 * @property {import('./raster').Raster} image
 * @property {string[]} steps        human-readable log of what was applied
 * @property {import('./analyze').ImageStats|null} stats  null for the line reader, which needs none
 * @property {number} skewAngle      degrees corrected (0 when none)
 * @property {string} preset         the preset actually resolved and used
 * @property {number[][]|null} straightened  the page's corners in the input
 *   (clockwise from top-left) when the page was straightened, else null
 */

/**
 * Resolve `auto` into a concrete preset using the measured image statistics.
 *
 * @param {import('./analyze').ImageStats} stats
 * @returns {typeof PRESETS[number]}
 */
export function resolvePreset(stats) {
  const illumination = stats.illumination ?? 0;

  // Camera captures: uneven illumination across the frame, or sensor grain.
  // Checked first, because a photo can also be high-contrast and sparse and
  // would otherwise be mistaken for a screenshot.
  if (illumination > UNEVEN_ILLUMINATION_THRESHOLD || stats.noise > NOISE_DESPECKLE_THRESHOLD) {
    return 'photo';
  }
  // Screenshots and digital exports: evenly lit, high contrast, sparse ink and
  // no speckle. Binarising these only discards antialiasing that helps.
  if (stats.noise < 0.005 && stats.contrast > 0.85 && stats.darkRatio < 0.35) {
    return 'screenshot';
  }
  return 'document';
}

/**
 * Per-preset op selection. Split out from `runPipeline` so the policy is
 * readable in one place and can be asserted directly in tests.
 *
 * @param {typeof PRESETS[number]} preset
 * @param {import('./analyze').ImageStats} stats
 */
function planFor(preset, stats) {
  switch (preset) {
    case 'screenshot':
      return {
        deskew: false,
        binarize: false,
        denoise: false,
        upscale: true,
        sauvola: null,
      };
    case 'photo':
      return {
        deskew: true,
        even: true,
        binarize: false, // see `document`
        denoise: stats.noise > NOISE_DESPECKLE_THRESHOLD,
        upscale: true,
        // A wider window tolerates the slow illumination gradients typical of
        // a hand-held capture without chasing local stroke detail.
        sauvola: { window: 41, k: 0.25 },
      };
    case 'handwriting':
      return {
        deskew: true,
        // Handwritten strokes vary in weight far more than type; a global
        // threshold keeps light pen pressure from dropping out entirely, which
        // adaptive thresholding tends to do at stroke ends.
        binarize: true,
        denoise: false,
        upscale: true,
        sauvola: null,
      };
    case 'none':
      return { deskew: false, binarize: false, denoise: false, upscale: false, sauvola: null };
    case 'document':
    default:
      return {
        deskew: true,
        even: true,
        // Black and white throws away the grey edges of the letters, and on
        // faded pages the letters themselves: measured, it made five times as
        // many wrong words there. The model was trained on grey.
        binarize: false,
        denoise: stats.noise > NOISE_DESPECKLE_THRESHOLD,
        upscale: true,
        sauvola: { window: 25, k: 0.2 },
      };
  }
}

/**
 * Compute the upscale factor needed to bring text to `TARGET_TEXT_HEIGHT`,
 * clamped by `MAX_UPSCALE` and the output size ceiling.
 *
 * @returns {number} 1 when no upscale is warranted
 */
export function upscaleFactor(stats, maxEdge = MAX_EDGE) {
  if (!stats.textHeight || stats.textHeight <= 0) return 1;
  if (stats.textHeight >= MIN_TEXT_HEIGHT) return 1;

  const wanted = Math.min(MAX_UPSCALE, TARGET_TEXT_HEIGHT / stats.textHeight);
  const longestEdge = Math.max(stats.width, stats.height);
  const allowed = maxEdge / longestEdge;
  const factor = Math.min(wanted, allowed);
  return factor > 1.05 ? factor : 1;
}

/**
 * Run the preprocessing pipeline.
 *
 * @param {import('./raster').Raster} input
 * @param {PreprocessOptions} [options]
 * @returns {PreprocessResult}
 */
export function runPipeline(input, options = {}) {
  const {
    preset: requestedPreset = 'auto',
    adjustments = {},
    maxEdge = MAX_EDGE,
  } = options;

  const steps = [];
  let img = input;

  // 1. User adjustments first, on the original colour data — these represent an
  //    explicit instruction from the operator and everything downstream should
  //    measure the image as they intend it to be read. Until now these sliders
  //    only affected the CSS preview and were silently dropped before OCR.
  const rotation = Number(adjustments.rotation) || 0;
  if (rotation % 360 !== 0) {
    img = rotate(img, rotation);
    steps.push(`rotate ${rotation}deg (manual)`);
  }
  const brightness = Number(adjustments.brightness ?? 100);
  const contrast = Number(adjustments.contrast ?? 100);
  if (brightness !== 100 || contrast !== 100) {
    img = brightnessContrast(img, { brightness, contrast });
    steps.push(`brightness ${brightness}% / contrast ${contrast}% (manual)`);
  }

  // 1b. A page photographed at an angle: cut it out of the photo and correct
  //     the perspective, before anything is measured, so the statistics below
  //     describe the page and not the table around it.
  let straightened = null;
  const isPhoto = Math.max(img.width, img.height) >= MIN_PHOTO;
  if (options.straighten !== false && isPhoto && requestedPreset !== 'none' && requestedPreset !== 'screenshot') {
    const page = findPage(img);
    if (page) {
      // A little inside the outline: a sliver of table left along the edge
      // makes Tesseract's layout analysis drop lines.
      const [cx, cy] = [0, 1].map((i) => page.corners.reduce((s, c) => s + c[i], 0) / 4);
      const inside = page.corners.map(([x, y]) => [x + (cx - x) * TRIM, y + (cy - y) * TRIM]);
      img = warpPerspective(img, inside, { maxEdge: Math.max(maxEdge, 3000) });
      straightened = page.corners;
      steps.push(`straighten page (perspective corrected; the page filled ${Math.round(page.coverage * 100)}% of the photo)`);
    }
  }

  // 1c. The line reader (src/ocr/neural) was taught on pictures as they come,
  //     with their colours, shadows and grain. Cleaning would only take away.
  if (requestedPreset === LINE_READER_PRESET) {
    const factor = maxEdge / Math.max(img.width, img.height);
    if (factor < 1) {
      img = resize(img, img.width * factor, img.height * factor);
      steps.push(`downscale to ${maxEdge}px max edge`);
    }
    return { image: img, steps, stats: null, skewAngle: 0, preset: requestedPreset, straightened };
  }

  // 2. Measure, then decide.
  let stats = analyze(img);
  const preset = requestedPreset === 'auto' ? resolvePreset(stats) : requestedPreset;

  // 2b. Shadows: even out the light before anything else is decided, because a
  //     shadow upsets every later measurement (threshold, polarity, skew, size).
  steps.push(`preset: ${preset}${requestedPreset === 'auto' ? ' (auto-detected)' : ''}`);
  const uneven = stats.illumination > EVEN_LIGHT_THRESHOLD;
  let evened = planFor(preset, stats).even || (uneven && preset !== 'none' && requestedPreset !== 'screenshot');
  let paleText = false;
  if (evened) {
    const { illumination } = stats;
    const before = img;
    img = flattenBackground(before);
    stats = analyze(img);
    // Half in shadow, a page can look light-on-dark. Still so in even light?
    // Then it is, and the paper has to be found on the negative.
    if (stats.likelyInverted) {
      img = flattenBackground(invert(before));
      stats = analyze(img);
      steps.push('invert (light-on-dark detected)');
    }
    // Panels with pale text on a page of dark text: evening out the light
    // cannot serve both, a threshold that looks at each region can.
    paleText = paleTextShare(img) > MAX_PALE_TEXT;
    if (paleText) {
      img = before;
      stats = analyze(img);
      evened = false;
    } else {
      img = stretchContrast(img);
      steps.push(`even out the light (unevenness ${illumination.toFixed(2)})`);
    }
    stats = { ...stats, illumination };
  }

  if (preset === 'none') {
    return { image: img, steps, stats, skewAngle: 0, preset, straightened };
  }

  const plan = planFor(preset, stats);
  if (evened) plan.deskew = true;
  if (paleText) plan.binarize = true;
  // Explicit overrides win over the preset's defaults.
  for (const key of ['deskew', 'denoise', 'binarize', 'upscale']) {
    if (typeof options[key] === 'boolean') plan[key] = options[key];
  }

  // 3. Grayscale. Colour carries no signal for text recognition and every
  //    subsequent op is cheaper on one channel.
  img = grayscale(img);
  steps.push('grayscale');

  // 4. Polarity. Light-on-dark material must be flipped before thresholding.
  if (stats.likelyInverted) {
    img = invert(img);
    steps.push('invert (light-on-dark detected)');
  }

  // 5. Deskew while the image is still continuous-tone: rotating after
  //    binarisation produces ragged, partially-grey strokes.
  let skewAngle = 0;
  if (plan.deskew) {
    const result = deskewImage(img);
    img = result.image;
    skewAngle = result.angle;
    if (skewAngle !== 0) steps.push(`deskew ${skewAngle.toFixed(2)}deg`);
  }

  // 6. Upscale before thresholding so the threshold decision is made on
  //    interpolated, smoother strokes rather than on a blocky original.
  if (plan.upscale) {
    let factor = upscaleFactor(stats, maxEdge);
    if (plan.binarize && stats.textHeight) {
      factor = Math.max(factor, Math.min(UPSCALE_THRESHOLDED, maxEdge / Math.max(img.width, img.height)));
    }
    if (factor > 1) {
      img = resize(img, img.width * factor, img.height * factor);
      steps.push(`upscale ${factor.toFixed(2)}x (text height ~${stats.textHeight}px)`);
    }
  }

  // 7. Threshold.
  if (plan.binarize) {
    if (plan.sauvola) {
      // Scale the window with the image so it always spans a few strokes.
      const window = Math.max(15, Math.round(plan.sauvola.window * Math.max(1, img.height / 1000)) | 1);
      // Polarity is decided per region, so pale text on a coloured page is
      // kept even where the page as a whole is not "mostly dark".
      img = binarizeSauvola(img, { window, k: plan.sauvola.k, polarity: 'auto' });
      steps.push(`binarize sauvola (window ${window}, k ${plan.sauvola.k})`);
    } else {
      img = binarizeGlobal(img);
      steps.push('binarize otsu');
    }
  }

  // 8. Despeckle, only when the noise estimate justifies the risk to the dots
  //    that distinguish Uyghur letterforms.
  if (plan.denoise) {
    img = medianFilter(img, 1);
    steps.push(`despeckle 3x3 (noise ${stats.noise.toFixed(3)})`);
  }

  // 8b. Dot leaders (tables of contents), which Tesseract reads as symbols
  //     that spill into the words beside them.
  if (preset !== 'none') {
    const cleaned = removeDotLeaders(img);
    if (cleaned.leaders) {
      img = cleaned.image;
      steps.push(`remove ${cleaned.leaders} dot leader${cleaned.leaders === 1 ? '' : 's'}`);
    }
  }

  // 9. Quiet border for layout analysis.
  const border = Math.max(8, Math.round(Math.min(img.width, img.height) * 0.01));
  img = pad(img, border);
  steps.push(`pad ${border}px`);

  // 10. Final size guard.
  const longest = Math.max(img.width, img.height);
  if (longest > maxEdge) {
    const factor = maxEdge / longest;
    img = resize(img, img.width * factor, img.height * factor);
    steps.push(`downscale to ${maxEdge}px max edge`);
  }

  return { image: img, steps, stats, skewAngle, preset, straightened };
}
