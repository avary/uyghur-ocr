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
 * Not every white strip is a gutter. The numbers of a list, the page numbers of
 * a table of contents and the cells of a table are set apart too, but there a
 * row is read across. They are narrow, columns of text are not.
 *
 * Pure geometry, tested with drawn pages.
 */

/** A gutter is at least this wide, in line heights. */
const MIN_GUTTER = 0.6;

/** Lines on each side of a gutter. */
const MIN_SIDE = 2;

/** Lines of a text column are typically at least this long, in line heights. */
const MIN_COLUMN = 5.5;

/** Two boxes stand on one row when they share this much of the lower one's height. */
const SAME_ROW = 0.5;

/** How far up and down to look for the gutter a joined line crosses, in line heights. */
const GUTTER_REACH = 9;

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
    return { index, y, height: box.height, x0: x - box.width / 2, x1: x + box.width / 2 };
  });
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
 * Boxes that may be two lines in one. Where two columns stand close, the finder
 * sometimes draws one box over both. The rows above and below give it away:
 * they have a gap at one and the same place.
 *
 * @param {import('./boxes').TiltedBox[]} boxes
 * @returns {Array<{index: number, from: number, to: number}>}
 *   where the gap would be, as distances from the left end of the box. Whether
 *   the picture is white there is for the caller to check: a headline is not.
 */
export function joinedColumns(boxes) {
  const lines = level(boxes);
  const gaps = [];
  for (const line of lines) {
    const other = neighbour(lines, line);
    if (other && line.x0 - other.x1 >= MIN_GUTTER * line.height) gaps.push({ y: line.y, from: other.x1, to: line.x0 });
  }
  return lines.flatMap((line) => {
    const least = MIN_GUTTER * line.height;
    const near = gaps.filter((gap) => Math.abs(gap.y - line.y) < GUTTER_REACH * line.height
      && gap.from > line.x0 + 2 * line.height && gap.to < line.x1 - 2 * line.height);
    let best = null;
    for (const start of near) {
      // What this gap has in common with the others, as far as they agree.
      let { from, to } = start;
      let rows = 0;
      for (const gap of near) {
        if (Math.min(to, gap.to) - Math.max(from, gap.from) < least) continue;
        from = Math.max(from, gap.from);
        to = Math.min(to, gap.to);
        rows += 1;
      }
      if (rows >= MIN_SIDE && (!best || rows > best.rows)) best = { rows, from, to };
    }
    return best ? [{ index: line.index, from: best.from - line.x0, to: best.to - line.x0 }] : [];
  });
}

/**
 * @param {import('./boxes').TiltedBox[]} boxes
 * @param {{direction?: 'rtl'|'ltr'}} [options]
 * @returns {Array<{items: number[], paragraph: boolean, column: number}>}
 *   rows in reading order: `items` are indices into `boxes`, first read first;
 *   `paragraph` says that a new paragraph starts here
 */
export function readingOrder(boxes, { direction = 'rtl' } = {}) {
  if (!boxes.length) return [];
  // On a level page, with "read first" always on the right.
  const lines = level(boxes, direction === 'rtl' ? 1 : -1);
  const parts = split(lines.sort((a, b) => a.y - b.y));
  return parts.flatMap((part, column) => toRows(part).map((row) => ({ ...row, column })));
}

/** Parts of the page in reading order, each a single column. */
function split(lines) {
  const gutter = lines.length > 2 * MIN_SIDE - 1 ? bestGutter(lines) : null;
  if (!gutter) return lines.length ? [lines] : [];
  const { above, first, second, below } = gutter;
  return [above, first, second, below].flatMap(split);
}

/** The gutter with the most lines along it, and the four parts it makes. */
function bestGutter(lines) {
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i];
    const b = neighbour(lines, a);
    if (!b) continue;
    const gutter = followGutter(lines, i, b.x1, a.x0);
    if (gutter && (!best || gutter.size > best.size)) best = gutter;
  }
  return best;
}

/**
 * Follow a white strip up and down from line `start`, narrowing it to what all
 * lines leave free, until a line crosses it.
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
        if (Math.max(before, after) < width) return at;
        if (before >= after) strip.to = line.x0;
        else strip.from = line.x1;
      }
      at += step;
    }
    return at;
  };
  let top = walk(-1);
  let bottom = walk(1);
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
  if (Math.min(first.length, second.length) < MIN_SIDE) return null;
  const long = (side) => median(side.map((l) => (l.x1 - l.x0) / l.height)) >= MIN_COLUMN;
  if (!long(first) || !long(second)) return null;
  return {
    size: Math.min(first.length, second.length) + (strip.to - strip.from) / (1e4 * lines[start].height),
    above: lines.slice(0, top),
    first,
    second,
    below: lines.slice(bottom + 1),
  };
}

/** The rows of one column, with the pieces of each row in reading order. */
function toRows(lines) {
  const rows = [];
  for (const line of lines) {
    const row = rows[rows.length - 1];
    const shared = row ? Math.min(row.y + row.height / 2, line.y + line.height / 2)
      - Math.max(row.y - row.height / 2, line.y - line.height / 2) : 0;
    const crosses = row?.lines.some((l) => Math.min(l.x1, line.x1) - Math.max(l.x0, line.x0) > 0.5 * Math.min(l.x1 - l.x0, line.x1 - line.x0));
    if (row && !crosses && shared > SAME_ROW * Math.min(row.height, line.height)) row.lines.push(line);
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
