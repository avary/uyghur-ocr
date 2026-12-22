/**
 * Reading order for the lines found on a page.
 *
 * The finder returns boxes in no particular order. A page is read column by
 * column, from the right for Uyghur; a headline over two columns comes first
 * and a page number under them last. So this looks for gutters: upright white
 * strips with lines on both sides (see gutters.js). A headline that crosses a
 * gutter ends it. What is above the gutter is read first, then the right column,
 * the left one, and what is below, each part searched for gutters again.
 *
 * A headline is often narrower than its article. Where it crosses one gutter and
 * nothing stands beside it, a new article begins there in every column; so it
 * does where it crosses none, but stands alone with white above and below, or in
 * the middle of the page.
 *
 * A table is read row by row, and in a row one cell after the other (cells.js).
 *
 * Pure geometry, tested with drawn pages.
 */
import { cellsOf } from './cells';
import { findGutters, goesOnBeside, headlineRows, liesAcross, standsAlone, tallGutters } from './gutters';
import { layOut, median, SAME_ROW } from './level';
import { tablesOf } from './tables';

/** A new paragraph: this many times the usual distance to the line above. */
const PARAGRAPH_GAP = 1.45;

/** ... or a clear change in the size of the letters. */
const SIZE_CHANGE = 1.45;

/**
 * @param {import('./boxes').TiltedBox[]} boxes
 * @param {object} [options]
 * @param {'rtl'|'ltr'} [options.direction]
 * @param {boolean} [options.across]  read every row from edge to edge, whatever
 *   gutters there are: couplets stand in two columns too
 * @returns {{rows: Array<{items: number[], paragraph: boolean}>, columns: number, cells: Map<number, import('./tables').CellPart[]>}}
 *   rows in reading order: `items` are indices into `boxes`, first read first;
 *   `paragraph` says that a new paragraph starts here. `columns` is the most
 *   that stand side by side; `cells` tells for the boxes of a table which part of
 *   them stands in which cell
 */
export function readingOrder(boxes, { direction = 'rtl', across = false } = {}) {
  // On a level page, with "read first" always on the right.
  const { lines, ink } = layOut(boxes, direction);
  const inRows = (part) => cellsOf(part).flatMap(toRows);
  if (across) return { rows: inRows(lines), columns: 1, cells: tablesOf(lines, ink) };
  const tall = tallGutters(ink);
  const { parts, columns } = split(lines, { tall, sure: findGutters(lines, tall) });
  const cells = new Map();
  for (const part of parts) {
    const next = 1 + Math.max(-1, ...[...cells.values()].flat().map((cell) => cell.table));
    for (const [index, places] of tablesOf(part, ink, next)) cells.set(index, places);
  }
  return { rows: parts.flatMap(inRows), columns, cells };
}

/**
 * Cut a stretch of the page into parts, each a single column.
 * @param {import('./level').LevelLine[]} lines
 * @param {{tall: import('./gutters').TallGutter[], sure: import('./gutters').Gutter[]}} page
 *   the gutters of the whole page
 * @returns {{parts: object[][], columns: number, opens: boolean, closes: boolean}}
 *   parts in reading order; whether nothing stands beside the first, the last
 */
function split(lines, page) {
  if (!lines.length) return { parts: [], columns: 0, opens: false, closes: false };
  const splitOn = (part) => split(part, page);
  const gutters = findGutters(lines, page.tall, page.sure);
  if (!gutters.length) return { parts: [lines], columns: 1, opens: true, closes: true };

  const goesOn = (side, { y }) => side[0].y < y && side[side.length - 1].y > y;
  const headlines = [
    ...headlineRows(lines, page.tall).filter(({ from }) => gutters.some(({ first, second }) => goesOn(first, lines[from]) && goesOn(second, lines[from]))),
    ...gutters.flatMap((gutter) => gutter.crossed.filter((at) => standsAlone(lines, at) && liesAcross(lines[at], gutter, page.tall)
      && !goesOnBeside(lines[at], gutters)))
      .map((at) => ({ from: at, to: at + 1 })),
  ].sort((a, b) => a.from - b.from || b.to - a.to).filter(({ from }, i, all) => !i || from >= all[i - 1].to);
  if (headlines.length) {
    const ends = [...headlines, { from: lines.length, to: lines.length }];
    return stack(ends.flatMap(({ from, to }, i) => [lines.slice(i ? ends[i - 1].to : 0, from), lines.slice(from, to)]).map(splitOn));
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
