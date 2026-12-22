/**
 * Tables with printed borders.
 *
 * A row of a table is read across, cell by cell. Where a cell holds several
 * lines, all of them come before the next cell: lines on the same height in
 * two cells have nothing to do with each other. Where a row begins and ends
 * the printed lines tell, so this looks at tables that have some.
 *
 * Many tables have few: one above, one under the heads of the columns and one
 * below. Between those stand many rows, not the lines of one. If their cells
 * hold several lines, more white between the rows than in the cells tells
 * where the next one begins.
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
 * From one row to the next it is this many times as far as from line to line in a
 * cell. That is the smallest step from one line down to another, but for this share
 * of them: two may be so near by mistake.
 */
const ROW_GAP = 1.2;
const TOO_NEAR = 0.05;

/** At least this share of such rows have something in two columns or more: a paragraph of its own in one cell is no row. */
const FILLED = 0.75;

/**
 * What stands between the borders of a table?
 * @param {LevelLine[]} lines  of one column, or a table, from top to bottom
 * @returns {{borders: number[], bands: Array<{lines: LevelLine[], cells: LevelLine[][]}>}}
 *   the borders (y), printed ones and white that is as good, and what is above the
 *   first, between each two, and below the last. `cells`: the cells there, if each
 *   holds lines that belong together
 */
export function bandsOf(lines) {
  const height = median(lines.map((line) => line.height));
  const printed = printedBorders(lines, height);
  const white = between(lines, printed).slice(1, -1).flatMap((band) => whiteBorders(columnsOf(band.lines, OVERLAP * height)));
  for (const borders of white.length ? [[...printed, ...white].sort((a, b) => a - b), printed] : [printed]) {
    const bands = between(lines, borders);
    const high = bands.slice(1, -1).flatMap((band) => {
      const cells = columnsOf(band.lines, OVERLAP * height);
      return cells.length > 1 && cells.some((cell) => rowsOf(cell).length > 1) ? [{ band, cells, ...placesOf(cells) }] : [];
    });
    const sum = (key) => high.reduce((n, row) => n + row[key], 0);
    if (high.length && sum('empty') >= EMPTY_PLACES * sum('places')) {
      for (const { band, cells } of high) band.cells = cells;
      return { borders, bands };
    }
  }
  return { borders: printed, bands: between(lines, printed) };
}

/** How high the printed borders of these lines run, if they are enough for a table. */
function printedBorders(lines, height) {
  const seen = [];
  for (const y of lines.flatMap((line) => line.borders).sort((a, b) => a - b)) {
    const last = seen[seen.length - 1];
    if (last && y - last.to < SAME_BORDER * height) last.to = y;
    else seen.push({ from: y, to: y });
  }
  return seen.length < MIN_BORDERS ? [] : seen.map(({ from, to }) => (from + to) / 2);
}

/** Where rows stand apart there is white across all columns, as good as a border. */
function whiteBorders(columns) {
  if (columns.length < 2) return [];
  const steps = columns.flatMap((column) => stepsOf(rowsOf(column).map(([line]) => line))).sort((a, b) => a - b);
  const near = steps[Math.floor(TOO_NEAR * steps.length)];
  const lines = columns.flat().sort((a, b) => a.y - b.y);
  const borders = stepsOf(lines).flatMap((step, i) => (step > ROW_GAP * near ? [lines[i].y + step / 2] : []));
  const rows = columns.map((column) => between(column, borders)).reduce((sum, bands) => bands.map(({ lines: own }, i) => (sum[i] ?? 0) + (own.length ? 1 : 0)), []);
  return rows.filter((filled) => filled > 1).length < FILLED * rows.length ? [] : borders;
}

/** What is above the first border, between each two, and below the last. */
function between(lines, borders) {
  const bands = Array.from({ length: borders.length + 1 }, () => ({ lines: [], cells: [] }));
  for (const line of lines) bands[borders.filter((y) => y < line.y).length].lines.push(line);
  return bands;
}

/** How far it is from each line down to the next. */
const stepsOf = (lines) => lines.slice(1).map((line, i) => line.y - lines[i].y);

/**
 * Take the cells of a table apart, where they hold several lines.
 * @param {LevelLine[]} lines  of one column, or a table, from top to bottom
 * @returns {LevelLine[][]}  what is to be read one after the other
 */
export function cellsOf(lines) {
  const parts = [[]];
  for (const { lines: across, cells } of bandsOf(lines).bands) {
    if (cells.length) parts.push(...cells, []);
    else parts[parts.length - 1].push(...across);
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
  const steps = each.flatMap((rows) => stepsOf(rows.map(([line]) => line)));
  const places = rowsOf(cells.flat().sort((a, b) => a.y - b.y)).length * cells.length;
  const isApart = steps.some((step) => step > APART * median(steps));
  return { places, empty: isApart ? 0 : places - each.flat().length };
}
