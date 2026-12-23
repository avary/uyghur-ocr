/**
 * Gutters: the white between two columns.
 *
 * A wide strip of white with a few lines on both sides is one. A narrow strip is
 * one, too, if it runs through many rows: there is as much white between two
 * words, but seldom above each other. Such a tall gutter shows in the ink of
 * the lines. So it is seen even where the finder took the lines of two columns
 * for one, or found every word by itself.
 *
 * Not every white strip is a gutter. The numbers of a list, the page numbers of
 * a table of contents and the cells of a table are set apart too, but there a
 * row is read across. Printed borders give a table away; without them it shows in
 * its cells, which are shorter than lines of text.
 *
 * @typedef {import('./level').LevelLine} LevelLine
 *
 * @typedef {object} Gutter
 * @property {{from: number, to: number}} strip  the white
 * @property {number} rows      how many lines high it is
 * @property {number} width     in line heights
 * @property {number} size      for choosing the most important one
 * @property {number} top       the first and the last row that has lines on both sides
 * @property {number} bottom
 * @property {number[]} crossed  the lines that end it
 * @property {LevelLine[]} above   the four parts it makes of the page
 * @property {LevelLine[]} first
 * @property {LevelLine[]} second
 * @property {LevelLine[]} below
 *
 * @typedef {object} TallGutter
 * @property {{from: number, to: number}} strip
 * @property {number} rows
 * @property {number} top
 * @property {number} bottom
 * @property {boolean} isText   lines of text on both sides, not the cells of a table
 */
import { partOf } from './boxes';
import { layOut, median, rowsOf, SAME_ROW } from './level';

/** A gutter is at least this wide, in line heights. */
const MIN_GUTTER = 0.6;

/**
 * ... and wider where few rows stand beside it (rows: line heights). In lines set
 * to the full width of a column, two wide spaces are easily one above the other.
 */
const SHORT_GUTTER = { 2: 2.5, 3: 2, 4: 1.5, 5: 1.2 };

/**
 * ... or as narrow as this, if it runs through so many rows (rows, line heights),
 * or a little lower, if it is wider. On 372 pages without columns, bad scans and
 * photos among them, the narrowest white never ran between lines of text through
 * more than 7 rows, and white as wide as the last through no more than 3.
 */
const TALL_GUTTERS = [[9, 0.3], [12, 0.2]];
const LOW_GUTTER = [6, 0.5];
const NARROWEST = 0.2;

/** Through this many rows white this wide is never there by chance. It has a say about narrow gutters. */
const WIDE_GUTTER = [5, 1.5];

/** Beyond something that interrupts it, like a stain, a gutter goes on: so many
 * rows are enough there, no more than so many line heights further on. */
const GOES_ON = 3;
const INTERRUPTED = 6;

/** Ink may reach into a tall gutter by this many line heights. */
const TOUCHES = 0.1;

/** A line may stick out over a gutter by this many line heights, and by this
 * share of its length: its box was drawn badly. One that goes further crosses it. */
const STICKS_OUT = 0.8;
const STICKS_OUT_SHARE = 0.25;

/** Pieces of the line that crosses it lie no further from its middle than this many line heights. */
const ON_ITS_ROW = 0.3;

/** Rows on each side of a gutter. */
const MIN_ROWS = 2;

/** On a photo one column may begin or end a little higher than the other (line heights). */
const UNEVEN = 0.5;

/**
 * Half of the lines of a column are at least this long, in line heights. On more
 * than 400 practice pages nothing else told columns better from the cells of a
 * table without borders.
 */
const MIN_COLUMN = 5.5;

/** Verses may be shorter, but they are nearly all equally long, in both columns: so
 * many of them differ from the usual length by no more than this share of it. */
const MIN_VERSE = 3.5;
const EVEN_LINES = 0.75;
const EVEN = 0.25;

/** Between two gutters there is text in at least this share of the rows. */
const SOME = 1 / 2;

/** Where there is in fewer than this, two strips are surely one gutter; in between, if
 * one of them is no wider than the other and has fewer than this share of its rows. */
const FEW = 1 / 4;
const PART = 0.7;

/** Something narrower than this (line heights) beside a gutter is no column but the
 * numbers of a list, if the white behind them is no wider than this share of the gutter. */
const NUMBERS = 3;
const BEHIND_NUMBERS = 0.85;

/** Two gutters are of the same table if they share so much of their height, and of their rows. */
const SAME_ROWS = 0.7;

