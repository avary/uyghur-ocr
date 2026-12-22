/**
 * Image analysis heuristics.
 *
 * These functions never modify the image — they only measure it. The `auto`
 * preset in `pipeline.js` uses the resulting `ImageStats` to decide which ops
 * are worth applying, which matters because every op has a failure mode:
 * over-aggressive denoising destroys the dots that distinguish Uyghur letters,
 * unnecessary binarisation throws away antialiasing that helps on clean
 * screenshots, and needless upscaling just burns time and memory.
 */

import { toGrayArray } from './raster';
import { otsuThreshold } from './ops';

/**
 * @typedef {object} ImageStats
 * @property {number} width
 * @property {number} height
 * @property {number} threshold      Otsu threshold (0-255)
 * @property {number} darkRatio      fraction of pixels below the threshold
 * @property {boolean} likelyInverted true when the image reads as light-on-dark
 * @property {number} noise          0..1 estimate of speckle
 * @property {number} textHeight     typical height of the letters in pixels (0 if undetected)
 * @property {number} lineCount      number of detected text bands
 * @property {number} contrast       normalised spread of the intensity histogram
 * @property {number} illumination   0..1 unevenness of lighting across the frame
 */

/**
 * Measure the properties the pipeline needs to make its decisions.
 * Analysis runs on a downscaled copy where the caller provides one; the stats
 * are all ratios or pixel counts relative to the raster passed in.
 *
 * @param {import('./raster').Raster} img
 * @returns {ImageStats}
 */
export function analyze(img) {
  const { width, height } = img;
  const gray = toGrayArray(img);
  const threshold = otsuThreshold(img);

  let dark = 0;
  let min = 255;
  let max = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    if (v <= threshold) dark++;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const darkRatio = dark / gray.length;

  // Text on a page covers a minority of the pixels. When the "dark" class is
  // the majority, the polarity is almost certainly reversed.
  const likelyInverted = darkRatio > 0.55;

  return {
    width,
    height,
    threshold,
    darkRatio,
    likelyInverted,
    noise: estimateNoise(gray, width, height, threshold),
    textHeight: measureLetterHeight(gray, width, height, threshold, likelyInverted),
    lineCount: countTextBands(gray, width, height, threshold, likelyInverted),
    contrast: (max - min) / 255,
    illumination: estimateIllumination(gray, width, height),
  };
}

/**
 * Estimate speckle as the share of pixels that disagree with all four of their
 * 4-neighbours.
 *
 * Both polarities count. Scanner and sensor noise produces dark specks on paper
 * *and* light pinholes inside strokes, and an earlier version of this function
 * that only counted isolated foreground pixels systematically under-reported
 * noise on heavy type, because most of the damage landed inside the ink where
 * it could not be seen.
 *
 * Normalising by the total pixel count rather than by the foreground count
 * keeps the figure comparable between sparse and dense pages.
 *
 * @returns {number} 0..1
 */
function estimateNoise(gray, width, height, threshold) {
  if (width < 3 || height < 3) return 0;
  const isFg = (x, y) => gray[y * width + x] <= threshold;

  let isolated = 0;
  const considered = (width - 2) * (height - 2);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const self = isFg(x, y);
      if (
        isFg(x - 1, y) !== self
        && isFg(x + 1, y) !== self
        && isFg(x, y - 1) !== self
        && isFg(x, y + 1) !== self
      ) {
        isolated++;
      }
    }
  }
  return considered === 0 ? 0 : isolated / considered;
}

/**
 * Estimate how unevenly the frame is lit, by comparing the paper level between
 * tiles of a 4x4 grid.
 *
 * The paper level of a tile is taken as its 90th intensity percentile — high
 * enough to ignore the ink, low enough to ignore specular highlights. A flat
 * scan gives near-zero variation; a hand-held photo lit from one side gives a
 * large one.
 *
 * This is the signal that should drive the choice of adaptive over global
 * thresholding. Global min/max contrast cannot substitute for it: a page with
 * both a deep shadow and a blown highlight has excellent global contrast and is
 * still exactly the case a single threshold cannot handle.
 *
 * @returns {number} 0..1
 */
