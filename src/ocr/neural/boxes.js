/**
 * Text lines from the line finder's map.
 *
 * The finder (a small neural network, see models.js) returns one number per
 * pixel: how likely it is to be the core of a line of text. Each blob of high
 * values is one line. This module turns the blobs into tilted boxes: a page in
 * a photo is rarely level, and an upright box round a tilted line would catch
 * parts of its neighbours.
 *
 * Pure functions, tested with drawn maps.
 *
 * @typedef {object} TiltedBox  a line of text, in picture coordinates
 * @property {number} cx      centre
 * @property {number} cy
 * @property {number} width   along the line
 * @property {number} height  across it
 * @property {number} angle   radians, clockwise on screen; 0 is level
 * @property {number} score   how sure the finder is, 0..1
 * @property {Array<{from: number, to: number, rule: boolean}>} [ink]  its pieces, see inkOf in crop.js
 * @property {number[]} [borders]  how far below its middle (above: less than 0) printed lines run that may be the borders of a cell
 * @property {[number, number]} [room]  so far beyond its left and right end is nothing printed that is not part of it
 */

/** A pixel belongs to a line from this value on. */
const THRESHOLD = 0.3;

/** A blob whose mean is lower than this is not text. */
const MIN_SCORE = 0.5;

/** The finder marks only the core of a line; the box grows back by this much
 * of its area over its outline (the network's own training constant). */
const GROW = 1.5;

/** Blobs thinner than this many map pixels are specks. */
const MIN_SIZE = 3;

/** Boxes that overlap along a line by more than this share of its height are pieces of one line. */
const OVERLAP = 0.36;

/** White between two words is at least this wide (line heights) ... */
const WHITE = 0.2;

/** ... and where a word was cut, there is none this near to the cut. */
const NEAR_THE_CUT = 0.4;

/**
 * @param {{data: Float32Array, width: number, height: number}} map
 * @param {{scaleX?: number, scaleY?: number, threshold?: number, minScore?: number}} [options]
 *   scaleX/scaleY: picture pixels per map pixel
 * @returns {TiltedBox[]} from top to bottom
 */
export function findBoxes(map, { scaleX = 1, scaleY = 1, threshold = THRESHOLD, minScore = MIN_SCORE } = {}) {
  const { data, width, height } = map;
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const boxes = [];

  for (let start = 0; start < data.length; start++) {
    if (seen[start] || !(data[start] > threshold)) continue;
    // Flood the blob, keeping only the ends of each row: the hull needs no more.
    let size = 0;
    let sum = 0;
    let count = 0;
    const rows = new Map();
    stack[size++] = start;
    seen[start] = 1;
    while (size) {
      const at = stack[--size];
      const x = at % width;
      const y = (at - x) / width;
      sum += data[at];
      count += 1;
      const row = rows.get(y);
      if (!row) rows.set(y, [x, x]);
      else if (x < row[0]) row[0] = x;
      else if (x > row[1]) row[1] = x;
      for (let dy = -1; dy <= 1; dy++) {
        if (y + dy < 0 || y + dy >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || x + dx >= width) continue;
          const next = at + dy * width + dx;
          if (!seen[next] && data[next] > threshold) {
            seen[next] = 1;
            stack[size++] = next;
          }
        }
      }
    }
    if (sum / count < minScore) continue;

    const points = [];
    for (const [y, [x0, x1]] of rows) points.push([x0, y], [x1, y]);
    const box = smallestBox(points);
    if (Math.min(box.width, box.height) < MIN_SIZE) continue;
    const grow = (box.width * box.height * GROW) / (2 * (box.width + box.height));
    boxes.push({
      ...toPicture({ ...box, width: box.width + 2 * grow, height: box.height + 2 * grow }, scaleX, scaleY),
      score: sum / count,
    });
  }
  return boxes.sort((a, b) => a.cy - b.cy);
}