/** Where at least this share of the lines has a printed line above or below, it is the
 * border of their cells. In practice tables 80% had one, elsewhere under 1%. */
const IN_CELLS = 1 / 3;

/** From this many rows on the length of the lines can be told. */
const ROWS_TO_TELL = 5;

/** A headline has more white above and below than there is between lines: this many times the usual distance. */
const FREE = 1.25;

/** Text that goes on beside a line leaves less white there than so many times the usual distance. */
const GOES_ON_BY = 1.75;

/** Where it was found word by word, the words are no further from each other than this many line heights. */
const WORD_SPACE = 1;

/** ... or it is set in the middle: it begins further inside than any paragraph does
 * (line heights), compared with the nearest lines above and below. */
const INDENT = 3;
const NEAR_ROWS = 5;

/** What is less than this many line heights higher or lower stands beside it. */
const BESIDE = 0.8;

export const overlap = (a, b) => Math.min(a.to, b.to) - Math.max(a.from, b.from);
export const middleOf = (line) => (line.x0 + line.x1) / 2;
/** Do these lines stand in cells with a printed border? */
const isTable = (lines) => lines.filter((line) => line.borders.length).length >= IN_CELLS * lines.length;
/** Does a gutter pass this line? One that begins beside it does. */
export const passes = ({ top, bottom }, { y, height }) => y > top - SAME_ROW * height && y < bottom + SAME_ROW * height;

/**
 * Gutters so high that they need no other sign, however narrow, and the white
 * between the columns of a large table.
 *
 * @param {Array<LevelLine & {rule: boolean}>} ink  see layOut
 * @returns {TallGutter[]}
 */
export function tallGutters(ink) {
  // A line printed between two columns is no obstacle.
  const words = ink.filter((piece) => !piece.rule);
  const usual = median(words.map((word) => word.height));
  /** The white strips at least this wide that do not run beside one of these. */
  const strips = (width, known, visit) => words.forEach((word, i) => {
    const before = wordBefore(words, i);
    const least = width * Math.max(word.height, usual);
    if (!before || word.x0 - before.x1 < least) return;
    const space = { from: before.x1, to: word.x0 };
    if (!known.some((g) => overlap(g.strip, space) > 0 && passes(g, word))) visit(followWhite(words, i, space, least));
  });

  /** Which of these stand between lines of text, given all that is known? */
  const judged = (some, all) => {
    const alone = some.filter((gutter) => !all.some((g) => isPartOf(words, gutter, g))).map((gutter) => ({ ...gutter, ...judge(words, gutter, all) }));
    // Those of one table run through the same rows, or nearly: one may go on into the text below. Where half of
    // them stand between cells, the others do, too.
    return alone.map(({ hasNumbers: _, ...gutter }) => {
      const together = alone.filter((g) => runBeside(g, gutter, usual)
        && !(g.hasNumbers && isBehindNumbers(g, gutter)));
      return { ...gutter, isText: gutter.isText && 2 * together.filter((g) => g.isText).length > together.length };
    });
  };

  const tall = [];
  for (const [rows, width] of TALL_GUTTERS) strips(width, tall, (gutter) => { if (gutter.rows >= rows) tall.push(gutter); });
  // A space in the text below a table may stand under the white between two of its columns, and
  // the two together are taller than the others of the table. These show what it is.
  const wide = [];
  strips(WIDE_GUTTER[1], tall, (gutter) => { if (gutter.rows >= WIDE_GUTTER[0]) wide.push(gutter); });
  const gutters = judged(tall, [...tall, ...wide]);
  // In lines with wide spaces some of the lower ones are there by chance. They must have no say about the others.
  const all = [...gutters];
  strips(LOW_GUTTER[1], all, (gutter) => { if (gutter.rows >= LOW_GUTTER[0]) all.push(gutter); });
  gutters.push(...judged(all.slice(gutters.length), all));
  strips(NARROWEST, gutters, (gutter) => {
    const { strip, rows, top, bottom } = gutter;
    if (rows >= GOES_ON && gutters.some((g) => g.isText && overlap(g.strip, strip) > 0.5 * Math.min(g.strip.to - g.strip.from, strip.to - strip.from)
      && Math.max(g.top - bottom, top - g.bottom) < INTERRUPTED * usual)) gutters.push({ ...gutter, isText: true });
  });
  return gutters;
}

