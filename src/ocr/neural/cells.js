/**
 * Tables with printed borders.
 *
 * A row of a table is read across, cell by cell. Where a cell holds several
 * lines, all of them come before the next cell: lines on the same height in
 * two cells have nothing to do with each other. Where a row begins and ends
 * only the printed lines tell, so this looks at tables that have some.
 *
 * Many tables have few: one above, one under the heads of the columns and one
 * below. Between those stand many rows, not the lines of one.
 *
 * Pure geometry, tested with drawn pages.
 *
 * @typedef {import('./level').LevelLine} LevelLine
 */
import { median, rowsOf } from './level';

/** Borders less than this apart (line heights) are one: it is seen from the lines above it and below. */
const SAME_BORDER = 0.5;

/** Fewer of them make no table: a page may have a line under its heading and one over its notes. */
const MIN_BORDERS = 3;

/** The lines of two cells may overlap by this much (line heights): boxes are drawn a little too wide. */
const OVERLAP = 0.3;

/**
 * Cells hold different numbers of lines. So this share of the places is empty
 * where there are several between two borders (in practice tables 20 to 50%,
 * where they are rows of the table under 10%) ...
 */
const EMPTY_PLACES = 1 / 6;

/** ... and in a cell they follow each other. Where one is farther from the last than usual by this, a new row begins. */
const APART = 1.5;

/**
 * Take the cells of a table apart, where they hold several lines.
 * @param {LevelLine[]} lines  of one column, or a table, from top to bottom
 * @returns {LevelLine[][]}  what is to be read one after the other
 */
export function cellsOf(lines) {
  const height = median(lines.map((line) => line.height));
  const borders = [];
  for (const y of lines.flatMap((line) => line.borders).sort((a, b) => a - b)) {
    const last = borders[borders.length - 1];
    if (last && y - last.to < SAME_BORDER * height) last.to = y;
    else borders.push({ from: y, to: y });
  }
  if (borders.length < MIN_BORDERS) return [lines];

  // What is above the first border, between each two, and below the last.
  const stretches = Array.from({ length: borders.length + 1 }, () => []);
  for (const line of lines) stretches[borders.filter(({ from, to }) => (from + to) / 2 < line.y).length].push(line);
  const rows = stretches.map((row, i) => {
    const cells = i > 0 && i < borders.length ? columnsOf(row, OVERLAP * height) : [row];
    const isHigh = cells.length > 1 && cells.some((cell) => rowsOf(cell).length > 1);
    return isHigh ? { cells, ...placesOf(cells) } : { cells: [row], places: 0, empty: 0 };
  });
  const sum = (key) => rows.reduce((n, row) => n + row[key], 0);
  if (!sum('places') || sum('empty') < EMPTY_PLACES * sum('places')) return [lines];

  const parts = [[]];
  for (const { cells, places } of rows) {
    if (places) parts.push(...cells, []);
    else parts[parts.length - 1].push(...cells[0]);
  }
  return parts.filter((part) => part.length);
}

/** Lines that stand above each other, column by column, the one read first in front. */
function columnsOf(lines, overlap) {
  const columns = [];
  for (const line of [...lines].sort((a, b) => b.x1 - a.x1)) {
    const last = columns[columns.length - 1];
    if (last && line.x1 - last.x0 > overlap) {
      last.x0 = Math.min(last.x0, line.x0);
      last.lines.push(line);
    } else columns.push({ x0: line.x0, lines: [line] });
  }
  return columns.map((column) => column.lines.sort((a, b) => a.y - b.y));
}

/** How many lines there is room for in cells that stand beside each other, and how many are missing. */
function placesOf(cells) {
  const each = cells.map(rowsOf);
  const steps = each.flatMap((rows) => rows.slice(1).map((row, i) => row[0].y - rows[i][0].y));
  const places = rowsOf(cells.flat().sort((a, b) => a.y - b.y)).length * cells.length;
  const isApart = steps.some((step) => step > APART * median(steps));
  return { places, empty: isApart ? 0 : places - each.flat().length };
}
