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

/**
 * Lines are drawn this much wider than they are. The reader gives one answer
 * per 8 pixels; where narrow letters stand close together, that is hardly one
 * for each, and letters and spaces get lost. It was taught with such lines.
 */
const STRETCH = 1.4;

/** Longer lines are squeezed to this: about 230 letters. */
const MAX_LINE_WIDTH = 3200;

/** The finder looks at the page at this size first: longest side, in pixels. */
export const FINDER_SIZE = 1280;

/**
 * Small print is found in crumbs that way, or not at all. Where the lines are
 * lower than the first (pixels, as the finder sees them), it looks again from so
 * near that they are as high as the second.
 */
const SMALL_PRINT = 16;
const GOOD_PRINT = 20;

/** ... but no nearer than this: pixels in all. It takes 100 MB of memory for every million. */
const MOST_PIXELS = 2.6e6;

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
 * The size at which the finder should look at a picture again, if it should.
 *
 * @param {{width: number, height: number}} image
 * @param {number} lineHeight  of most of the lines found, in pixels of the picture
 * @returns {number|null}  longest side, for pageInput
 */
export function closerLook({ width, height }, lineHeight) {
  const longest = Math.max(width, height);
  const now = Math.min(1, FINDER_SIZE / longest);
  if (!(lineHeight * now < SMALL_PRINT)) return null;
  const closer = Math.min(1, GOOD_PRINT / lineHeight, Math.sqrt(MOST_PIXELS / (width * height)));
  return closer > now ? Math.round(closer * longest) : null;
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
  const ideal = Math.round((box.width / Math.max(1, box.height)) * LINE_HEIGHT * STRETCH);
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

/** Paper varies by less than this share of the difference between paper and ink. */
const EMPTY = 0.25;

/** For the search for gaps the picture is looked at with this many points per line height. */
const POINTS = 10;

/** The gap between two columns goes on over the lines around: this far from the
 * middle of the line both ways, or further one way, in line heights. */
const BOTH_WAYS = 1.6;
const ONE_WAY = 2.7;

/** ... with lines this near on both sides of it. */
const BESIDE = 3;

/** White this wide separates two pieces of ink (points). */
const SPACE = 2;

/** The end of a printed line between two columns looks like this: hardly wider than this (points), and as high as this share of the line. */
const RULE_WIDTH = 2;
const RULE_HEIGHT = 0.6;

/** The border of a table is looked for this far above and below a line of text; it
 * runs on past its ends by at least this much (line heights). */
const BORDER_NEAR = 0.9;
const BORDER_PAST = 0.5;

/**
 * It is a thin line, darker than what is this close above it and below (line heights) by
 * this share of the difference between paper and ink: on a photo it may be faint. The grey
 * stripes a dirty scanner leaves are soft, and not much lighter so near their middle ...
 */
const BORDER_BESIDE = 0.1;
const BORDER_FAINT = 0.12;

/** ... at this share of its points. A line of print is not: there is white between its words. */
const BORDER_WHOLE = 0.85;

/** From end to end it rises or falls by no more than this against the text (line heights). */
const BORDER_SLANT = 0.25;

/** It is looked at with this many points per line height along it, and across it with no more than this many. */
const BORDER_POINTS = 8;
const BORDER_ROWS = 24;

/** An upright line, the side of a cell or the line between two columns, runs on above
 * the text and below by at least this much, which no letter does (line heights) ... */
const SIDE_PAST = 0.2;

/** ... at this share of its points, and stands out from the paper by this much (0 to 255) at least. */
const SIDE_WHOLE = 0.9;
const SIDE_FAINT = 24;

/** The box of a line as brightness, seen at points this far above and below its middle. */
function pointsAround(image, box, middle) {
  const step = box.height / POINTS;
  const width = Math.max(1, Math.floor(box.width / step));
  const height = 2 * middle + 1;
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const left = -box.width / 2;
  const top = -(middle + 0.5) * step;
  const grid = sample(image, {
    width, height, x: box.cx + left * cos - top * sin, y: box.cy + left * sin + top * cos, ux: step * cos, uy: step * sin, vx: -step * sin, vy: step * cos,
  }).subarray(width * height, 2 * width * height);
  return { grid, width, step };
}

/** How much each upright row of points varies, `half` of them up and down: more than `limit` is ink. */
function contrast(grid, width, middle, half) {
  const range = Float32Array.from({ length: width }, (_, x) => {
    let low = 255;
    let high = 0;
    for (let y = middle - half; y <= middle + half; y++) {
      const v = grid[y * width + x];
      if (v < low) low = v;
      if (v > high) high = v;
    }
    return high - low;
  });
  return { range, limit: EMPTY * [...range].sort((a, b) => a - b)[Math.floor(width * 0.8)] };
}

/**
 * The ink of a line, in pieces with white between them (a word each, or several),
 * and the borders of the cell, if it stands in one that has some.
 *
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image
 * @param {import('./boxes').TiltedBox} box
 * @returns {{ink: Array<{from: number, to: number, rule: boolean}>, borders: number[]}}
 *   ink: distances from the left end of the box. rule: this may be the end of a
 *   line printed between two columns. borders: how far below the middle of the
 *   box they run; above it, less than 0
 */
export function inkOf(image, box) {
  const middle = POINTS / 2;
  const { grid, width, step } = pointsAround(image, box, middle);
  const { range, limit } = contrast(grid, width, middle, middle - 1);
  const pieces = [];
  for (let x = 0; x < width; x++) {
    if (range[x] < limit) continue;
    const last = pieces[pieces.length - 1];
    if (last && x - last.to < SPACE) last.to = x + 1;
    else pieces.push({ from: x, to: x + 1 });
  }
  const isRule = ({ from, to }) => {
    if (to - from > RULE_WIDTH || !from || to === width) return false;
    let rows = 0;
    for (let y = 1; y < 2 * middle; y++) {
      const paper = grid[y * width + from - 1];
      const most = Math.max(...Array.from({ length: to - from }, (_, i) => Math.abs(grid[y * width + from + i] - paper)));
      if (most >= limit) rows += 1;
    }
    return rows >= RULE_HEIGHT * (2 * middle - 1);
  };
  return {
    ink: pieces.map((piece) => ({ from: piece.from * step, to: Math.min(box.width, piece.to * step), rule: isRule(piece) })),
    borders: [-1, 1].map((way) => way * borderAt(image, box, way, limit / EMPTY)).filter(Boolean),
  };
}

/**
 * Is there a thin line above (-1) or below (1) a line of text that is longer than the text?
 * @param {number} contrast  between paper and ink
 * @returns {number}  how far it is from the middle of the text; 0: there is none
 */
function borderAt(image, box, way, contrast) {
  const { height } = box;
  const long = box.width + 2 * BORDER_PAST * height;
  const width = Math.round((BORDER_POINTS * long) / height);
  const step = Math.max(1, height / BORDER_ROWS);
  const beside = Math.max(1, Math.round((BORDER_BESIDE * height) / step));
  const depth = Math.max(4, Math.round((BORDER_NEAR * height) / step));
  const rows = depth + 2 * beside;
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  // From the edge of the box outwards.
  const from = way * (height / 2 - beside * step);
  const grid = glance(image, {
    width, height: rows, x: box.cx - (long / 2) * cos - from * sin, y: box.cy - (long / 2) * sin + from * cos,
    ux: (long / width) * cos, uy: (long / width) * sin, vx: -way * step * sin, vy: way * step * cos,
  });
  const isDark = (x, y) => Math.min(grid[y * width + x], grid[(y + 2 * beside) * width + x]) - grid[(y + beside) * width + x] > BORDER_FAINT * contrast;

  const slant = Math.ceil((BORDER_SLANT * height) / step);
  const mayMiss = Math.floor((1 - BORDER_WHOLE) * width);
  for (let left = 0; left < depth; left++) {
    for (let right = Math.max(0, left - slant); right <= Math.min(depth - 1, left + slant); right++) {
      let missed = 0;
      for (let x = 0; x < width && missed <= mayMiss; x++) {
        if (!isDark(x, Math.round(left + ((right - left) * x) / (width - 1)))) missed += 1;
      }
      if (missed <= mayMiss) return height / 2 + ((left + right + 1) / 2) * step;
    }
  }
  return 0;
}

/**
 * The upright lines printed in a box or near its ends: the sides of cells, or what
 * stands between two columns.
 *
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image
 * @param {import('./boxes').TiltedBox} box
 * @param {number} from  where to look, as distances from the left end of the box ...
 * @param {number} to    ... in pixels; less than 0 is outside
 * @param {number} [whole]  the share of its points at which one has to be seen
 * @returns {Array<{from: number, to: number}>}  a little wider than they are, from left to right
 */
export function uprightLines(image, box, from, to, whole = SIDE_WHOLE) {
  const { height } = box;
  const step = Math.max(1, height / BORDER_ROWS);
  const beside = Math.max(1, Math.round((BORDER_BESIDE * height) / step));
  const width = Math.round((to - from) / step) + 2 * beside;
  const long = (1 + 2 * SIDE_PAST) * height;
  const rows = Math.round((BORDER_POINTS * long) / height);
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const start = from - beside * step - box.width / 2;
  const grid = glance(image, {
    width, height: rows, x: box.cx + start * cos + (long / 2) * sin, y: box.cy + start * sin - (long / 2) * cos,
    ux: step * cos, uy: step * sin, vx: -(long / rows) * sin, vy: (long / rows) * cos,
  });
  const [low, high] = grid.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [255, 0]);
  const least = Math.max(SIDE_FAINT, 2 * BORDER_FAINT * (high - low));
  const mayMiss = Math.floor((1 - whole) * rows);
  const found = [];
  // Dark on light paper, or light on dark.
  for (const sign of [1, -1]) {
    const isLine = (x, y) => {
      const at = y * width + x;
      return sign * (grid[at - beside] - grid[at]) > least && sign * (grid[at + beside] - grid[at]) > least;
    };
    for (let top = beside; top < width - beside; top++) {
      for (let bottom = Math.max(beside, top - beside); bottom <= Math.min(width - beside - 1, top + beside); bottom++) {
        let missed = 0;
        for (let y = 0; y < rows && missed <= mayMiss; y++) {
          if (!isLine(Math.round(top + ((bottom - top) * y) / (rows - 1)), y)) missed += 1;
        }
        if (missed <= mayMiss) found.push({ from: from + (Math.min(top, bottom) - 2 * beside) * step, to: from + (Math.max(top, bottom) + 1) * step });
      }
    }
  }
  return found.sort((a, b) => a.from - b.from).reduce((lines, { from: a, to: b }) => {
    const last = lines[lines.length - 1];
    if (last && a < last.to) last.to = Math.max(last.to, b);
    else lines.push({ from: a, to: b });
    return lines;
  }, []);
}