/** The nearest word on the same row that ends before this one begins. */
export function wordBefore(words, at) {
  const word = words[at];
  let best = null;
  for (const step of [-1, 1]) {
    for (let i = at + step; words[i] && Math.abs(words[i].y - word.y) <= SAME_ROW * word.height; i += step) {
      if (words[i].x1 <= word.x0 && (!best || words[i].x1 > best.x1)) best = words[i];
    }
  }
  return best;
}

/** From each line down to the next one under it. */
const steps = (lines) => lines.flatMap((line, i) => {
  const next = lines.slice(i + 1).find((other) => other.y - line.y > SAME_ROW * line.height
    && Math.min(other.x1, line.x1) > Math.max(other.x0, line.x0));
  return next ? [next.y - line.y] : [];
});

/** Follow the white up and down from word `start`, narrowing it to what the others leave free. */
export function followWhite(words, start, space, least) {
  const strip = { ...space };
  const walk = (step) => {
    let at = start;
    while (words[at + step]) {
      const { x0, x1, height } = words[at + step];
      if (x1 > strip.from && x0 < strip.to) {
        const before = x0 - strip.from;
        const after = strip.to - x1;
        if (Math.max(before, after) >= least) {
          if (before >= after) strip.to = x0;
          else strip.from = x1;
        } else if (Math.min(x1 - strip.from, strip.to - x0) > TOUCHES * height) return at;
      }
      at += step;
    }
    return at;
  };
  const near = words.slice(walk(-1), walk(1) + 1);
  const middle = (strip.from + strip.to) / 2;
  const sides = [near.filter((word) => middleOf(word) > middle), near.filter((word) => middleOf(word) <= middle)];
  return {
    strip,
    rows: Math.min(...sides.map((side) => rowsOf(side).length)),
    top: Math.max(...sides.map((side) => side[0]?.y ?? Infinity)),
    bottom: Math.min(...sides.map((side) => side[side.length - 1]?.y ?? -Infinity)),
  };
}

const widthOf = ({ from, to }) => to - from;
const rangeOf = ({ top, bottom }) => ({ from: top, to: bottom });
const lengthsOf = (rows) => rows.map((row) => Math.max(...row.map((line) => line.x1)) - Math.min(...row.map((line) => line.x0)));

/** Do two gutters begin and end on the same rows, or have most of their rows in common? The
 * white behind the numbers of a list has fewer: there is none where an item goes on. */
const runBeside = (a, b, high) => (Math.abs(a.top - b.top) < high && Math.abs(a.bottom - b.bottom) < high)
  || (Math.min(a.rows, b.rows) >= SAME_ROWS * Math.max(a.rows, b.rows)
    && overlap(rangeOf(a), rangeOf(b)) >= SAME_ROWS * Math.max(a.bottom - a.top, b.bottom - b.top));

/** In how many of the rows of a gutter is there text between it and another strip? */
function textBetween(lines, gutter, strip) {
  const [left, right] = gutter.strip.from < strip.from ? [gutter.strip, strip] : [strip, gutter.strip];
  const here = lines.filter((line) => passes(gutter, line));
  const between = here.filter((line) => middleOf(line) > (left.from + left.to) / 2 && middleOf(line) < (right.from + right.to) / 2);
  return between.length ? rowsOf(between).length / rowsOf(here).length : 0;
}

/**
 * Is the first only a part of the second? Where there is text between them in a few rows
 * only, two strips are one gutter: a line is printed in the middle of it, or a few lines
 * are longer than the others and have a space just there.
 */
function isPartOf(lines, gutter, whole) {
  if (whole === gutter || whole.top > gutter.bottom || whole.bottom < gutter.top || whole.rows < gutter.rows) return false;
  const isNarrower = widthOf(gutter.strip) <= widthOf(whole.strip);
  if (whole.rows === gutter.rows && !isNarrower) return false;
  return textBetween(lines, gutter, whole.strip) < (isNarrower && gutter.rows < PART * whole.rows ? SOME : FEW);
}

/** Between the numbers of a list and its text there is less white than between two columns. */
const isBehindNumbers = (gap, gutter) => widthOf(gap.strip) < BEHIND_NUMBERS * widthOf(gutter.strip);

/**
 * What stands on the two sides of a gutter, up to the next one?
 * @param {LevelLine[]} lines  or pieces of them
 * @param {{strip: object, rows: number, top: number, bottom: number}} gutter
 * @param {Array<typeof gutter>} gutters  all there are
 * @returns {{isText: boolean, hasNumbers: boolean}}  isText: lines of text on both, not the cells of a table.
 *   hasNumbers: on one of them something as narrow as the numbers of a list
 */
