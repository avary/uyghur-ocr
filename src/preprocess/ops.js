/**
 * Pure, single-purpose image operations used by the preprocessing pipeline.
 *
 * Every op takes a Raster and returns a NEW Raster; none mutate their input.
 * Keeping them pure is what lets `pipeline.js` compose them in different orders
 * per preset, and lets the test suite assert on each one in isolation.
 */

import { createRaster, rasterFromGray, toGrayArray } from './raster';

/**
 * Convert to grayscale, keeping RGBA layout (R=G=B=luminance).
 * @param {import('./raster').Raster} img
 */
export function grayscale(img) {
  return rasterFromGray(img.width, img.height, toGrayArray(img));
}

/**
 * Apply brightness/contrast using the same maths as the CSS `filter` shorthand,
 * so that baking the user's slider values into the OCR input produces an image
 * that matches what the preview showed them.
 *
 * CSS defines brightness() as a linear multiplier and contrast() as
 * `v * amount + (0.5 - 0.5 * amount)` on normalised values.
 *
 * @param {import('./raster').Raster} img
 * @param {{brightness?: number, contrast?: number}} opts percentages, 100 = unchanged
 */
export function brightnessContrast(img, { brightness = 100, contrast = 100 } = {}) {
  const b = brightness / 100;
  const c = contrast / 100;
  const intercept = (0.5 - 0.5 * c) * 255;
  const out = createRaster(img.width, img.height);
  const src = img.data;
  const dst = out.data;
  // Precompute the full transfer curve: 256 entries beats a multiply per pixel.
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = v * b * c + intercept;
  for (let p = 0; p < src.length; p += 4) {
    dst[p] = lut[src[p]];
    dst[p + 1] = lut[src[p + 1]];
    dst[p + 2] = lut[src[p + 2]];
    dst[p + 3] = src[p + 3];
  }
  return out;
}

/**
 * Otsu's method: the global threshold that maximises between-class variance.
 * @param {import('./raster').Raster} img
 * @returns {number} threshold in 0..255
 */
export function otsuThreshold(img) {
  const gray = toGrayArray(img);
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;

  const total = gray.length;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];

  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 127;
  for (let v = 0; v < 256; v++) {
    wB += hist[v];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += v * hist[v];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      threshold = v;
    }
  }
  return threshold;
}

/**
 * Global threshold to pure black/white.
 * @param {import('./raster').Raster} img
 * @param {number} [threshold] defaults to Otsu
 */
export function binarizeGlobal(img, threshold = otsuThreshold(img)) {
  const gray = toGrayArray(img);
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = gray[i] > threshold ? 255 : 0;
  return rasterFromGray(img.width, img.height, out);
}

/** The paper is estimated on a copy whose shorter edge is about this many pixels. */
const PAPER_GRID = 320;
/** Half the window, on that copy: wider than the thickest letters. */
const PAPER_REACH = 14;
/** Where full white starts, as a share of the way from the paper to the ink. */
const WHITE_POINT = 0.2;
/** Paper darker than this share of the brightest is not brightened fully (a table, a black edge). */
const PAPER_FLOOR = 0.3;

/**
 * Even out the light: divide the page by the brightness of its own paper, so
 * shadows and yellowed areas come out white and only the ink stays dark. For
 * dark ink on lighter paper only; see `paleTextShare`.
 *
 * The paper is the page with everything thin and dark removed: the brightest
 * value in a window, then the darkest of those (a morphological closing). The
 * second step puts a shadow's edge back where it was, so no dark rim is left
 * along it.
 *
 * Grey edges are kept: the recognition model reads them better than the hard
 * black and white of a threshold.
 *
 * @param {import('./raster').Raster} img
 */
