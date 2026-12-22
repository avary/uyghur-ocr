import { describe, expect, it } from 'vitest';
import { pageTilt, readingOrder } from '../order';

/** A level box from its left and right ends and the middle of its height. */
const line = (x0, x1, cy, height = 20) => ({ cx: (x0 + x1) / 2, cy, width: x1 - x0, height, angle: 0 });

/** The page turned by an angle about its corner. */
const tilted = (boxes, angle) => boxes.map((b) => ({
  ...b,
  cx: b.cx * Math.cos(angle) - b.cy * Math.sin(angle),
  cy: b.cx * Math.sin(angle) + b.cy * Math.cos(angle),
  angle,
}));

/** Boxes with names → names in reading order, "+" between pieces of one row. */
function read(named, options, angle = 0) {
  const names = named.map((n) => n[0]);
  // Shuffled, so that nothing depends on the order they come in.
  const order = names.map((_, i) => i).sort((a, b) => ((a * 7) % 11) - ((b * 7) % 11));
  const boxes = tilted(order.map((i) => named[i][1]), angle);
  return readingOrder(boxes, options).map((row) => row.items.map((i) => names[order[i]]).join('+'));
}

/** Lines of a column: name1, name2 ... The last one ends early, as a paragraph does. */
const column = (name, x0, x1, top, count, step = 30) => Array.from({ length: count }, (_, i) => [
  `${name}${i + 1}`, line(i === count - 1 ? x1 - (x1 - x0) * 0.3 : x0, x1, top + i * step),
]);

describe('readingOrder', () => {
  it('reads one column from top to bottom', () => {
    expect(read(column('a', 100, 700, 50, 5))).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
  });

  it('reads the right column first, under a headline that crosses the gutter', () => {
    const page = [['title', line(260, 560, 30, 34)], ...column('r', 420, 800, 90, 5), ...column('l', 10, 390, 90, 6), ['12', line(395, 415, 300)]];
    expect(read(page)).toEqual(['title', 'r1', 'r2', 'r3', 'r4', 'r5', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6', '12']);
  });

  it('reads the left column first in a left-to-right text', () => {
    const page = [...column('r', 420, 800, 90, 4), ...column('l', 10, 390, 90, 4)];
    expect(read(page, { direction: 'ltr' }).slice(0, 4)).toEqual(['l1', 'l2', 'l3', 'l4']);
  });

  it('does the same on a tilted page', () => {
    const page = [['title', line(260, 560, 30, 34)], ...column('r', 420, 800, 90, 5), ...column('l', 10, 390, 90, 5)];
    expect(read(page, {}, 0.12)).toEqual(['title', 'r1', 'r2', 'r3', 'r4', 'r5', 'l1', 'l2', 'l3', 'l4', 'l5']);
  });

  it('reads columns whose rows do not stand level with each other', () => {
    const page = [...column('r', 420, 800, 90, 5), ...column('l', 10, 390, 103, 5)];
    expect(read(page)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'l1', 'l2', 'l3', 'l4', 'l5']);
  });

  it('reads two articles one after the other, each with its own columns', () => {
    const page = [
      ['A', line(200, 600, 20, 30)], ...column('a', 420, 800, 60, 3), ...column('b', 10, 390, 60, 3),
      ['B', line(200, 600, 180, 30)], ...column('c', 420, 800, 220, 3), ...column('d', 10, 390, 220, 3),
    ];
    expect(read(page)).toEqual(['A', 'a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'B', 'c1', 'c2', 'c3', 'd1', 'd2', 'd3']);
  });

  it('reads three columns from the right', () => {
    const page = [...column('a', 540, 800, 60, 4), ...column('b', 270, 510, 60, 4), ...column('c', 0, 240, 60, 4)];
    expect(read(page)).toEqual(['a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'b3', 'b4', 'c1', 'c2', 'c3', 'c4']);
  });

  it('keeps the numbers of a list with their lines', () => {
    const rows = [1, 2, 3, 4].flatMap((n) => [[`${n}.`, line(780, 800, 40 * n)], [`text${n}`, line(200, 740, 40 * n)]]);
    expect(read(rows)).toEqual(['1.+text1', '2.+text2', '3.+text3', '4.+text4']);
  });

  it('reads a table row by row', () => {
    const rows = [1, 2, 3, 4].flatMap((n) => ['a', 'b', 'c'].map((c, k) => [`${c}${n}`, line(600 - 200 * k, 680 - 200 * k, 40 * n)]));
    expect(read(rows)).toEqual(['a1+b1+c1', 'a2+b2+c2', 'a3+b3+c3', 'a4+b4+c4']);
  });

  it('puts a line the finder cut in two back together', () => {
    const page = [...column('a', 100, 700, 50, 3), ['right', line(400, 700, 200)], ['left', line(100, 392, 201)]];
    expect(read(page)).toEqual(['a1', 'a2', 'a3', 'right+left']);
  });

  it('marks new paragraphs by a wider gap or another letter size', () => {
    const boxes = [line(100, 700, 20, 40), line(100, 700, 70), line(100, 700, 100), line(100, 700, 130), line(100, 700, 185), line(100, 700, 215)];
    expect(readingOrder(boxes).map((r) => r.paragraph)).toEqual([true, true, false, false, true, false]);
  });

  it('copes with nothing and with one box', () => {
    expect(readingOrder([])).toEqual([]);
    expect(readingOrder([line(0, 10, 10)])).toEqual([{ items: [0], paragraph: true, column: 0 }]);
  });
});

describe('pageTilt', () => {
  it('follows the long lines, not a stray short one', () => {
    expect(pageTilt([{ width: 500, height: 20, angle: 0.05 }, { width: 480, height: 20, angle: 0.06 }, { width: 50, height: 20, angle: -0.4 }])).toBeCloseTo(0.05);
    expect(pageTilt([])).toBe(0);
  });
});
