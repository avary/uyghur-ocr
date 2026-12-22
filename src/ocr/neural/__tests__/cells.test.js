import { describe, expect, it } from 'vitest';
import { cellsOf } from '../cells';
import { layOut } from '../level';
import { readingOrder } from '../order';

const HEIGHT = 20;
const STEP = 26;

/**
 * A table: rows of cells, each cell a list of lines (how long they are). The
 * cells stand from right to left, 300 pixels each, their lines in the middle of
 * the height. Every line within reach of a border knows how far it is.
 */
function table(rows, { top = 100, borders = true } = {}) {
  const boxes = [];
  let y = top;
  rows.forEach((cells, r) => {
    const high = Math.max(...cells.map((cell) => cell.length)) * STEP + 8;
    cells.forEach((cell, c) => cell.forEach((length, i) => {
      const cy = y + high / 2 + (i - (cell.length - 1) / 2) * STEP;
      const right = 900 - 300 * c - 12;
      boxes.push({
        name: `${'abc'[c]}${r + 1}${cell.length > 1 ? `.${i + 1}` : ''}`,
        cx: right - length / 2,
        cy,
        width: length,
        height: HEIGHT,
        angle: 0,
        borders: borders ? [y - cy, y + high - cy].filter((far) => Math.abs(far) < 1.4 * HEIGHT) : [],
      });
    }));
    y += high;
  });
  return boxes;
}
const text = (boxes) => readingOrder(boxes).rows.map((row) => row.items.map((i) => boxes[i].name).join('+'));
const ROWS = [[[220], [250, 240], [90]], [[260, 180], [130], [240, 250, 60]], [[100], [80], [70]], [[250, 90], [240, 200], [130]]];

