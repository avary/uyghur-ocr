/**
 * Pictures in the shape the two networks take.
 *
 * Both want blue, green, red planes of 32-bit numbers. Shrinking averages all
 * the pixels it covers: skipping some would lose the dots that tell Uyghur
 * letters apart.
 *
 * Pure functions on RGBA pixels, `{data, width, height}` as from a canvas.
 */

/** The line reader works on lines exactly this many pixels high. */
export const LINE_HEIGHT = 48;

/** ... and no narrower than this; a shorter line gets grey space after it. */
const MIN_LINE_WIDTH = 128;

/** Longer lines are squeezed to this: about 230 letters. */
const MAX_LINE_WIDTH = 2400;

/** The finder looks at the page at this size: longest side, in pixels. */
export const FINDER_SIZE = 960;

/** Side lengths the finder accepts are multiples of this. */
const STEP = 32;

/** The finder was trained on pictures with these means and spreads (B, G, R). */
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

/**
 * The whole picture, for the line finder.
 *
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image
 * @param {number} [longest]
 * @returns {{data: Float32Array, width: number, height: number, scaleX: number, scaleY: number}}
 */
export function pageInput(image, longest = FINDER_SIZE) {
  const scale = Math.min(1, longest / Math.max(image.width, image.height));
  const width = Math.max(STEP, Math.round((image.width * scale) / STEP) * STEP);
  const height = Math.max(STEP, Math.round((image.height * scale) / STEP) * STEP);
  const data = sample(image, {
    width, height, x: 0, y: 0, ux: image.width / width, uy: 0, vx: 0, vy: image.height / height,
  });
  const size = width * height;
  for (let plane = 0; plane < 3; plane++) {
    for (let i = plane * size; i < (plane + 1) * size; i++) data[i] = (data[i] / 255 - MEAN[plane]) / SPREAD[plane];
  }
  return { data, width, height, scaleX: image.width / width, scaleY: image.height / height };
}

/**
 * One line, cut out along its tilt and brought to the reader's height.
 *
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image
 * @param {import('./boxes').TiltedBox} box  the part to cut out
 * @returns {{data: Float32Array, width: number, height: number, scale: number}}
 *   scale: picture pixels per reader pixel along the line
 */
export function lineInput(image, box) {
  const ideal = Math.round((box.width / Math.max(1, box.height)) * LINE_HEIGHT);
  const inked = Math.min(MAX_LINE_WIDTH, Math.max(8, ideal));
  const width = Math.max(MIN_LINE_WIDTH, Math.ceil(inked / 8) * 8);
  const along = box.width / inked;
  const across = box.height / LINE_HEIGHT;
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const cut = sample(image, {
    width: inked,
    height: LINE_HEIGHT,
    x: box.cx - (box.width / 2) * cos + (box.height / 2) * sin,
    y: box.cy - (box.width / 2) * sin - (box.height / 2) * cos,
    ux: along * cos,
    uy: along * sin,
    vx: -across * sin,
    vy: across * cos,
  });
  const data = new Float32Array(3 * LINE_HEIGHT * width);
  for (let plane = 0; plane < 3; plane++) {
    for (let y = 0; y < LINE_HEIGHT; y++) {
      const from = (plane * LINE_HEIGHT + y) * inked;
      const to = (plane * LINE_HEIGHT + y) * width;
      for (let x = 0; x < inked; x++) data[to + x] = cut[from + x] / 127.5 - 1;
    }
  }
  return { data, width, height: LINE_HEIGHT, scale: along };
}

/** A column of pixels is empty when it varies less than this share of what inked ones do. */
const EMPTY = 0.25;

/**
 * The widest white strip across a line, between two distances from its left end.
 *
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image
 * @param {import('./boxes').TiltedBox} box
 * @returns {{from: number, to: number}|null}  distances from the left end of the box
 */
export function whiteStrip(image, box, from, to) {
  const input = lineInput(image, box);
  const inked = Math.round(box.width / input.scale);
  // How much each column varies from top to bottom (green plane): ink or not.
  const range = new Float32Array(Math.min(inked, input.width));
  for (let x = 0; x < range.length; x++) {
    let low = 1;
    let high = -1;
    for (let y = 0; y < LINE_HEIGHT; y++) {
      const v = input.data[(LINE_HEIGHT + y) * input.width + x];
      if (v < low) low = v;
      if (v > high) high = v;
    }
    range[x] = high - low;
  }
  const inkLevel = [...range].sort((a, b) => a - b)[Math.floor(range.length * 0.8)];
  const first = Math.max(0, Math.floor(from / input.scale));
  const last = Math.min(range.length, Math.ceil(to / input.scale));
  let best = null;
  let start = first;
  for (let x = first; x <= last; x++) {
    if (x < last && range[x] < EMPTY * inkLevel) continue;
    if (!best || x - start > best.to - best.from) best = { from: start, to: x };
    start = x + 1;
  }
  return best && best.to > best.from ? { from: best.from * input.scale, to: best.to * input.scale } : null;
}

/**
 * Sample a grid out of the picture: output pixel (i, j) covers the picture
 * from (x, y) + i·u + j·v to the next grid point. Several points per output
 * pixel when shrinking, each between its four neighbours. Beyond the edge the
 * edge pixel goes on.
 *
 * @returns {Float32Array} blue, green and red planes, 0..255
 */
function sample({ data, width: w, height: h }, { width, height, x, y, ux, uy, vx, vy }) {
  const out = new Float32Array(3 * width * height);
  const size = width * height;
  const nu = Math.min(12, Math.max(1, Math.round(Math.hypot(ux, uy))));
  const nv = Math.min(12, Math.max(1, Math.round(Math.hypot(vx, vy))));
  const share = 1 / (nu * nv);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let q = 0; q < nv; q++) {
        const dv = j + (q + 0.5) / nv;
        for (let p = 0; p < nu; p++) {
          const du = i + (p + 0.5) / nu;
          let sx = x + du * ux + dv * vx - 0.5;
          let sy = y + du * uy + dv * vy - 0.5;
          sx = sx < 0 ? 0 : sx > w - 1 ? w - 1 : sx;
          sy = sy < 0 ? 0 : sy > h - 1 ? h - 1 : sy;
          const x0 = sx | 0;
          const y0 = sy | 0;
          const fx = sx - x0;
          const fy = sy - y0;
          const a = (y0 * w + x0) * 4;
          const right = x0 < w - 1 ? 4 : 0;
          const below = y0 < h - 1 ? w * 4 : 0;
          const wa = (1 - fx) * (1 - fy);
          const wb = fx * (1 - fy);
          const wc = (1 - fx) * fy;
          const wd = fx * fy;
          r += data[a] * wa + data[a + right] * wb + data[a + below] * wc + data[a + below + right] * wd;
          g += data[a + 1] * wa + data[a + right + 1] * wb + data[a + below + 1] * wc + data[a + below + right + 1] * wd;
          b += data[a + 2] * wa + data[a + right + 2] * wb + data[a + below + 2] * wc + data[a + below + right + 2] * wd;
        }
      }
      const at = j * width + i;
      out[at] = b * share;
      out[size + at] = g * share;
      out[2 * size + at] = r * share;
    }
  }
  return out;
}
