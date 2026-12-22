/**
 * Reading order for the lines found on a page.
 *
 * The finder returns boxes in no particular order. A page is read column by
 * column, from the right for Uyghur; a headline over two columns comes first
 * and a page number under them last. So this looks for gutters: upright white
 * strips with lines on both sides. A headline that crosses a gutter ends it.
 * What is above the gutter is read first, then the right column, the left one,
 * and what is below, each part searched for gutters again.
 *
 * A headline is often narrower than its article. Where it crosses one gutter and
 * nothing stands beside it, a new article begins there in every column.
 *
 * Not every white strip is a gutter. The numbers of a list, the page numbers of
 * a table of contents and the cells of a table are set apart too, but there a
 * row is read across. They are narrow, columns of text are not.
 *
 * Pure geometry, tested with drawn pages.
 */

/** The finder draws its boxes a little wider than the text, by this many line heights at each end. */
const LOOSE_ENDS = 0.3;

/** A gutter is at least this wide, in line heights. */
const MIN_GUTTER = 0.6;

/**
 * ... and wider where few rows stand beside it (rows: line heights). In lines set
 * to the full width of a column, two wide spaces are easily one above the other.
 */
const SHORT_GUTTER = { 2: 2.5, 3: 2, 4: 1.2 };

/** A line may stick out over a gutter by this many line heights, and by this
 * share of its length: its box was drawn badly. One that goes further crosses it. */
const STICKS_OUT = 0.8;
const STICKS_OUT_SHARE = 0.25;

/** Rows on each side of a gutter. */
const MIN_ROWS = 2;

/** Most of the text of a column is in lines at least this long, in line heights. */
const MIN_COLUMN = 5.5;

/** To see how far the columns lean, ends of lines are compared this many line heights apart. */
const LEAN_NEAR = 8;
const LEAN_FAR = 40;

/** Columns lean by no more than this: sideways per way down. Differences below the other are noise. */
const MAX_LEAN = 0.08;
const LEAN_NOISE = 0.006;

/** Pairs of lines it takes to tell. */
const MIN_PAIRS = 30;

/** Two boxes stand on one row when they share this much of the lower one's height. */
const SAME_ROW = 0.5;

/** A new paragraph: this many times the usual distance to the line above. */
const PARAGRAPH_GAP = 1.45;

/** ... or a clear change in the size of the letters. */
const SIZE_CHANGE = 1.45;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2 : 0;
};

/**
 * The tilt of the page: the median angle, longer lines counting for more.
 *
 * @param {import('./boxes').TiltedBox[]} boxes
 * @returns {number} radians
 */
export function pageTilt(boxes) {
  const sorted = boxes.filter((b) => b.width > b.height * 2).sort((a, b) => a.angle - b.angle);
  const total = sorted.reduce((sum, b) => sum + b.width, 0);
  let sum = 0;
  for (const box of sorted) {
    sum += box.width;
    if (sum >= total / 2) return box.angle;
  }
  return 0;
}

/** The boxes as they lie on a level page; `mirror` -1 counts from the right. */
function level(boxes, mirror = 1) {
  const tilt = pageTilt(boxes);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  return boxes.map((box, index) => {
    const x = (box.cx * cos + box.cy * sin) * mirror;
    const y = box.cy * cos - box.cx * sin;
    const half = box.width / 2 - Math.min(LOOSE_ENDS * box.height, box.width / 4);
    return { index, y, height: box.height, x0: x - half, x1: x + half };
  });
}

/**
 * Set the columns upright. On a photo taken a little from the side or from
 * below they lean, and a narrow gutter no longer has room for a straight line.
 * The lines of a column begin, and mostly end, below each other: how far they
 * move sideways on the way down shows the lean, in each half of the page.
 */