function judge(lines, gutter, gutters) {
  const { strip, rows } = gutter;
  const high = median(lines.map((line) => line.height));
  const here = lines.filter((line) => passes(gutter, line));
  const sides = [1, -1].map((side) => {
    const isBeyond = (line, { from, to }) => (middleOf(line) - (from + to) / 2) * side > 0;
    const next = gutters.filter((g) => (side > 0 ? g.strip.from >= strip.to : g.strip.to <= strip.from) && textBetween(here, g, strip) >= SOME)
      .sort((a, b) => (a.strip.from - b.strip.from) * side);
    let beyond = here.filter((line) => isBeyond(line, strip));
    let hasNumbers = false;
    // The numbers of a list stand where its lines begin. They are no part of the text behind them.
    while (side < 0 && next.length && isBehindNumbers(next[0], gutter)) {
      const isNumber = (line) => passes(next[0], line) && !isBeyond(line, next[0].strip);
      if (median(lengthsOf(rowsOf(beyond.filter(isNumber)))) >= NUMBERS * high) break;
      beyond = beyond.filter((line) => !isNumber(line));
      hasNumbers = true;
      next.shift();
    }
    const column = rowsOf(beyond.filter((line) => !next.some((g) => passes(g, line) && isBeyond(line, g.strip))));
    const lengths = lengthsOf(column);
    return { column: column.map(([line]) => line), lengths, hasNumbers: hasNumbers || median(lengths) < NUMBERS * high };
  });
  const usual = median(sides.flatMap(({ lengths }) => lengths));
  const isEven = sides.every(({ lengths }) => lengths.filter((length) => Math.abs(length - usual) < EVEN * usual).length >= EVEN_LINES * lengths.length);
  return {
    isText: sides.every(({ column, lengths }) => column.length >= rows / 2 && !isTable(column)
      && median(lengths) >= (isEven ? MIN_VERSE : MIN_COLUMN) * median(column.map((line) => line.height))),
    hasNumbers: sides.some((side) => side.hasNumbers),
  };
}

/**
 * Cut the boxes that lie over a tall gutter.
 * @param {import('./boxes').TiltedBox[]} boxes  with their ink
 * @returns {import('./boxes').TiltedBox[]}
 */
export function cutAtGutters(boxes) {
  const { lines, ink } = layOut(boxes);
  const gutters = tallGutters(ink).filter((gutter) => gutter.isText);
  if (!gutters.length) return boxes;
  // A space between two words of a headline may stand over a gutter by chance.
  const headlines = new Set(headlineRows(lines, gutters).flatMap(({ from, to }) => lines.slice(from, to).map((line) => line.index)));
  const inkOf = boxes.map(() => []);
  for (const piece of ink) inkOf[piece.index].push(piece);

  return boxes.flatMap((box, index) => {
    if (headlines.has(index)) return [box];
    const words = inkOf[index].filter((piece) => !piece.rule);
    const cuts = gutters.filter((gutter) => {
      const { strip } = gutter;
      const middle = (strip.from + strip.to) / 2;
      const before = words.filter((word) => middleOf(word) < middle);
      const after = words.filter((word) => middleOf(word) >= middle);
      if (!before.length || !after.length || !passes(gutter, after[0])) return false;
      const space = { from: Math.max(...before.map((word) => word.x1)), to: Math.min(...after.map((word) => word.x0)) };
      return overlap(space, strip) > 0.5 * Math.min(space.to - space.from, strip.to - strip.from);
    });
    if (!cuts.length) return [box];
    const parts = new Map();
    for (const piece of inkOf[index]) {
      // The printed line in the gutter is not to be read.
      if (piece.rule && cuts.some(({ strip }) => overlap({ from: piece.x0, to: piece.x1 }, strip) > 0)) continue;
      const at = cuts.filter(({ strip }) => (strip.from + strip.to) / 2 < middleOf(piece)).length;
      const part = parts.get(at) ?? { from: Infinity, to: -Infinity };
      parts.set(at, { from: Math.min(part.from, piece.from), to: Math.max(part.to, piece.to) });
    }
    const ordered = [...parts.values()].sort((a, b) => a.from - b.from);
    return ordered.map(({ from, to }, i) => partOf(box, i ? from : 0, i + 1 < ordered.length ? to : box.width));
  });
}