export function flattenBackground(img) {
  const { width, height } = img;
  const gray = toGrayArray(img);
  const k = Math.max(1, Math.round(Math.min(width, height) / PAPER_GRID));
  const w = Math.max(1, Math.ceil(width / k));
  const h = Math.max(1, Math.ceil(height / k));

  // Shrink by averaging k×k blocks, so single noisy pixels do not count.
  const small = new Float32Array(w * h);
  const count = new Uint32Array(w * h);
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / k) * w;
    for (let x = 0; x < width; x++) {
      const i = row + Math.floor(x / k);
      small[i] += gray[y * width + x];
      count[i] += 1;
    }
  }
  for (let i = 0; i < small.length; i++) small[i] /= count[i];

  const brighter = slide(small, w, h, PAPER_REACH, 'max');
  const paper = slide(slide(brighter, w, h, PAPER_REACH, 'min'), w, h, 1, 'mean');

  let brightest = 0;
  for (const v of paper) if (v > brightest) brightest = v;
  const floor = Math.max(1, brightest * PAPER_FLOOR);

  const out = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(h - 1, Math.max(0, (y + 0.5) / k - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(h - 1, y0 + 1);
    const wy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = Math.min(w - 1, Math.max(0, (x + 0.5) / k - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(w - 1, x0 + 1);
      const wx = sx - x0;
      const top = paper[y0 * w + x0] * (1 - wx) + paper[y0 * w + x1] * wx;
      const bottom = paper[y1 * w + x0] * (1 - wx) + paper[y1 * w + x1] * wx;
      const level = Math.max(floor, top * (1 - wy) + bottom * wy);
      out[y * width + x] = 255 * (gray[y * width + x] / level);
    }
  }
  return rasterFromGray(width, height, out);
}

/**
 * Full contrast for a page in even light: typical ink becomes black, the paper
 * and its grain white, and the grey edges of the letters keep their place in
 * between.
 *
 * @param {import('./raster').Raster} img
 */
export function stretchContrast(img) {
  const gray = toGrayArray(img);
  const threshold = otsuThreshold(img);
  let inkSum = 0;
  let inkCount = 0;
  let paperSum = 0;
  for (const v of gray) {
    if (v <= threshold) { inkSum += v; inkCount++; } else paperSum += v;
  }
  const paperCount = gray.length - inkCount;
  if (!inkCount || !paperCount) return rasterFromGray(img.width, img.height, gray);
  const black = inkSum / inkCount;
  const paper = paperSum / paperCount;
  const white = paper - WHITE_POINT * (paper - black);
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = ((gray[i] - black) / (white - black)) * 255;
  return rasterFromGray(img.width, img.height, out);
}

/** Ground lighter than this is paper, whatever lies on it. */
const PALE_TEXT_GROUND = 170;

/**
 * Share of a page in even light, 0..1, that holds pale text on a darker ground
 * (a coloured panel, a cover).
 *
 * @param {import('./raster').Raster} img
 */
export function paleTextShare(img) {
  const { width, height } = img;
  const gray = toGrayArray(img);
  const { tiles, cols, size } = lightTextTiles(gray, width, height, Math.max(24, Math.min(width, height) / 30));
  let pale = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (!tiles[i]) continue;
    const x0 = (i % cols) * size;
    const y0 = Math.floor(i / cols) * size;
    let sum = 0;
    let n = 0;
    for (let y = y0; y < Math.min(height, y0 + size); y++) {
      for (let x = x0; x < Math.min(width, x0 + size); x++) { sum += gray[y * width + x]; n++; }
    }
    if (sum / n < PALE_TEXT_GROUND) pale++;
  }
  return pale / tiles.length;
}

/** The largest, smallest or mean value within r cells, along rows, then along columns. */
function slide(values, w, h, r, what) {
  const line = (from, to, start, step, n) => {
    for (let i = 0; i < n; i++) {
      const last = Math.min(n - 1, i + r);
      const first = Math.max(0, i - r);
      let acc = from[start + first * step];
      for (let j = first + 1; j <= last; j++) {
        const v = from[start + j * step];
        if (what === 'mean') acc += v;
        else if (what === 'max' ? v > acc : v < acc) acc = v;
      }
      to[start + i * step] = what === 'mean' ? acc / (last - first + 1) : acc;
    }
  };
  const rows = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) line(values, rows, y * w, 1, w);
  for (let x = 0; x < w; x++) line(rows, out, x, w, h);
  return out;
}

/**
 * Sauvola local adaptive thresholding, computed in O(n) via integral images.
 *
 *   T(x,y) = m(x,y) * (1 + k * (s(x,y) / R - 1))
 *
 * This is the right default for photographs of pages: it tolerates uneven
 * lighting and page curl, where a single global threshold either eats light
 * strokes or floods shadowed corners with black.
 *
 * @param {import('./raster').Raster} img
 * @param {{window?: number, k?: number, r?: number}} opts
 */