function setUpright(lines) {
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
  if (slopes.length < MIN_PAIRS) return lines;

  const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const middle = median(slopes.map((s) => s.x));
  const [left, right] = [slopes.filter((s) => s.x < middle), slopes.filter((s) => s.x >= middle)]
    .map((half) => (half.length < MIN_PAIRS ? slopes : half))
    .map((half) => ({ x: mean(half.map((s) => s.x)), slope: mostCommon(half.map((s) => s.slope)) }));
  const change = right.x > left.x ? (right.slope - left.slope) / (right.x - left.x) : 0;
  const { y } = lines[lines.length >> 1];
  const upright = (x, line) => x - (left.slope + change * (x - left.x)) * (line.y - y);
  return lines.map((line) => ({ ...line, x0: upright(line.x0, line), x1: upright(line.x1, line) }));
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

/** The nearest line that ends before `line` begins, on about the same row. */
function neighbour(lines, line) {
  let best = null;
  for (const other of lines) {
    if (Math.abs(other.y - line.y) < Math.max(line.height, other.height) && other.x1 < line.x0 && (!best || other.x1 > best.x1)) best = other;
  }
  return best;
}

/**
 * @param {import('./boxes').TiltedBox[]} boxes
 * @param {object} [options]
 * @param {'rtl'|'ltr'} [options.direction]
 * @param {boolean} [options.across]  read every row from edge to edge, whatever
 *   gutters there are: couplets stand in two columns too
 * @returns {{rows: Array<{items: number[], paragraph: boolean}>, columns: number}}
 *   rows in reading order: `items` are indices into `boxes`, first read first;
 *   `paragraph` says that a new paragraph starts here. `columns` is the most
 *   that stand side by side
 */
export function readingOrder(boxes, { direction = 'rtl', across = false } = {}) {
  // On a level page, with "read first" always on the right.
  const lines = setUpright(level(boxes, direction === 'rtl' ? 1 : -1).sort((a, b) => a.y - b.y));
  const { parts, columns } = across ? { parts: [lines], columns: 1 } : split(lines, findGutters(lines));
  return { rows: parts.flatMap(toRows), columns };
}

/**
 * Cut a stretch of the page into parts, each a single column.
 * @param {object[]} lines
 * @param {object[]} sure  gutters of the whole page
 * @returns {{parts: object[][], columns: number, opens: boolean, closes: boolean}}
 *   parts in reading order; whether nothing stands beside the first, the last
 */
function split(lines, sure) {
  if (!lines.length) return { parts: [], columns: 0, opens: false, closes: false };
  const splitOn = (part) => split(part, sure);
  const gutters = findGutters(lines, sure);
  if (!gutters.length) return { parts: [lines], columns: 1, opens: true, closes: true };

  const headlines = [...new Set(gutters.flatMap((gutter) => gutter.crossed))].filter((at) => standsAlone(lines, at)).sort((a, b) => a - b);
  if (headlines.length) {
    const ends = [...headlines, lines.length];
    return stack(ends.flatMap((at, i) => [lines.slice(i ? ends[i - 1] + 1 : 0, at), lines.slice(at, at + 1)]).map(splitOn));
  }

  const { above, first, second, below } = gutters.reduce((a, b) => (b.size > a.size ? b : a));
  const [one, two] = [splitOn(first), splitOn(second)];
  const beside = { parts: [...one.parts, ...two.parts], columns: one.columns + two.columns, opens: false, closes: false };
  return stack([splitOn(above), beside, splitOn(below)]);
}

/** Stretches one under the other. Where a single column goes on, it stays one part. */
function stack(stretches) {
  const pieces = stretches.filter((piece) => piece.columns);
  const parts = [];
  pieces.forEach((piece, i) => {
    const [first, ...rest] = piece.parts;
    if (piece.opens && pieces[i - 1]?.closes) parts.push([...parts.pop(), ...first], ...rest);
    else parts.push(...piece.parts);
  });
  return {
    parts, columns: Math.max(...pieces.map((piece) => piece.columns)), opens: pieces[0].opens, closes: pieces[pieces.length - 1].closes,
  };
}

/** Is there nothing beside this line, from edge to edge? */
function standsAlone(lines, at) {
  const { y, height } = lines[at];
  return lines.every((line, i) => i === at || Math.abs(line.y - y) > (line.height + height) / 4);
}

/**
 * Every gutter there is, seen from each of its lines. A short one, as between two
 * headlines, needs less room where a sure one of the page runs in the same place.
 */
function findGutters(lines, sure = []) {
  if (lines.length < 2 * MIN_ROWS) return [];
  return lines.flatMap((line, i) => {
    const other = neighbour(lines, line);
    return (other && followGutter(lines, i, other.x1, line.x0)) ?? [];
  }).filter(({ rows, width, strip }) => width >= (SHORT_GUTTER[rows] ?? 0)
    || sure.some((gutter) => gutter.strip.from < strip.to && gutter.strip.to > strip.from));
}

/** On how many rows do these lines stand? */
function countRows(lines) {
  let last = -Infinity;
  return lines.filter(({ y, height }) => {
    const isNew = y - last > SAME_ROW * height;
    if (isNew) last = y;
    return isNew;
  }).length;
}

/**
 * Follow a white strip up and down from line `start`, narrowing it to what the
 * lines leave free, until a line crosses it.
 *
 * @returns {{rows: number, width: number, strip: {from: number, to: number}, size: number, crossed: number[],
 *   above: object[], first: object[], second: object[], below: object[]}|null}
 *   the four parts it makes, and which lines ended it; `width` is in line heights
 */
function followGutter(lines, start, from, to) {
  const strip = { from, to };
  const width = lines[start].height * MIN_GUTTER;
  if (to - from < width) return null;
  const walk = (step) => {
    let at = start;
    while (lines[at + step]) {
      const line = lines[at + step];
      if (line.x1 > strip.from && line.x0 < strip.to) {
        const before = line.x0 - strip.from;
        const after = strip.to - line.x1;
        // Something small in the middle, like a page number, ends it too.
        if (Math.min(before, after) > 0) return at;
        if (Math.max(before, after) < width) {
          const over = -Math.max(before, after);
          const beside = -Math.min(before, after);
          if (over > STICKS_OUT * line.height || beside < (1 - STICKS_OUT_SHARE) * (line.x1 - line.x0)) return at;
        } else if (before >= after) strip.to = line.x0;
        else strip.from = line.x1;
      }
      at += step;
    }
    return at;
  };
  let top = walk(-1);
  let bottom = walk(1);
  const crossed = [top - 1, bottom + 1].filter((at) => lines[at]);
  const middle = (strip.from + strip.to) / 2;
  const isFirst = (line) => (line.x0 + line.x1) / 2 > middle;
  // The gutter lasts as long as there are lines on both sides of it.
  const reach = [true, false].map((side) => {
    const rows = lines.slice(top, bottom + 1).filter((l) => isFirst(l) === side);
    return { top: Math.min(...rows.map((l) => l.y - l.height / 2)), bottom: Math.max(...rows.map((l) => l.y + l.height / 2)) };
  });
  const high = Math.max(reach[0].top, reach[1].top);
  while (top < bottom && lines[top].y < high) top += 1;
  while (bottom > top && lines[bottom].y > Math.max(reach[0].bottom, reach[1].bottom)) bottom -= 1;

  const beside = lines.slice(top, bottom + 1);
  const first = beside.filter(isFirst);
  const second = beside.filter((l) => !isFirst(l));
  const rows = Math.min(countRows(first), countRows(second));
  if (rows < MIN_ROWS) return null;
  if (typicalLength(first) < MIN_COLUMN || typicalLength(second) < MIN_COLUMN) return null;
  const wide = (strip.to - strip.from) / lines[start].height;
  return {
    rows,
    width: wide,
    strip,
    size: rows + wide / 1e4,
    crossed,
    above: lines.slice(0, top),
    first,
    second,
    below: lines.slice(bottom + 1),
  };
}

/** Half of the text is in lines at least this long, in line heights. Where a
 * line was found word by word, the words weigh little. */
function typicalLength(lines) {
  const lengths = lines.map((l) => (l.x1 - l.x0) / l.height).sort((a, b) => b - a);
  const half = lengths.reduce((sum, v) => sum + v, 0) / 2;
  let sum = 0;
  return lengths.find((length) => { sum += length; return sum >= half; });
}

/** The rows of one column, with the pieces of each row in reading order. */
function toRows(lines) {
  const rows = [];
  for (const line of lines) {
    const row = rows[rows.length - 1];
    const shared = row ? Math.min(row.y + row.height / 2, line.y + line.height / 2)
      - Math.max(row.y - row.height / 2, line.y - line.height / 2) : 0;
    const above = row?.lines.some((l) => Math.min(l.x1, line.x1) - Math.max(l.x0, line.x0) > 0.5 * Math.min(l.x1 - l.x0, line.x1 - line.x0));
    if (row && !above && shared > SAME_ROW * Math.min(row.height, line.height)) row.lines.push(line);
    else rows.push({ y: line.y, height: line.height, lines: [line] });
  }
  const steps = rows.slice(1).map((row, i) => row.y - rows[i].y);
  const usual = median(steps.filter((s, i) => s < 3 * Math.max(rows[i].height, rows[i + 1].height)));
  return rows.map((row, i) => {
    const above = rows[i - 1];
    const size = above ? Math.max(row.height, above.height) / Math.min(row.height, above.height) : 1;
    return {
      items: row.lines.sort((a, b) => b.x1 - a.x1).map((l) => l.index),
      paragraph: !above || size > SIZE_CHANGE || (usual > 0 && steps[i - 1] > PARAGRAPH_GAP * usual),
    };
  });
}