describe('cellsOf', () => {
  it('reads every cell to its end, also where the lines of two cells stand level', () => {
    expect(text(table(ROWS))).toEqual([
      'a1', 'b1.1', 'b1.2', 'c1', 'a2.1', 'a2.2', 'b2', 'c2.1', 'c2.2', 'c2.3',
      // Cells of one line stay together on theirs.
      'a3+b3+c3', 'a4.1', 'a4.2', 'b4.1', 'b4.2', 'c4',
    ]);
  });

  it('marks where a cell begins as a new paragraph', () => {
    const boxes = table(ROWS);
    const begins = readingOrder(boxes).rows.filter((row) => row.paragraph).map((row) => boxes[row.items[0]].name);
    expect(begins).toEqual(expect.arrayContaining(['a1', 'b1.1', 'c1', 'a2.1', 'b2', 'c2.1', 'a3', 'a4.1', 'b4.1', 'c4']));
    expect(begins).not.toContain('b1.2');
  });

  it('leaves what stands above and below the table where it is', () => {
    const line = (name, cy) => ({ name, cx: 450, cy, width: 860, height: HEIGHT, angle: 0, borders: [] });
    const page = [line('over', 40), ...table(ROWS.slice(0, 2)), line('under', 280), line('more', 306)];
    expect(text(page)).toEqual(['over', 'a1', 'b1.1', 'b1.2', 'c1', 'a2.1', 'a2.2', 'b2', 'c2.1', 'c2.2', 'c2.3', 'under', 'more']);
  });

  it('keeps the numbers of a list with their lines between a line under the heading and one over the notes', () => {
    const list = Array.from({ length: 6 }, (_, i) => [[880, 900, `${i + 1}.`], [300, 850, `text${i + 1}`]].map(([x0, x1, name]) => ({
      name, cx: (x0 + x1) / 2, cy: 100 + 30 * i, width: x1 - x0, height: HEIGHT, angle: 0, borders: i === 0 ? [-18] : i === 5 ? [18] : [],
    }))).flat();
    expect(text(list)).toEqual(Array.from({ length: 6 }, (_, i) => `${i + 1}.+text${i + 1}`));
  });

  it('reads a table with three lines, one of them under its heads, row by row', () => {
    const three = (cells) => cells.flatMap((row, r) => row.map((length, c) => length && {
      name: `${'abc'[c]}${r}`, cx: 888 - 300 * c - length / 2, cy: 100 + 30 * r + (r ? 8 : 0), width: length, height: HEIGHT, angle: 0,
      borders: [r === 0 && -19, r === 0 && 19, r === 1 && -19, r === cells.length - 1 && 19].filter(Boolean),
    })).filter(Boolean);
    const cells = [[90, 80, 70], [200, 60, 150], [120, 60, 230], [240, 60, 90], [180, 60, 200], [90, 60, 130], [210, 60, 170]];
    expect(text(three(cells))).toEqual(cells.map((_, r) => `a${r}+b${r}+c${r}`));
    // Here and there a cell may be empty, in the last row too.
    cells[3][1] = 0;
    cells[6][2] = 0;
    expect(text(three(cells))).toEqual(['a0+b0+c0', 'a1+b1+c1', 'a2+b2+c2', 'a3+c3', 'a4+b4+c4', 'a5+b5+c5', 'a6+b6']);
  });

  it('knows from the white between them that lines are the heads of several rows', () => {
    // Four rows between two lines: a name, and what there is to say about it on three lines.
    const say = (name, x1, cy, length, borders = []) => ({ name, cx: x1 - length / 2, cy, width: length, height: HEIGHT, angle: 0, borders });
    const boxes = [say('name', 888, 100, 90, [-19, 19]), say('say', 588, 100, 80, [-19, 19])];
    for (let r = 0; r < 4; r++) {
      boxes.push(say(`n${r + 1}`, 888, 138 + 90 * r, 120, r ? [] : [-19]));
      for (let i = 0; i < 3; i++) boxes.push(say(`s${r + 1}.${i + 1}`, 588, 138 + 90 * r + 26 * i, i < 2 ? 400 : 150, r === 3 && i === 2 ? [19] : r || i ? [] : [-19]));
    }
    expect(text(boxes)).toEqual(['name+say', ...[1, 2, 3, 4].flatMap((r) => [`n${r}`, `s${r}.1`, `s${r}.2`, `s${r}.3`])]);
  });

  /** Such a table where only the first and the last line and the heads have borders. */
  const fewBorders = (rows) => {
    const boxes = table(rows, { borders: false });
    const [first, last] = [boxes[0].cy, Math.max(...boxes.map((box) => box.cy))];
    return boxes.map((box) => ({ ...box, borders: [box.cy === first && -17, box.cy === first && 17, box.cy === last && 17].filter(Boolean) }));
  };
  const HEADS = [[80], [90], [70]];

  it('takes the cells of a table with three lines apart, where its rows stand apart', () => {
    const boxes = fewBorders([HEADS, ...ROWS]);
    expect(cellsOf(layOut(boxes).lines).map((part) => part.map(({ index }) => boxes[index].name).sort().join('+'))).toEqual([
      'a1+b1+c1', 'a2', 'b2.1+b2.2', 'c2', 'a3.1+a3.2', 'b3', 'c3.1+c3.2+c3.3', 'a4+b4+c4', 'a5.1+a5.2', 'b5.1+b5.2', 'c5',
    ]);
  });

  it('does not take groups of rows for rows', () => {
    // Every third row stands apart from the next, and no place is empty.
    const rows = Array.from({ length: 9 }, (_, r) => [90, 60 + 10 * r, 120]).flatMap((row, r) => row.map((length, c) => ({
      name: `${'abc'[c]}${r}`, cx: 888 - 300 * c - length / 2, cy: 100 + 26 * r + 12 * Math.floor(r / 3), width: length, height: HEIGHT, angle: 0, borders: r === 0 ? [-17, 17] : r === 8 ? [17] : [],
    })));
    expect(text(rows)).toEqual(Array.from({ length: 9 }, (_, r) => `a${r}+b${r}+c${r}`));
  });

  it('does not take a paragraph of a cell for a row', () => {
    // Between printed borders one cell holds two paragraphs, and the others a line each.
    const say = (name, x1, cy, length, borders = []) => ({ name, cx: x1 - length / 2, cy, width: length, height: HEIGHT, angle: 0, borders });
    const row = (r) => {
      const top = 100 + 160 * r;
      return [
        say(`a${r}`, 888, top + 20, 90, [-20]), say(`b${r}`, 288, top + 20, 100, [-20]),
        ...[20, 46, 82, 108].map((y, i) => say(`p${r}.${i + 1}`, 588, top + y, i % 2 ? 150 : 280, i === 0 ? [-20] : i === 3 ? [20] : [])),
      ];
    };
    expect(text([...row(0), ...row(1)])).toEqual([0, 1].flatMap((r) => [`a${r}`, `p${r}.1`, `p${r}.2`, `p${r}.3`, `p${r}.4`, `b${r}`]));
  });

  it('has nothing to take apart without borders', () => {
    const { lines } = layOut(table(ROWS, { borders: false }));
    expect(cellsOf(lines)).toEqual([lines]);
    expect(cellsOf([])).toEqual([]);
  });

  it('takes borders for one that are seen a little higher and lower', () => {
    const slanted = table(ROWS).map((box) => ({ ...box, borders: box.borders.map((far) => far + (box.cx - 450) / 150) }));
    expect(text(slanted)).toEqual(text(table(ROWS)));
  });
});