/**
 * Where the gap between two columns runs through a box. In narrow columns the
 * finder sometimes takes two lines for one. A space between two words is white
 * for the height of its line; the space between two columns, for many lines (a
 * rule may stand in it).
 *
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image
 * @param {import('./boxes').TiltedBox} box
 * @param {number} least  the narrowest gap that counts, in line heights
 * @returns {Array<{from: number, to: number}>}  distances from the left end of the box
 */
export function columnGaps(image, box, least) {
  const middle = Math.ceil(ONE_WAY * POINTS);
  const { grid, width, step } = pointsAround(image, box, middle);
  const { range, limit } = contrast(grid, width, middle, POINTS / 2);
  const white = (x, way) => {
    const paper = grid[middle * width + x];
    let y = 0;
    while (y < middle && Math.abs(grid[(middle + way * (y + 1)) * width + x] - paper) < limit) y += 1;
    return y;
  };
  const empty = Array.from(range, (r, x) => (r < limit ? { up: white(x, -1), down: white(x, 1) } : null));

  // White above the first line of a page, or under the last, says nothing:
  // there must be lines on both sides of the gap.
  const hasInk = (from, to, way) => {
    for (let x = Math.max(0, from); x < Math.min(width, to); x++) {
      let low = 255;
      let high = 0;
      for (let y = POINTS; y <= middle; y++) {
        const v = grid[(middle + way * y) * width + x];
        if (v < low) low = v;
        if (v > high) high = v;
      }
      if (high - low >= limit) return true;
    }
    return false;
  };
  const between = (from, to, way) => hasInk(from - BESIDE * POINTS, from, way) && hasInk(to, to + BESIDE * POINTS, way);

  const gaps = [];
  for (const { goesOn, ways } of [
    { goesOn: ({ up, down }) => Math.min(up, down) >= BOTH_WAYS * POINTS, ways: [-1, 1] },
    { goesOn: ({ up }) => up >= middle, ways: [-1] },
    { goesOn: ({ down }) => down >= middle, ways: [1] },
  ]) {
    let start = 0;
    for (let x = 0; x <= width; x++) {
      if (empty[x] && goesOn(empty[x])) continue;
      const from = start;
      start = x + 1;
      // White at an end of the box is only its margin.
      if (!from || x === width || x - from < least * POINTS) continue;
      if (gaps.some((gap) => gap.from < x && gap.to > from) || !ways.some((way) => between(from, x, way))) continue;
      gaps.push({ from, to: x });
    }
  }
  return gaps.sort((a, b) => a.from - b.from).map(({ from, to }) => ({ from: from * step, to: to * step }));
}

/**
 * A grid of brightness, taken from the nearest pixels: quick, where that is enough.
 * @param {object} grid  as for sample
 * @returns {Float32Array}
 */
export function glance({ data, width: w, height: h }, { width, height, x, y, ux, uy, vx, vy }) {
  const out = new Float32Array(width * height);
  const nu = Math.min(4, Math.max(1, Math.round(Math.hypot(ux, uy))));
  const nv = Math.min(4, Math.max(1, Math.round(Math.hypot(vx, vy))));
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      let sum = 0;
      for (let q = 0; q < nv; q++) {
        const dv = j + (q + 0.5) / nv;
        for (let p = 0; p < nu; p++) {
          const du = i + (p + 0.5) / nu;
          const sx = Math.min(w - 1, Math.max(0, Math.floor(x + du * ux + dv * vx)));
          const sy = Math.min(h - 1, Math.max(0, Math.floor(y + du * uy + dv * vy)));
          sum += data[(sy * w + sx) * 4 + 1];
        }
      }
      out[j * width + i] = sum / (nu * nv);
    }
  }
  return out;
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