/**
 * Lines the finder returned in two pieces, made whole. The cut may go through a
 * word, and then the word would be read as two.
 *
 * A box is larger than the blob it was made from, by about a third of its height
 * on every side. So two boxes on one line overlap by more than that only where
 * the hole between the blobs was a pixel or so: less than any gap between columns.
 * Where they overlap less, or do not meet, the ink tells: there is white between
 * two words, but none where a word was cut.
 *
 * @param {TiltedBox[]} boxes
 * @param {(box: TiltedBox) => Pick<TiltedBox, 'ink'|'borders'>} [inkOf]
 * @returns {TiltedBox[]} from top to bottom, with their ink
 */
export function joinPieces(boxes, inkOf = () => ({})) {
  const withInk = (box) => ({ ...box, ...inkOf(box) });
  // The longest first: its tilt says where the line goes on, that of a short piece does not.
  const rest = boxes.map(withInk).sort((a, b) => b.width - a.width);
  const lines = [];
  while (rest.length) {
    let line = rest.shift();
    for (let i = nextPiece(line, rest); i >= 0; i = nextPiece(line, rest)) {
      const [piece] = rest.splice(i, 1);
      line = withInk({ ...smallestBox([...corners(line), ...corners(piece)]), score: Math.min(line.score, piece.score) });
    }
    lines.push(line);
  }
  return lines.sort((a, b) => a.cy - b.cy);
}

/** Which of the boxes carries the line on, to either side? -1: none. */
function nextPiece(line, boxes) {
  const cos = Math.cos(line.angle);
  const sin = Math.sin(line.angle);
  return boxes.findIndex((box) => {
    const dx = box.cx - line.cx;
    const dy = box.cy - line.cy;
    if (Math.abs(dy * cos - dx * sin) > 0.35 * line.height) return false;
    // How far the box reaches along the line and across it, whatever its own tilt.
    const c = Math.abs(Math.cos(box.angle - line.angle));
    const s = Math.abs(Math.sin(box.angle - line.angle));
    const width = box.width * c + box.height * s;
    const height = box.width * s + box.height * c;
    if (Math.min(height, line.height) < 0.6 * Math.max(height, line.height)) return false;
    const along = dx * cos + dy * sin;
    const overlap = (line.width + width) / 2 - Math.abs(along);
    if (Math.abs(along) + width / 2 <= line.width / 2) return false;
    return overlap > OVERLAP * line.height || (overlap > -WHITE * line.height && isCutThrough(line, box, along));
  });
}

/**
 * Is there no white where one box ends and the other begins?
 * @param {number} along  how far the middle of the second is from that of the first
 */
function isCutThrough(line, box, along) {
  if (!line.ink?.length || !box.ink?.length) return false;
  const [left, right] = along > 0 ? [line, box] : [box, line];
  const start = left.width / 2 + Math.abs(along) - right.width / 2;
  const near = NEAR_THE_CUT * line.height;
  const zone = { from: Math.min(start, left.width) - near, to: Math.max(start, left.width) + near };
  let end = zone.from;
  return [...left.ink, ...right.ink.map(({ from, to }) => ({ from: from + start, to: to + start })), { from: zone.to, to: zone.to }]
    .sort((a, b) => a.from - b.from)
    .every(({ from, to }) => {
      const white = Math.min(from, zone.to) - end;
      end = Math.max(end, to);
      return white < WHITE * line.height;
    });
}

/** The outline of a set of points, clockwise (Andrew's monotone chain). */
export function convexHull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  return hull.length ? hull : [sorted[0]];
}

/**
 * The smallest rectangle, at any tilt, round a set of points. One of its sides
 * always lies along the outline, so trying each side of the outline finds it.
 *
 * The box is described the way a reader sees it: `angle` within 45° of level.
 *
 * @param {Array<[number, number]>} points
 * @returns {{cx: number, cy: number, width: number, height: number, angle: number}}
 */
export function smallestBox(points) {
  const hull = convexHull(points);
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const [ax, ay] = hull[i];
    const [bx, by] = hull[(i + 1) % hull.length];
    const length = Math.hypot(bx - ax, by - ay);
    const ux = length ? (bx - ax) / length : 1;
    const uy = length ? (by - ay) / length : 0;
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (const [x, y] of hull) {
      const u = x * ux + y * uy;
      const v = y * ux - x * uy;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const u = (u0 + u1) / 2;
      const v = (v0 + v1) / 2;
      best = {
        area, cx: u * ux - v * uy, cy: u * uy + v * ux, width: u1 - u0, height: v1 - v0, angle: Math.atan2(uy, ux),
      };
    }
  }
  const { cx, cy, width, height, angle } = best;
  return { cx, cy, ...upright(width, height, angle) };
}