export function binarizeSauvola(img, { window = 25, k = 0.2, r = 128, polarity = 'dark' } = {}) {
  const { width, height } = img;
  const gray = toGrayArray(img);

  // Integral images of intensity and squared intensity, with a zero row/column
  // border so that any window sum is four lookups with no bounds branching.
  const iw = width + 1;
  const ih = height + 1;
  const sum = new Float64Array(iw * ih);
  const sqSum = new Float64Array(iw * ih);
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    let rowSq = 0;
    for (let x = 0; x < width; x++) {
      const v = gray[y * width + x];
      rowSum += v;
      rowSq += v * v;
      sum[(y + 1) * iw + (x + 1)] = sum[y * iw + (x + 1)] + rowSum;
      sqSum[(y + 1) * iw + (x + 1)] = sqSum[y * iw + (x + 1)] + rowSq;
    }
  }

  const half = Math.max(1, Math.floor(window / 2));
  const light = polarity === 'auto' ? lightTextTiles(gray, width, height, window) : null;
  const out = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height - 1, y + half);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width - 1, x + half);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);

      const a = y1 + 1;
      const b = y0;
      const c = x1 + 1;
      const d = x0;
      const s = sum[a * iw + c] - sum[b * iw + c] - sum[a * iw + d] + sum[b * iw + d];
      const sq = sqSum[a * iw + c] - sqSum[b * iw + c] - sqSum[a * iw + d] + sqSum[b * iw + d];

      const mean = s / area;
      const variance = Math.max(0, sq / area - mean * mean);
      const stddev = Math.sqrt(variance);
      if (light && light.tiles[Math.floor(y / light.size) * light.cols + Math.floor(x / light.size)]) {
        // Light ink on a darker ground: the same rule on inverted intensities,
        // so the ground still comes out white and only the strokes go black.
        const threshold = (255 - mean) * (1 + k * (stddev / r - 1));
        out[y * width + x] = 255 - gray[y * width + x] > threshold ? 255 : 0;
      } else {
        const threshold = mean * (1 + k * (stddev / r - 1));
        out[y * width + x] = gray[y * width + x] > threshold ? 255 : 0;
      }
    }
  }
  return rasterFromGray(width, height, out);
}

/** Tiles with less spread than this are blank ground; their polarity is moot. */
const POLARITY_MIN_STDDEV = 6;
/** How lopsided a tile's histogram must be before it counts as light-on-dark. */
const POLARITY_MIN_SKEW = 0.5;

/**
 * Which tiles hold light ink on a darker ground.
 *
 * Text strokes are thin, so within a tile the ink is the minority and pulls
 * the intensity distribution into a tail on its own side: a negative skew for
 * dark ink, positive for light ink. Deciding per tile rather than per page
 * handles mixed material — pale lettering on a coloured page beside
 * illustrations with dark outlines on white — and a global "mostly dark"
 * test misses pages where the page colour itself is mid-grey.
 *
 * @param {Uint8ClampedArray|number[]} gray
 * @param {number} width
 * @param {number} height
 * @param {number} size  tile edge in pixels
 * @returns {{tiles: Uint8Array, cols: number, size: number}}
 */
export function lightTextTiles(gray, width, height, size) {
  size = Math.max(8, Math.round(size));
  const cols = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const tiles = new Uint8Array(cols * rows);
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const x0 = tx * size;
      const y0 = ty * size;
      const x1 = Math.min(width, x0 + size);
      const y1 = Math.min(height, y0 + size);
      let n = 0;
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { sum += gray[y * width + x]; n++; }
      const mean = sum / n;
      let m2 = 0;
      let m3 = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const d = gray[y * width + x] - mean;
          m2 += d * d;
          m3 += d * d * d;
        }
      }
      const sd = Math.sqrt(m2 / n);
      if (sd < POLARITY_MIN_STDDEV) continue;
      if (m3 / n / (sd * sd * sd) > POLARITY_MIN_SKEW) tiles[ty * cols + tx] = 1;
    }
  }
  return { tiles, cols, size };
}

/**
 * Invert intensities. Needed for light-on-dark source material (signage,
 * slides, dark-mode screenshots), which Tesseract handles poorly.
 * @param {import('./raster').Raster} img
 */
export function invert(img) {
  const out = createRaster(img.width, img.height);
  for (let p = 0; p < img.data.length; p += 4) {
    out.data[p] = 255 - img.data[p];
    out.data[p + 1] = 255 - img.data[p + 1];
    out.data[p + 2] = 255 - img.data[p + 2];
    out.data[p + 3] = img.data[p + 3];
  }
  return out;
}

/**
 * 3x3 (or larger) median filter — removes salt-and-pepper speckle.
 *
 * NOTE for Arabic-script material: the Uyghur alphabet distinguishes letters
 * almost entirely by dots (ب/پ/ت/ث, ج/چ, ز/ژ, ك/گ/ڭ). A median filter with too
 * large a radius erases those dots and silently turns one letter into another,
 * so the pipeline only ever applies radius 1, and only when the noise estimate
 * justifies it.
 *
 * @param {import('./raster').Raster} img
 * @param {number} [radius] 1 => 3x3 window
 */
export function medianFilter(img, radius = 1) {
  const { width, height } = img;
  const gray = toGrayArray(img);
  const out = new Uint8ClampedArray(gray.length);
  const window = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      window.length = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          window.push(gray[yy * width + xx]);
        }
      }
      window.sort((a, b) => a - b);
      out[y * width + x] = window[window.length >> 1];
    }
  }
  return rasterFromGray(width, height, out);
}