function estimateIllumination(gray, width, height) {
  const GRID = 4;
  if (width < GRID * 2 || height < GRID * 2) return 0;

  let min = Infinity;
  let max = -Infinity;
  for (let gy = 0; gy < GRID; gy++) {
    const y0 = Math.floor((gy * height) / GRID);
    const y1 = Math.floor(((gy + 1) * height) / GRID);
    for (let gx = 0; gx < GRID; gx++) {
      const x0 = Math.floor((gx * width) / GRID);
      const x1 = Math.floor(((gx + 1) * width) / GRID);

      const hist = new Uint32Array(256);
      let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          hist[gray[y * width + x]]++;
          n++;
        }
      }
      if (n === 0) continue;

      const target = n * 0.9;
      let acc = 0;
      let paper = 255;
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (acc >= target) {
          paper = v;
          break;
        }
      }
      if (paper < min) min = paper;
      if (paper > max) max = paper;
    }
  }
  return max <= min ? 0 : (max - min) / 255;
}

/** Pieces taller than this share of the page are pictures or frames, not letters. */
const MAX_LETTER_SHARE = 0.3;

/**
 * How tall the type is: three quarters of the connected pieces of ink, each
 * counted by its width, are no taller than this. Counting by width makes words
 * outweigh dots and specks; three quarters rather than half, because the broken
 * ink of old print falls into small pieces. In Uyghur a piece is a run of joined
 * letters, about 0.7 of the type size.
 *
 * Measured on pieces rather than on rows of ink, because the dense part of a
 * line of Uyghur is a thin band at the baseline: rows made 32 px type look 5 px
 * tall, and pages were enlarged for nothing, which more than tripled the errors.
 */
function measureLetterHeight(gray, width, height, threshold, inverted) {
  const ink = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) ink[i] = (gray[i] <= threshold) !== inverted ? 1 : 0;

  const widthAt = new Float64Array(height + 1); // summed widths, by piece height
  let total = 0;
  const stack = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start]) continue;
    ink[start] = 0;
    stack.push(start);
    let x0 = width; let x1 = 0; let y0 = height; let y1 = 0;
    while (stack.length) {
      const p = stack.pop();
      const x = p % width;
      const y = (p - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && ink[p - 1]) { ink[p - 1] = 0; stack.push(p - 1); }
      if (x < width - 1 && ink[p + 1]) { ink[p + 1] = 0; stack.push(p + 1); }
      if (y > 0 && ink[p - width]) { ink[p - width] = 0; stack.push(p - width); }
      if (y < height - 1 && ink[p + width]) { ink[p + width] = 0; stack.push(p + width); }
    }
    const h = y1 - y0 + 1;
    if (h < 3 || h > height * MAX_LETTER_SHARE) continue;
    widthAt[h] += x1 - x0 + 1;
    total += x1 - x0 + 1;
  }
  let seen = 0;
  for (let h = 0; h <= height; h++) {
    seen += widthAt[h];
    if (total && seen >= total * 0.75) return h;
  }
  return 0;
}

/**
 * Count the horizontal text bands in the ink-per-row profile.
 *
 * @returns {number}
 */
function countTextBands(gray, width, height, threshold, inverted) {
  const rowInk = new Float64Array(height);
  for (let y = 0; y < height; y++) {
    let count = 0;
    for (let x = 0; x < width; x++) {
      const isDark = gray[y * width + x] <= threshold;
      if (inverted ? !isDark : isDark) count++;
    }
    rowInk[y] = count / width;
  }

  // A row belongs to a text band when its ink exceeds a fraction of the peak.
  // Using a share of the maximum rather than a fixed constant keeps this stable
  // across light and heavy typefaces.
  let peak = 0;
  for (let y = 0; y < height; y++) if (rowInk[y] > peak) peak = rowInk[y];
  if (peak === 0) return 0;

  const cutoff = peak * 0.25;
  const bands = [];
  let start = -1;
  for (let y = 0; y < height; y++) {
    const active = rowInk[y] >= cutoff;
    if (active && start === -1) start = y;
    if (!active && start !== -1) {
      bands.push(y - start);
      start = -1;
    }
  }
  if (start !== -1) bands.push(height - start);

  // Single-pixel bands are rules, borders or noise, not lines of type.
  return bands.filter((h) => h >= 2).length;
}
