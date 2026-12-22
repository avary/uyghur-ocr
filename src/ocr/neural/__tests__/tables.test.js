import { describe, expect, it } from 'vitest';
import { layOut } from '../level';
import { readingOrder } from '../order';
import { tablesOf } from '../tables';

const HEIGHT = 20;
const STEP = 30;

/** One box round some words, given as [left, right], with a little room at its ends. */
function box(words, cy, { borders = [], rules = [] } = {}) {
  const room = 0.3 * HEIGHT;
  const x0 = Math.min(...words.map((w) => w[0])) - room;
  const x1 = Math.max(...words.map((w) => w[1])) + room;
  const ink = [...words.map((w) => [...w, false]), ...rules.map((w) => [...w, true])]
    .map(([from, to, rule]) => ({ from: from - x0, to: to - x0, rule })).sort((a, b) => a.from - b.from);
  return { cx: (x0 + x1) / 2, cy, width: x1 - x0, height: HEIGHT, angle: 0, ink, borders: borders.map((y) => y - cy) };
}

/** Words of these lengths, from right to left, beginning at `right`. */
function words(right, lengths, space = 7) {
  let at = right;
  return lengths.map((length) => {
    const word = [at - length, at];
    at -= length + space;
    return word;
  });
}

/** A line of text set to a full width of 600 pixels. Its spaces are a third to a half as wide as it is high, and every seed gives other words. */
function text(seed, cy) {
  let state = seed;
  const random = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
  const space = 6 + 5 * random();
  const lengths = [];
  while (lengths.reduce((sum, v) => sum + v + space, 0) < 600) lengths.push(25 + Math.floor(random() * 60));
  lengths.pop();
  const more = (600 + space - lengths.reduce((sum, v) => sum + v + space, 0)) / lengths.length;
  return box(words(600, lengths.map((length) => length + more), space), cy);
}

/** What stands in which cell: "table.row.column", for each box from right to left. */
function cellsOn(boxes) {
  const { lines, ink } = layOut(boxes);
  const found = tablesOf(lines, ink);
  return boxes.map((_, i) => (found.get(i) ?? []).map(({ table, row, column }) => `${table}.${row}.${column}`).join(' '));
}

/** Rows of cells, each cell one line of words (their lengths), in columns that begin at 600, 400 and 200. */
const COLUMNS = [600, 400, 200];
const CELLS = [
  [[60, 40], [50], [30]], [[70], [40, 60], [55]], [[30, 50, 40], [80], [20, 30]], [[90], [35, 35], [60]], [[45, 45], [70, 30], [25]], [[65], [20], [70]],
];