/**
 * Every gutter there is, seen from each of its lines.
 *
 * @param {LevelLine[]} lines
 * @param {TallGutter[]} tall  the tall ones of the whole page
 * @param {Gutter[]} [sure]    the others of the whole page. Where one of them runs in the
 *   same place, a short one, as between two headlines, needs less room
 * @returns {Gutter[]}
 */
export function findGutters(lines, tall, sure = []) {
  if (lines.length < 2 * MIN_ROWS) return [];
  const found = lines.flatMap((line, i) => {
    const other = neighbour(lines, line);
    return (other && followGutter(lines, i, other.x1, line.x0, tall)) ?? [];
  });
  const isWide = ({ rows, width }) => width >= (SHORT_GUTTER[rows] ?? 0);
  const wide = found.filter(isWide);
  return found.filter((gutter) => {
    const { rows, strip, top, bottom, first, second } = gutter;
    const same = tall.filter((g) => overlap(g.strip, strip) > 0);
    if (same.some((g) => g.isText)) return true;
    if (same.some((g) => g.top <= bottom && g.bottom >= top)) return false;
    if (rows >= ROWS_TO_TELL) return isWide(gutter) && judge(lines, gutter, wide).isText;
    return [first, second].every((side) => typicalLength(side) >= MIN_COLUMN && !isTable(side))
      && (isWide(gutter) || sure.some((g) => overlap(g.strip, strip) > 0));
  });
}

/** Does the first strip run between the second and this line? */
const isBetween = (strip, other, line) => {
  const middle = (strip.from + strip.to) / 2;
  return (middleOf(line) > middle) === (middle > other.from);
};

/** The nearest line that ends before `line` begins, on about the same row. */
function neighbour(lines, line) {
  let best = null;
  for (const other of lines) {
    if (Math.abs(other.y - line.y) < Math.max(line.height, other.height) && other.x1 < line.x0 && (!best || other.x1 > best.x1)) best = other;
  }
  return best;
}

/**
 * Follow a white strip up and down from line `start`, narrowing it to what the
 * lines leave free, until a line crosses it.
 * @returns {Gutter|null}  whether it is one, findGutters decides
 */
function followGutter(lines, start, from, to, tall) {
  const strip = { from, to };
  const isKnown = tall.some((gutter) => gutter.isText && overlap(gutter.strip, strip) > 0);
  const width = lines[start].height * (isKnown ? NARROWEST : MIN_GUTTER);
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
  // The row of what crosses it is no longer beside it, though a piece of that may be.
  const [upper, lower] = [lines[top - 1], lines[bottom + 1]];
  while (upper && top < bottom && lines[top].y - upper.y <= ON_ITS_ROW * upper.height) top += 1;
  while (lower && bottom > top && lower.y - lines[bottom].y <= ON_ITS_ROW * lower.height) bottom -= 1;
  const middle = (strip.from + strip.to) / 2;
  const isFirst = (line) => middleOf(line) > middle;
  // The gutter lasts as long as there are lines on both sides of it.
  const reach = [true, false].map((side) => {
    const rows = lines.slice(top, bottom + 1).filter((l) => isFirst(l) === side);
    return { top: Math.min(...rows.map((l) => l.y - l.height / 2)), bottom: Math.max(...rows.map((l) => l.y + l.height / 2)) };
  });
  const high = Math.max(reach[0].top, reach[1].top);
  const low = Math.max(reach[0].bottom, reach[1].bottom);
  const aside = UNEVEN * lines[start].height;
  while (top < bottom && lines[top].y < high - aside) top += 1;
  while (bottom > top && lines[bottom].y > low + aside) bottom -= 1;

  const beside = lines.slice(top, bottom + 1);
  const first = beside.filter(isFirst);
  const second = beside.filter((l) => !isFirst(l));
  if (!first.length || !second.length) return null;
  const reaches = { top: Math.max(first[0].y, second[0].y), bottom: Math.min(first[first.length - 1].y, second[second.length - 1].y) };
  // What stands beyond the next column does not count, nor what sticks out over the white.
  const others = tall.filter((g) => g.isText && overlap(g.strip, strip) <= 0 && textBetween(beside, { strip, ...reaches }, g.strip) >= SOME);
  const isNext = (line) => overlap({ from: line.x0, to: line.x1 }, strip) <= 0 && !others.some((g) => passes(g, line) && isBetween(g.strip, strip, line));
  const rows = Math.min(...[first, second].map((side) => rowsOf(side.filter(isNext)).length));
  if (rows < MIN_ROWS) return null;
  const wide = (strip.to - strip.from) / median(beside.map((line) => line.height));
  return {
    rows,
    width: wide,
    strip,
    size: rows + wide / 1e4,
    crossed,
    ...reaches,
    above: lines.slice(0, top),
    first,
    second,
    below: lines.slice(bottom + 1),
  };
}

