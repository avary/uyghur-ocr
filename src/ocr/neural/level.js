/**
 * The lines of a page as they lie once it is level and its columns stand upright.
 *
 * A page is never quite straight: a scan is a little turned, and on a photo the
 * columns lean. What follows from where things stand (gutters.js, order.js) is
 * worked out here, where "below" and "beside" mean what they say.
 *
 * Pure geometry, tested with drawn pages.
 *
 * @typedef {object} LevelLine  a line, or a piece of one
 * @property {number} index   which box it belongs to
 * @property {number} y       its middle
 * @property {number} height
 * @property {number} x0      its ends; the side read first has the larger x
 * @property {number} x1
 * @property {number[]} borders  how high the borders of its cell run (y), if it stands in one that has some
 */

/** The finder draws its boxes a little wider than the text, by this many line heights at each end. */
const LOOSE_ENDS = 0.3;

/** A shorter box than this (line heights) does not know its tilt. */
const SHORT = 8;

/** For it the words beside it are looked at: first those this near, then, with a
 * better idea of the row, those this near (line heights); no higher or lower than this. */
const BESIDE = [6, 12];
const ON_THE_ROW = 0.4;

/** Two lines stand on one row when they share this much of the lower one's height. */
export const SAME_ROW = 0.5;

/** To see how far the columns lean, ends of lines are compared this many line heights apart. */
const LEAN_NEAR = 8;
const LEAN_FAR = 40;

/** Columns lean by no more than this: sideways per way down. Differences below the other are noise. */
const MAX_LEAN = 0.08;
const LEAN_NOISE = 0.006;

/** Pairs of lines it takes to tell. */
const MIN_PAIRS = 30;

export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2 : 0;
};

/** The value in the middle, where each counts for its weight. */
function weightedMedian(samples) {
  const sorted = [...samples].sort((a, b) => a.value - b.value);
  const half = sorted.reduce((sum, { weight }) => sum + weight, 0) / 2;
  let sum = 0;
  return sorted.find(({ weight }) => { sum += weight; return sum >= half; })?.value ?? 0;
}

/**
 * The tilt of the page: the median angle, longer lines counting for more.
 *
 * A box round one or two words may be drawn at any angle. Where there are only
 * such, as in a table, the words next to each other tell how the rows run.
 *
 * @param {import('./boxes').TiltedBox[]} boxes
 * @returns {number} radians
 */
export function pageTilt(boxes) {
  const ownAngles = (some) => some.map((b) => ({ value: b.angle, weight: b.width }));
  const long = boxes.filter((b) => b.width >= b.height * SHORT);
  const short = boxes.filter((b) => b.width < b.height * SHORT);
  let tilt = weightedMedian(ownAngles(boxes.filter((b) => b.width > b.height * 2)));
  for (const far of BESIDE) {
    const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
    const rows = short.flatMap((box) => boxes.flatMap((other) => {
      const [dx, dy] = [other.cx - box.cx, other.cy - box.cy];
      const along = dx * cos + dy * sin;
      const across = dy * cos - dx * sin;
      const height = Math.min(box.height, other.height);
      const isBeside = along > height && along < far * height && Math.abs(across) < ON_THE_ROW * height;
      return isBeside ? [{ value: tilt + across / along, weight: along }] : [];
    }));
    if (long.length + rows.length) tilt = weightedMedian([...ownAngles(long), ...rows]);
  }
  return tilt;
}

/**
 * @param {import('./boxes').TiltedBox[]} boxes
 * @param {'rtl'|'ltr'} [direction]
 * @returns {{lines: LevelLine[], ink: Array<LevelLine & {from: number, to: number, rule: boolean}>}}
 *   both from top to bottom. `ink`: the pieces of each line between its white
 *   spaces, if the boxes come with them (see inkOf in crop.js)
 */
export function layOut(boxes, direction = 'rtl') {
  const mirror = direction === 'rtl' ? 1 : -1;
  const tilt = pageTilt(boxes);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  /** The stretch of a box between two distances from its left end. */
  const stretch = (box, index, from, to) => {
    const [a, b] = [from, to].map((at) => {
      const along = at - box.width / 2;
      const x = box.cx + along * Math.cos(box.angle);
      const y = box.cy + along * Math.sin(box.angle);
      return { x: (x * cos + y * sin) * mirror, y: y * cos - x * sin };
    });
    const y = (a.y + b.y) / 2;
    return {
      index, y, height: box.height, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), borders: (box.borders ?? []).map((below) => y + below),
    };
  };

  const lines = boxes.map((box, index) => {
    const loose = Math.min(LOOSE_ENDS * box.height, box.width / 4);
    const { ink = [] } = box;
    const from = Math.max(loose, ink[0]?.from ?? 0);
    const to = Math.min(box.width - loose, ink[ink.length - 1]?.to ?? box.width);
    return from < to ? stretch(box, index, from, to) : stretch(box, index, loose, box.width - loose);
  });
  const ink = boxes.flatMap((box, index) => (box.ink ?? []).map((piece) => ({ ...piece, ...stretch(box, index, piece.from, piece.to) })));

  const upright = uprightFor(lines.sort((a, b) => a.y - b.y));
  return { lines: lines.map(upright), ink: ink.map(upright).sort((a, b) => a.y - b.y) };
}

/**
 * Sets the columns upright. On a photo taken a little from the side or from
 * below they lean, and a narrow gutter no longer has room for a straight line.
 * The lines of a column begin, and mostly end, below each other: how far they
 * move sideways on the way down shows the lean, in each half of the page.
 */
function uprightFor(lines) {
  const slopes = [];
  lines.forEach((line, i) => {
    for (const other of lines.slice(i + 1)) {
      const down = (other.y - line.y) / Math.max(line.height, other.height);
      if (down < LEAN_NEAR || down > LEAN_FAR) continue;
      for (const end of ['x0', 'x1']) {
        const slope = (other[end] - line[end]) / (other.y - line.y);
        if (Math.abs(slope) < MAX_LEAN) slopes.push({ x: line[end], slope });
      }
    }
  });
  if (slopes.length < MIN_PAIRS) return (line) => line;

  const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const middle = median(slopes.map((s) => s.x));
  const [left, right] = [slopes.filter((s) => s.x < middle), slopes.filter((s) => s.x >= middle)]
    .map((half) => (half.length < MIN_PAIRS ? slopes : half))
    .map((half) => ({ x: mean(half.map((s) => s.x)), slope: mostCommon(half.map((s) => s.slope)) }));
  const change = right.x > left.x ? (right.slope - left.slope) / (right.x - left.x) : 0;
  const { y } = lines[lines.length >> 1];
  const upright = (x, line) => x - (left.slope + change * (x - left.x)) * (line.y - y);
  return (line) => ({ ...line, x0: upright(line.x0, line), x1: upright(line.x1, line) });
}

/** The value around which most of the others lie. */
function mostCommon(values) {
  const sorted = [...values].sort((a, b) => a - b);
  let best = [0, 0];
  for (let from = 0, to = 0; from < sorted.length; from++) {
    while (to < sorted.length && sorted[to] - sorted[from] <= 2 * LEAN_NOISE) to += 1;
    if (to - from > best[1] - best[0]) best = [from, to];
  }
  return median(sorted.slice(...best));
}

/** Lines from top to bottom, those on one row together. */
export function rowsOf(lines) {
  const rows = [];
  for (const line of lines) {
    const row = rows[rows.length - 1];
    if (row && line.y - row[0].y <= SAME_ROW * line.height) row.push(line);
    else rows.push([line]);
  }
  return rows;
}