describe('tablesOf', () => {
  it('knows the row and the column of what stands between printed borders', () => {
    const rows = CELLS.slice(0, 3).flatMap((cells, r) => cells.map((cell, c) => (
      box(words(COLUMNS[c], cell), 100 + STEP * r, { borders: [100 + STEP * (r - 0.5), 100 + STEP * (r + 0.5)] }))));
    expect(cellsOn(rows)).toEqual(['0.0.0', '0.0.1', '0.0.2', '0.1.0', '0.1.1', '0.1.2', '0.2.0', '0.2.1', '0.2.2']);
  });

  it('cuts a line that was found across several columns', () => {
    const rows = CELLS.map((cells, r) => box(cells.flatMap((cell, c) => words(COLUMNS[c], cell)), 100 + STEP * r));
    expect(cellsOn(rows)).toEqual(rows.map((_, r) => `0.${r}.0 0.${r}.1 0.${r}.2`));
    // Each part begins and ends with its words.
    const { lines, ink } = layOut(rows);
    const { from, to } = tablesOf(lines, ink).get(0)[1];
    const left = rows[0].cx - rows[0].width / 2;
    expect([left + from, left + to].map(Math.round)).toEqual([350, 400]);
  });

  it('takes all lines between two borders for one row where cells hold several', () => {
    // Three lines beside one, in every row: a cell is read to its end.
    const high = 3 * STEP + 10;
    const rows = [0, 1, 2].flatMap((r) => {
      const middle = 100 + high * r;
      const near = (cy) => [middle - high / 2, middle + high / 2].filter((y) => Math.abs(y - cy) < 1.4 * HEIGHT);
      return [
        box(words(600, [80, 60]), middle, { borders: near(middle) }),
        ...[-1, 0, 1].map((i) => box(words(400, [70, 80, 90]), middle + STEP * i, { borders: near(middle + STEP * i) })),
      ];
    });
    expect(cellsOn(rows)).toEqual([0, 1, 2].flatMap((r) => [`0.${r}.0`, `0.${r}.1`, `0.${r}.1`, `0.${r}.1`]));
  });

  it('leaves an empty cell empty', () => {
    const rows = CELLS.map((cells, r) => box(cells.flatMap((cell, c) => (r === 2 && c === 1 ? [] : words(COLUMNS[c], cell))), 100 + STEP * r));
    expect(cellsOn(rows)[2]).toBe('0.2.0 0.2.2');
  });

  it('puts a line across all columns into the first of them, and goes on with the table', () => {
    const rows = CELLS.map((cells, r) => box(cells.flatMap((cell, c) => words(COLUMNS[c], cell)), 100 + STEP * r));
    const across = [...rows.slice(0, 3), box(words(500, [90, 80, 95, 60]), 190), ...rows.slice(3).map((row) => ({ ...row, cy: row.cy + STEP }))];
    expect(cellsOn(across)).toEqual(across.map((_, r) => (r === 3 ? '0.3.0' : `0.${r}.0 0.${r}.1 0.${r}.2`)));
  });

  it('does not take the text above and below for rows', () => {
    const rows = CELLS.map((cells, r) => box(cells.flatMap((cell, c) => words(COLUMNS[c], cell)), 160 + STEP * r));
    const found = cellsOn([...[1, 2, 3].map((seed) => text(seed, 40 + STEP * seed)), ...rows, ...[4, 5].map((seed) => text(seed, 220 + STEP * seed))]);
    expect(found.slice(0, 3)).toEqual(['', '', '']);
    expect(found.slice(3, -2)).toEqual(rows.map((_, r) => `0.${r}.0 0.${r}.1 0.${r}.2`));
    expect(found.slice(-2)).toEqual(['', '']);
  });

  it('sees no table in text whose wide spaces stand above each other', () => {
    // Long words on narrow lines, so the spaces are wide, and those in the middle stand in one place.
    const lines = [100, 180, 60, 220, 140, 200].map((length, i) => box([
      ...words(600, [length, 276 - length], 16), ...words(292, [240 - length, length + 36], 16),
    ], 100 + STEP * i));
    expect(cellsOn(lines)).toEqual(lines.map(() => ''));
  });

  it('sees no table in a list with numbers', () => {
    const lines = [[90, 80, 70], [60, 95, 85], [75, 70, 90, 40], [80, 65, 60], [95, 90, 30], [70, 85, 75]];
    const list = lines.map((lengths, i) => box([[585, 600], ...words(560, lengths)], 100 + STEP * i));
    expect(cellsOn(list)).toEqual(list.map(() => ''));
  });

  it('knows the columns by the words, not by the printed lines between them', () => {
    const rows = CELLS.map((cells, r) => box(cells.flatMap((cell, c) => words(COLUMNS[c], cell)), 100 + STEP * r, { rules: [[408, 410], [208, 210]] }));
    expect(cellsOn(rows)).toEqual(rows.map((_, r) => `0.${r}.0 0.${r}.1 0.${r}.2`));
  });

  it('copes with nothing, and with boxes whose ink is not known', () => {
    expect(tablesOf([], [])).toEqual(new Map());
    const { lines, ink } = layOut([{ cx: 100, cy: 50, width: 180, height: HEIGHT, angle: 0 }]);
    expect(tablesOf(lines, ink)).toEqual(new Map());
  });
});

describe('the tables of a page', () => {
  const table = (top) => CELLS.map((cells, r) => box(cells.flatMap((cell, c) => words(COLUMNS[c], cell)), top + STEP * r));

  it('are counted from the first', () => {
    const page = [...table(100), ...[1, 2, 3, 4].map((seed) => text(seed, 280 + STEP * seed)), ...table(460)];
    const { cells } = readingOrder(page);
    const numbers = page.map((_, i) => cells.get(i)?.[0].table);
    expect(numbers).toEqual([0, 0, 0, 0, 0, 0, undefined, undefined, undefined, undefined, 1, 1, 1, 1, 1, 1]);
  });

  it('are found on a page that is turned a little', () => {
    const turned = table(100).map((b) => ({
      ...b, cx: b.cx * Math.cos(0.03) - b.cy * Math.sin(0.03), cy: b.cx * Math.sin(0.03) + b.cy * Math.cos(0.03), angle: 0.03,
    }));
    const { cells } = readingOrder(turned);
    expect(turned.map((_, i) => cells.get(i).map(({ row, column }) => `${row}.${column}`).join(' '))).toEqual(turned.map((_, r) => `${r}.0 ${r}.1 ${r}.2`));
  });

  it('are found too where every row is to be read from edge to edge', () => {
    const { rows, cells } = readingOrder(table(100), { across: true });
    expect(rows.map(({ items }) => items)).toEqual(CELLS.map((_, r) => [r]));
    expect([...cells.values()].flat().map(({ row, column }) => `${row}.${column}`)).toEqual(CELLS.flatMap((_, r) => [`${r}.0`, `${r}.1`, `${r}.2`]));
  });

  it('have their first column on the left in a text that runs that way', () => {
    const { cells } = readingOrder(table(100), { direction: 'ltr' });
    expect(cells.get(0).map(({ column }) => column).sort()).toEqual([0, 1, 2]);
    const first = cells.get(0).find(({ column }) => column === 0);
    expect(first.from).toBeLessThan(cells.get(0).find(({ column }) => column === 2).from);
  });
});