/**
 * Bilinear resample. Used for upscaling low-resolution captures to the ~300 DPI
 * equivalent Tesseract's models were trained at.
 *
 * @param {import('./raster').Raster} img
 * @param {number} width
 * @param {number} height
 */
export function resize(img, width, height) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (w === img.width && h === img.height) return { width: w, height: h, data: new Uint8ClampedArray(img.data) };

  const out = createRaster(w, h);
  const sw = img.width;
  const sh = img.height;
  // Map destination centres back to source centres so the resample is not
  // biased half a pixel toward the origin.
  const xRatio = sw / w;
  const yRatio = sh / h;

  for (let y = 0; y < h; y++) {
    const sy = Math.min(sh - 1, Math.max(0, (y + 0.5) * yRatio - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(sw - 1, Math.max(0, (x + 0.5) * xRatio - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = sx - x0;

      const p00 = (y0 * sw + x0) * 4;
      const p01 = (y0 * sw + x1) * 4;
      const p10 = (y1 * sw + x0) * 4;
      const p11 = (y1 * sw + x1) * 4;
      const dp = (y * w + x) * 4;

      for (let c = 0; c < 4; c++) {
        const top = img.data[p00 + c] * (1 - wx) + img.data[p01 + c] * wx;
        const bottom = img.data[p10 + c] * (1 - wx) + img.data[p11 + c] * wx;
        out.data[dp + c] = top * (1 - wy) + bottom * wy;
      }
    }
  }
  return out;
}

/**
 * Add a uniform border. Tesseract's layout analysis is measurably more reliable
 * when glyphs do not touch the image edge.
 *
 * @param {import('./raster').Raster} img
 * @param {number} px
 * @param {[number,number,number]} [color] defaults to white
 */
export function pad(img, px, color = [255, 255, 255]) {
  const p = Math.max(0, Math.round(px));
  if (p === 0) return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };

  const w = img.width + p * 2;
  const h = img.height + p * 2;
  const out = createRaster(w, h);
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = color[0];
    out.data[i + 1] = color[1];
    out.data[i + 2] = color[2];
    out.data[i + 3] = 255;
  }
  for (let y = 0; y < img.height; y++) {
    const srcRow = y * img.width * 4;
    const dstRow = ((y + p) * w + p) * 4;
    out.data.set(img.data.subarray(srcRow, srcRow + img.width * 4), dstRow);
  }
  return out;
}

/**
 * Rotate about the image centre, expanding the canvas so nothing is clipped.
 * Samples bilinearly; areas outside the source are filled with `background`.
 *
 * @param {import('./raster').Raster} img
 * @param {number} degrees positive = clockwise
 * @param {[number,number,number]} [background]
 */
export function rotate(img, degrees, background = [255, 255, 255]) {
  const normalized = ((degrees % 360) + 360) % 360;
  if (normalized === 0) return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };

  const rad = (normalized * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sw = img.width;
  const sh = img.height;

  const w = Math.max(1, Math.round(Math.abs(sw * cos) + Math.abs(sh * sin)));
  const h = Math.max(1, Math.round(Math.abs(sw * sin) + Math.abs(sh * cos)));
  const out = createRaster(w, h);

  const scx = sw / 2;
  const scy = sh / 2;
  const dcx = w / 2;
  const dcy = h / 2;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Inverse map: destination -> source, so every output pixel is filled.
      const dx = x - dcx + 0.5;
      const dy = y - dcy + 0.5;
      const sx = dx * cos + dy * sin + scx - 0.5;
      const sy = -dx * sin + dy * cos + scy - 0.5;
      const dp = (y * w + x) * 4;

      if (sx < -0.5 || sy < -0.5 || sx > sw - 0.5 || sy > sh - 0.5) {
        out.data[dp] = background[0];
        out.data[dp + 1] = background[1];
        out.data[dp + 2] = background[2];
        out.data[dp + 3] = 255;
        continue;
      }

      const x0 = Math.max(0, Math.floor(sx));
      const y0 = Math.max(0, Math.floor(sy));
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const wx = sx - x0;
      const wy = sy - y0;

      const p00 = (y0 * sw + x0) * 4;
      const p01 = (y0 * sw + x1) * 4;
      const p10 = (y1 * sw + x0) * 4;
      const p11 = (y1 * sw + x1) * 4;

      for (let c = 0; c < 4; c++) {
        const top = img.data[p00 + c] * (1 - wx) + img.data[p01 + c] * wx;
        const bottom = img.data[p10 + c] * (1 - wx) + img.data[p11 + c] * wx;
        out.data[dp + c] = top * (1 - wy) + bottom * wy;
      }
      out.data[dp + 3] = 255;
    }
  }
  return out;
}