/** Half of the text is in lines at least this long, in line heights. */
function typicalLength(lines) {
  const lengths = lines.map((l) => (l.x1 - l.x0) / l.height).sort((a, b) => b - a);
  const half = lengths.reduce((sum, v) => sum + v, 0) / 2;
  let sum = 0;
  return lengths.find((length) => { sum += length; return sum >= half; });
}

/**
 * Does a line that ends a gutter lie across it? Where the column between two others is
 * empty, the white is as wide as it is, and its last line only ends there.
 * @param {TallGutter[]} tall
 */
export function liesAcross({ x0, x1 }, { strip }, tall) {
  const inside = tall.filter((g) => g.isText && overlap(g.strip, strip) > 0);
  return !inside.length || inside.some((g) => overlap(g.strip, { from: x0, to: x1 }) > 0);
}

/**
 * Is this only a line of one column, while the text goes on in another? There it leaves
 * more white than usual where a headline stands beside it.
 * @param {LevelLine} line
 * @param {Gutter[]} gutters  all there are
 */
export function goesOnBeside({ x0, x1, y }, gutters) {
  return gutters.some(({ strip, first, second }) => {
    let other = null;
    if (x0 >= strip.to) other = second;
    else if (x1 <= strip.from) other = first;
    const below = other?.findIndex((line) => line.y > y) ?? 0;
    return below > 0 && other[below].y - other[below - 1].y < GOES_ON_BY * median(steps(other));
  });
}

/** Is there nothing beside this line, from edge to edge? */
export function standsAlone(lines, at) {
  const { y, height } = lines[at];
  return lines.every((line, i) => i === at || Math.abs(line.y - y) > (line.height + height) / 4);
}

/**
 * Headlines over several columns: rows with nothing beside them that have more white
 * above and below than the others, or are set in the middle, over a gutter. (A space
 * between two of their words may stand over it.)
 * @param {LevelLine[]} lines
 * @param {TallGutter[]} tall
 * @returns {Array<{from: number, to: number}>}  which of the lines, `to` not included: one, or several words next to each other
 */
export function headlineRows(lines, tall) {
  const least = FREE * median(steps(lines));
  const longest = (row) => row.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
  const isFree = ({ from, to, row }) => {
    const { y } = longest(row);
    return (!from || y - lines[from - 1].y > least) && (to === lines.length || lines[to].y - y > least);
  };

  /** Does it begin further inside than the lines above and below, and end on the other side of a gutter? */
  const isInTheMiddle = ({ from, to, row }) => {
    const { y, height } = longest(row);
    const x0 = Math.min(...row.map((word) => word.x0));
    const x1 = Math.max(...row.map((word) => word.x1));
    const columns = tall.filter((g) => g.isText && passes(g, { y, height }));
    if (!columns.some(({ strip }) => x0 < strip.from - height && x1 > strip.to + height)) return false;
    if (lines.some((line, i) => (i < from || i >= to) && Math.abs(line.y - y) < BESIDE * height)) return false;
    // Two columns that were taken for one line begin at the next gutter.
    if (columns.some(({ strip }) => strip.from > x1 - height && strip.from - x1 <= INDENT * height)) return false;
    const covers = (line) => line.x0 < x1 - height && line.x1 > x1 && Math.abs(line.y - y) < NEAR_ROWS * height;
    return [lines.slice(0, from).reverse().find(covers), lines.slice(to).find(covers)].every((line) => line && line.x1 - x1 > INDENT * height);
  };

  const rows = [];
  for (const row of rowsOf(lines)) {
    const last = rows[rows.length - 1];
    const { y, height } = last ? longest(last) : row[0];
    // A stain, or something else that is small, may be beside the lower half of a headline.
    if (last && row.every((piece) => piece.height < height && piece.y - y <= SAME_ROW * height)) last.push(...row);
    else rows.push(row);
  }
  let to = 0;
  return rows.map((row) => {
    const from = to;
    to += row.length;
    return { from, to, row };
  }).filter(({ row }) => {
    const words = [...row].sort((a, b) => a.x0 - b.x0);
    return words.every((word, i) => !i || word.x0 - words[i - 1].x1 < WORD_SPACE * word.height);
  }).filter((row) => isFree(row) || isInTheMiddle(row));
}