const QUARTER = Math.PI / 2;

/** The same rectangle with its angle within 45° of level. */
function upright(width, height, angle) {
  const turns = Math.round(angle / QUARTER);
  const rest = angle - turns * QUARTER;
  return turns % 2 ? { width: height, height: width, angle: rest } : { width, height, angle: rest };
}

/**
 * A box as it stands once the picture is turned clockwise.
 * @param {TiltedBox} box
 * @param {{width: number, height: number}} picture  before turning
 * @param {number} quarters  1, 2 or 3 quarter turns
 * @returns {TiltedBox}
 */
export function turnBox(box, { width, height }, quarters) {
  const [cx, cy] = [[box.cx, box.cy], [height - box.cy, box.cx], [width - box.cx, height - box.cy], [box.cy, width - box.cx]][quarters];
  return { ...box, cx, cy, ...upright(box.width, box.height, box.angle + quarters * QUARTER) };
}

/** The same box in the picture as it is, for lines that are level only once the picture is turned. */
export function readTurned(box, quarters) {
  const { width, height, angle } = upright(box.width, box.height, box.angle + quarters * QUARTER);
  return { ...box, width, height, angle: angle - quarters * QUARTER };
}

/** The four corners of a box: top left, top right, bottom right, bottom left. */
export function corners({ cx, cy, width, height, angle }) {
  const ux = Math.cos(angle) / 2;
  const uy = Math.sin(angle) / 2;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [
    cx + a * width * ux - b * height * uy,
    cy + a * width * uy + b * height * ux,
  ]);
}

/** Does a point of the picture lie in a box? */
export function isInside({ cx, cy, width, height, angle }, x, y) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return Math.abs((x - cx) * cos + (y - cy) * sin) <= width / 2 && Math.abs((y - cy) * cos - (x - cx) * sin) <= height / 2;
}

/** The upright box round a tilted one, as the rest of the app keeps boxes. */
export function outerBox(box) {
  const points = corners(box);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** From map to picture pixels; the two scales differ a little, so the tilt does too. */
function toPicture(box, scaleX, scaleY) {
  const [a, b, c, d] = corners(box).map(([x, y]) => [(x + 0.5) * scaleX, (y + 0.5) * scaleY]);
  const across = [(b[0] + c[0] - a[0] - d[0]) / 2, (b[1] + c[1] - a[1] - d[1]) / 2];
  const down = [(c[0] + d[0] - a[0] - b[0]) / 2, (c[1] + d[1] - a[1] - b[1]) / 2];
  return {
    cx: (a[0] + b[0] + c[0] + d[0]) / 4,
    cy: (a[1] + b[1] + c[1] + d[1]) / 4,
    width: Math.hypot(...across),
    height: Math.hypot(...down),
    angle: Math.atan2(across[1], across[0]),
  };
}

/**
 * The part of a box between two distances from its left end.
 * @param {TiltedBox} box
 * @returns {TiltedBox}
 */
export function partOf(box, from, to) {
  const start = Math.max(0, Math.min(box.width - 1, from));
  const end = Math.max(start + 1, Math.min(box.width, to));
  const shift = (start + end) / 2 - box.width / 2;
  return {
    ...box,
    cx: box.cx + shift * Math.cos(box.angle),
    cy: box.cy + shift * Math.sin(box.angle),
    width: end - start,
    ...(box.room && { room: [start > 0 ? Infinity : box.room[0], end < box.width ? Infinity : box.room[1]] }),
    ...(box.ink && {
      ink: box.ink.filter((piece) => piece.to > start && piece.from < end)
        .map((piece) => ({ ...piece, from: Math.max(piece.from, start) - start, to: Math.min(piece.to, end) - start })),
    }),
  };
}
