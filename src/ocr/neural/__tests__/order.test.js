import { describe, expect, it } from 'vitest';
import { pageTilt } from '../level';
import { readingOrder } from '../order';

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
  return readingOrder(boxes, options).rows.map((row) => row.items.map((i) => names[order[i]]).join('+'));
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

  it('finds the gutter where boxes reach into it or over it', () => {
    // A newspaper: five narrow columns, one line height apart, boxes drawn a
    // little too wide, and now and then one that reaches its neighbour.
    const page = [0, 1, 2, 3, 4].flatMap((c) => column('abcde'[c], 1480 - 370 * c - 356, 1480 - 370 * c + 6, 60, 9)
      .map(([name, b], i) => [name, i === 2 + c && c < 4 ? line(b.cx - b.width / 2 - 22, b.cx + b.width / 2, b.cy) : b]));
    const names = [...'abcde'].flatMap((c) => Array.from({ length: 9 }, (_, i) => `${c}${i + 1}`));
    expect(read(page)).toEqual(names);
    expect(read([['title', line(300, 1100, 20, 40)], ...page], {}, 0.02)).toEqual(['title', ...names]);
  });

  it('starts every column anew under a headline that covers only some of them', () => {
    const article = (n, top) => [0, 1, 2].flatMap((c) => column(`${n}${'abc'[c]}`, 1100 - 370 * c - 350, 1100 - 370 * c, top, 4));
    // Over the middle column and a little of the others; the second one over two columns.
    const page = [['A', line(320, 800, 20, 40)], ...article(1, 70), ['B', line(500, 1000, 220, 40)], ...article(2, 270)];
    const names = (n) => [...'abc'].flatMap((c) => [1, 2, 3, 4].map((i) => `${n}${c}${i}`));
    expect(read(page)).toEqual(['A', ...names(1), 'B', ...names(2)]);
  });

  it('starts every column anew under a headline no wider than the middle one, if it stands alone', () => {
    const article = (n, top) => [0, 1, 2].flatMap((c) => column(`${n}${'abc'[c]}`, 1100 - 370 * c - 350, 1100 - 370 * c, top, 6));
    const names = (n) => [...'abc'].flatMap((c) => [1, 2, 3, 4, 5, 6].map((i) => `${n}${c}${i}`));
    const page = (between) => [...article(1, 50), ['B', line(420, 690, 200 + between)], ...article(2, 200 + 2 * between)];
    expect(read(page(50))).toEqual([...names(1), 'B', ...names(2)]);
    // At the usual distance it is a line of the middle column.
    expect(read(page(30))).toEqual([...'abc'].flatMap((c) => [
      ...[1, 2, 3, 4, 5, 6].map((i) => `1${c}${i}`), ...(c === 'b' ? ['B'] : []), ...[1, 2, 3, 4, 5, 6].map((i) => `2${c}${i}`),
    ]));
  });

  it('knows such a headline where it was found word by word', () => {
    const article = (n, top) => [0, 1, 2].flatMap((c) => column(`${n}${'abc'[c]}`, 1100 - 370 * c - 350, 1100 - 370 * c, top, 6));
    const names = (n) => [...'abc'].flatMap((c) => [1, 2, 3, 4, 5, 6].map((i) => `${n}${c}${i}`));
    const words = [['B1', line(620, 700, 250)], ['B2', line(500, 618, 252)], ['B3', line(410, 498, 249)]];
    expect(read([...article(1, 50), ...words, ...article(2, 300)])).toEqual([...names(1), 'B1+B2+B3', ...names(2)]);
  });

  it('begins with the first line of each column, though one of them begins a little higher', () => {
    const page = (higher) => [...column('a', 420, 800, 60, 8), ...column('b', 0, 380, 60 - higher, 8)];
    const names = (n) => Array.from({ length: 8 }, (_, i) => `${n}${i + 1}`);
    for (const higher of [-16, 0, 16]) expect(read(page(higher))).toEqual([...names('a'), ...names('b')]);
  });

  it('reads a table row by row, also where the cells are as long as lines, if they have a printed border', () => {
    const lengths = [[210, 150, 120], [130, 215, 180], [190, 125, 215], [120, 180, 150], [215, 140, 200], [160, 200, 130]];
    const cells = (borders) => lengths.flatMap((row, n) => row.map((length, k) => [
      `${'abc'[k]}${n + 1}`, { ...line(800 - 260 * k - length, 800 - 260 * k, 40 * n + 40), borders },
    ]));
    expect(read(cells([-20, 20]))).toEqual(lengths.map((_, n) => `a${n + 1}+b${n + 1}+c${n + 1}`));
    // Without, nothing tells them from three columns of short paragraphs.
    expect(read(cells([]))).toEqual([...'abc'].flatMap((c) => lengths.map((_, n) => `${c}${n + 1}`)));
  });

  it('lets a column run on beside a headline of its neighbours', () => {
    // The right column is an article of its own; the two others have a second headline.
    const page = [
      ...column('r', 760, 1100, 50, 12),
      ...column('a', 380, 730, 50, 4), ...column('b', 0, 350, 50, 4), ['B', line(150, 600, 200, 40)], ...column('c', 380, 730, 250, 5), ...column('d', 0, 350, 250, 5),
    ];
    const names = (n, count) => Array.from({ length: count }, (_, i) => `${n}${i + 1}`);
    expect(read(page)).toEqual([...names('r', 12), ...names('a', 4), ...names('b', 4), 'B', ...names('c', 5), ...names('d', 5)]);
  });

  it('keeps a text in one column together above two columns', () => {
    const boxes = [...column('t', 10, 800, 30, 4), ...column('r', 420, 800, 170, 4), ...column('l', 10, 390, 170, 4)].map(([, b]) => b);
    expect(readingOrder(boxes).rows.map((r) => r.paragraph)).toEqual([true, false, false, false, true, false, false, false, true, false, false, false]);
  });

  it('reads the left column first in a left-to-right text', () => {
    const page = [...column('r', 420, 800, 90, 4), ...column('l', 10, 390, 90, 4)];
    expect(read(page, { direction: 'ltr' }).slice(0, 4)).toEqual(['l1', 'l2', 'l3', 'l4']);
  });

  it('does the same on a tilted page', () => {
    const page = [['title', line(260, 560, 30, 34)], ...column('r', 420, 800, 90, 5), ...column('l', 10, 390, 90, 5)];
    expect(read(page, {}, 0.12)).toEqual(['title', 'r1', 'r2', 'r3', 'r4', 'r5', 'l1', 'l2', 'l3', 'l4', 'l5']);
  });

  it('finds narrow gutters on a photo taken from the side', () => {
    // Three narrow columns that run towards each other further down.
    const page = [...column('c', 660, 940, 60, 30), ...column('b', 360, 640, 60, 30), ...column('a', 60, 340, 60, 30)];
    const photo = page.map(([name, box]) => {
      const x = (v) => v + (500 - v) * 0.00012 * box.cy + 0.02 * box.cy;
      return [name, line(x(box.cx - box.width / 2), x(box.cx + box.width / 2), box.cy)];
    });
    const names = ['c', 'b', 'a'].flatMap((c) => Array.from({ length: 30 }, (_, i) => `${c}${i + 1}`));
    expect(read(page)).toEqual(names);
    expect(read(photo)).toEqual(names);
  });

  it('knows a column where many lines were found word by word', () => {
    const words = (i) => [0, 1, 2, 3].map((w) => [`w${i}${w}`, line(730 - w * 95, 800 - w * 95, 60 + i * 30)]);
    const whole = (i) => [[`r${i}`, line(420, 800, 60 + i * 30)]];
    const page = [...Array.from({ length: 10 }, (_, i) => (i % 2 ? words(i) : whole(i))).flat(), ...column('l', 20, 400, 60, 10)];
    const rows = read(page);
    expect(rows.slice(0, 3)).toEqual(['r0', 'w10+w11+w12+w13', 'r2']);
    expect(rows.slice(10)).toEqual(Array.from({ length: 10 }, (_, i) => `l${i + 1}`));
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

  it('reads couplets across the gutter where that is asked for', () => {
    const couplets = Array.from({ length: 5 }, (_, i) => [[`r${i + 1}`, line(420, 800, 50 + i * 30)], [`l${i + 1}`, line(10, 390, 50 + i * 30)]]).flat();
    expect(read(couplets)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'l1', 'l2', 'l3', 'l4', 'l5']);
    expect(read(couplets, { across: true })).toEqual(['r1+l1', 'r2+l2', 'r3+l3', 'r4+l4', 'r5+l5']);
  });

  it('takes wide spaces above each other for spaces, not for a gutter', () => {
    // Lines set to the full width: here three of them have a wide space at the same place.
    const page = column('a', 100, 700, 50, 9).flatMap(([name, b], i) => (i < 3 || i > 5 ? [[name, b]] : [
      [`${name}r`, line(414 + i, 700, b.cy)],
      [`${name}l`, line(100, 392 + i, b.cy)],
    ]));
    expect(read(page)).toEqual(['a1', 'a2', 'a3', 'a4r+a4l', 'a5r+a5l', 'a6r+a6l', 'a7', 'a8', 'a9']);
    expect(readingOrder(page.map((n) => n[1])).columns).toBe(1);
  });

  it('knows short headlines side by side by the gutter below them', () => {
    const page = [
      ['date', line(200, 600, 20)],
      ...column('R', 440, 780, 60, 2, 40), ...column('L', 30, 370, 60, 2, 40),
      ['photo', line(150, 650, 150)],
      ...column('r', 415, 800, 190, 8), ...column('l', 10, 392, 190, 8),
    ];
    const names = (c, n) => Array.from({ length: n }, (_, i) => `${c}${i + 1}`);
    expect(read(page)).toEqual(['date', ...names('R', 2), ...names('L', 2), 'photo', ...names('r', 8), ...names('l', 8)]);
  });

  it('puts a line the finder cut in two back together', () => {
    const page = [...column('a', 100, 700, 50, 3), ['right', line(400, 700, 200)], ['left', line(100, 392, 201)]];
    expect(read(page)).toEqual(['a1', 'a2', 'a3', 'right+left']);
  });

  it('marks new paragraphs by a wider gap or another letter size', () => {
    const boxes = [line(100, 700, 20, 40), line(100, 700, 70), line(100, 700, 100), line(100, 700, 130), line(100, 700, 185), line(100, 700, 215)];
    expect(readingOrder(boxes).rows.map((r) => r.paragraph)).toEqual([true, true, false, false, true, false]);
  });

  it('copes with nothing and with one box', () => {
    expect(readingOrder([])).toEqual({ rows: [], columns: 0, cells: new Map() });
    expect(readingOrder([line(0, 10, 10)])).toEqual({ rows: [{ items: [0], paragraph: true }], columns: 1, cells: new Map() });
  });

  it('counts the columns that stand side by side', () => {
    const boxes = (named) => named.map(([, box]) => box);
    const two = [...column('a', 420, 800, 60, 3), ...column('b', 10, 390, 60, 3)];
    const three = [...column('c', 540, 800, 260, 4), ...column('d', 270, 510, 260, 4), ...column('e', 0, 240, 260, 4)];
    expect(readingOrder(boxes(column('a', 100, 700, 50, 5))).columns).toBe(1);
    expect(readingOrder(boxes(two)).columns).toBe(2);
    expect(readingOrder(boxes([...two, ['title', line(200, 600, 200, 34)], ...three])).columns).toBe(3);
  });
});

describe('pageTilt', () => {
  it('follows the long lines, not a stray short one', () => {
    expect(pageTilt([{ width: 500, height: 20, angle: 0.05 }, { width: 480, height: 20, angle: 0.06 }, { width: 50, height: 20, angle: -0.4 }])).toBeCloseTo(0.05);
    expect(pageTilt([])).toBe(0);
  });

  it('follows the rows where there are only short pieces, drawn at any angle', () => {
    // A table on a photo, six cells a row, 1.5 degrees off level. Cells stand a little higher or lower.
    let state = 5;
    const random = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648 - 0.5; };
    const cells = tilted(Array.from({ length: 60 }, (_, i) => {
      const right = 150 * (i % 6) + 120;
      return line(right - 75 + 50 * random(), right, 30 * Math.floor(i / 6) + 5 * random());
    }), 0.026).map((box) => ({ ...box, angle: 0.2 * random() }));
    expect(Math.abs(pageTilt(cells) - 0.026)).toBeLessThan(0.004);
  });
});
