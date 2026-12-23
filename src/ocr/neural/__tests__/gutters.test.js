import { describe, expect, it } from 'vitest';
import { cutAtGutters, tallGutters } from '../gutters';
import { layOut } from '../level';
import { readingOrder } from '../order';

const HEIGHT = 20;

/** One box round some words, given as [left, right], with a little room at its ends. */
function row(words, cy, { height = HEIGHT, rules = [], borders = [] } = {}) {
  const room = 0.3 * height;
  const x0 = Math.min(...words.map((w) => w[0])) - room;
  const x1 = Math.max(...words.map((w) => w[1])) + room;
  const ink = [...words.map((w) => [...w, false]), ...rules.map((w) => [...w, true])]
    .map(([from, to, rule]) => ({ from: from - x0, to: to - x0, rule })).sort((a, b) => a.from - b.from);
  return { cx: (x0 + x1) / 2, cy, width: x1 - x0, height, angle: 0, ink, borders };
}

/** The same numbers every time, 0 to 1. */
function numbers(seed) {
  let state = seed;
  return () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
}

/** The words of a line set to the full width, from x0 to x1: the spaces between them are a third to a half as wide as the line is high. */
function words(x0, x1, random) {
  const space = 6 + 5 * random();
  const lengths = [];
  while (lengths.reduce((sum, v) => sum + v + space, 0) < x1 - x0) lengths.push(25 + Math.floor(random() * 60));
  lengths.pop();
  const more = (x1 - x0 + space - lengths.reduce((sum, v) => sum + v + space, 0)) / lengths.length;
  let at = x0;
  return lengths.map((length) => { const word = [at, at + length + more]; at += length + more + space; return word; });
}

/** Where each box begins and ends, without the room round the words. */
const ends = (boxes) => boxes.map(({ cx, width, ink }) => [ink[0].from, ink[ink.length - 1].to].map((at) => Math.round(cx - width / 2 + at)));
const text = (boxes, options) => readingOrder(boxes, options).rows.map((r) => r.items.map((i) => boxes[i].name).join('+'));
const named = (boxes) => boxes.map((box, i) => ({ ...box, name: `${i}` }));

/** Two columns so near each other that every row was taken for one line: the gutter is 7 pixels wide. */
function twoColumns(rows, seed = 5) {
  const random = numbers(seed);
  return Array.from({ length: rows }, (_, i) => row([...words(0, 300, random), ...words(307, 607, random)], 40 + 30 * i));
}

describe('cutAtGutters', () => {
  it('cuts lines that run over two columns, where white goes through many rows', () => {
    const boxes = cutAtGutters(twoColumns(14));
    expect(boxes).toHaveLength(28);
    expect(ends(boxes)).toEqual(Array.from({ length: 14 }, () => [[0, 300], [307, 607]]).flat());
    expect(text(named(boxes))).toEqual([...Array.from({ length: 14 }, (_, i) => `${2 * i + 1}`), ...Array.from({ length: 14 }, (_, i) => `${2 * i}`)]);
  });

  it('does so on a page that is turned, and where the columns lean', () => {
    const turned = twoColumns(14).map((box) => {
      const [x, y] = [box.cx + 0.03 * box.cy, box.cy];
      return { ...box, cx: x * Math.cos(0.04) - y * Math.sin(0.04), cy: x * Math.sin(0.04) + y * Math.cos(0.04), angle: 0.04 };
    });
    expect(cutAtGutters(turned)).toHaveLength(28);
  });

  it('needs fewer rows where the gutter is wide', () => {
    const wide = (rows) => {
      const random = numbers(7);
      return Array.from({ length: rows }, (_, i) => row([...words(0, 300, random), ...words(312, 612, random)], 40 + 30 * i));
    };
    expect(cutAtGutters(wide(6))).toHaveLength(12);
    expect(cutAtGutters(wide(4))).toHaveLength(4);
  });

  it('is not led astray by wide spaces that stand above each other in a column', () => {
    // In the left column seven rows have the same white, so what is beside the gutter looks short there.
    const random = numbers(3);
    const page = Array.from({ length: 14 }, (_, i) => row(
      [...(i < 7 ? [...words(0, 218, random), ...words(232, 300, random)] : words(0, 300, random)), ...words(307, 607, random)], 40 + 30 * i,
    ));
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(28);
    expect(ends(boxes).filter(([from]) => from === 307)).toHaveLength(14);
  });

  it('leaves lines alone where the same white runs through a few rows only', () => {
    const few = twoColumns(6);
    expect(cutAtGutters(few)).toEqual(few);
  });

  it('leaves a page in one column alone, whatever spaces stand above each other', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const random = numbers(seed);
      const page = Array.from({ length: 40 }, (_, i) => row(words(0, 600, random), 40 + 30 * i));
      expect(cutAtGutters(page)).toHaveLength(40);
    }
  });

  it('leaves a headline whole when a space between its words stands over the gutter', () => {
    const page = twoColumns(26);
    page[13] = row([[180, 299], [308, 420]], page[13].cy, { height: 30 });
    page.forEach((box, i) => { box.cy += i < 13 ? 0 : i === 13 ? 12 : 24; });
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(51);
    expect(ends(boxes)[26]).toEqual([180, 420]);
  });

  it('leaves it whole, too, where it only stands in the middle, with no more white round it than any line', () => {
    const page = twoColumns(26);
    page[13] = row([[180, 299], [308, 420]], page[13].cy);
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(51);
    expect(ends(boxes)[26]).toEqual([180, 420]);
    // Lines that begin at the edge of the column are two, even short ones.
    page[13] = row([[180, 300], [307, 607]], page[13].cy);
    expect(cutAtGutters(page)).toHaveLength(52);
  });

  it('leaves the headline at the top of a page whole, too', () => {
    const page = [row([[180, 299], [308, 420]], 0, { height: 30 }), ...twoColumns(14)];
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(29);
    expect(ends(boxes)[0]).toEqual([180, 420]);
  });

  it('leaves it whole where a stain is beside it', () => {
    const stain = (x, cy, height) => row([[x, x + height]], cy, { height });
    const page = [stain(424, -9, 6), row([[180, 299], [308, 420]], 0, { height: 30 }), stain(436, 9, 14), ...twoColumns(14)];
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(31);
    expect(ends(boxes)[1]).toEqual([180, 420]);
  });

  it('goes on below a stain, where only a few rows are left', () => {
    const page = twoColumns(17);
    // One row without white where the gutter is.
    page[12] = row([[0, 607]], page[12].cy);
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(33);
    expect(ends(boxes).slice(-2)).toEqual([[0, 300], [307, 607]]);
  });

  it('is not hindered by a line printed in the gutter, and does not keep it', () => {
    // Where it begins and ends it looks like ink; further down the white seems to go through it.
    const random = numbers(3);
    const page = Array.from({ length: 14 }, (_, i) => row(
      [...words(0, 300, random), ...words(315, 615, random)], 40 + 30 * i, { rules: i === 0 || i === 13 ? [[307, 308]] : [] },
    ));
    const boxes = cutAtGutters(page);
    expect(ends(boxes)).toEqual(Array.from({ length: 14 }, () => [[0, 300], [315, 615]]).flat());
    expect(boxes.flatMap((box) => box.ink).some((piece) => piece.rule)).toBe(false);
  });
});

describe('tall gutters', () => {
  /** A table: cells of one to three words, each beginning at the right edge of its column. */
  const table = (rows, columns, random) => Array.from({ length: rows }, (_, i) => columns.map((right) => row(
    [[right - 50 - Math.floor(random() * 120), right]], 40 + 30 * i,
  )));

  it('are told from the white between the columns of a table', () => {
    const cells = table(12, [170, 360, 550, 740], numbers(8));
    const gutters = tallGutters(layOut(cells.flat()).ink);
    expect(gutters.length).toBeGreaterThan(2);
    expect(gutters.every((gutter) => !gutter.isText)).toBe(true);
    // Row by row, from the right.
    expect(text(named(cells.flat()))).toEqual(cells.map((_, i) => [3, 2, 1, 0].map((c) => 4 * i + c).join('+')));
  });

  it('are those of a table, even between two columns of long cells, where the others are', () => {
    const random = numbers(4);
    const cells = Array.from({ length: 12 }, (_, i) => [[0, 150], [175, 325], [350 + Math.floor(random() * 90), 460], [485 + Math.floor(random() * 60), 560], [585 + Math.floor(random() * 90), 700]]
      .map((word) => row([word], 40 + 30 * i)));
    expect(text(named(cells.flat()))).toEqual(cells.map((_, i) => [4, 3, 2, 1, 0].map((c) => 5 * i + c).join('+')));
  });

  it('are those of a table where the cells have a printed border, however long the text in them', () => {
    const cells = (borders) => {
      const random = numbers(6);
      return Array.from({ length: 12 }, (_, i) => [[320, 600], [0, 280]].map(([x0, x1]) => row([[x1 - 170 - Math.floor(random() * (x1 - x0 - 170)), x1]], 40 + 30 * i, { borders })));
    };
    expect(text(named(cells([-15, 15]).flat()))).toEqual(cells([-15, 15]).map((_, i) => `${2 * i}+${2 * i + 1}`));
    // The same without: two columns, each line a paragraph of its own.
    expect(text(named(cells([]).flat()))).toEqual([0, 1].flatMap((c) => cells([]).map((_, i) => `${2 * i + c}`)));
  });

  it('are told from the white behind the numbers of a list, which stands in columns, too', () => {
    // Two columns of short paragraphs, numbered; every row was taken for one line.
    const random = numbers(9);
    const page = Array.from({ length: 12 }, (_, i) => row([
      ...[560, 260].flatMap((right) => [[right - 130 - Math.floor(random() * 90), right], [right + 10, right + 26]]),
    ].sort((a, b) => a[0] - b[0]), 40 + 30 * i));
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(24);
    expect(boxes.every((box) => box.ink.length === 2)).toBe(true);
    expect(text(named(boxes))).toEqual([1, 0].flatMap((c) => page.map((_, i) => `${2 * i + c}`)));
  });

  it('do so, too, where only a part of the column is a list', () => {
    // In the left column the numbers of the upper lines stand by themselves. Below them is plain text, every other line of it short.
    const random = numbers(12);
    const page = Array.from({ length: 22 }, (_, i) => [
      row([[320 + Math.floor(random() * 60), 620]], 40 + 30 * i),
      ...(i < 10 ? [row([[Math.floor(random() * 60), 254]], 40 + 30 * i), row([[262, 278]], 40 + 30 * i)] : [row([[i % 2 ? 210 : Math.floor(random() * 60), 278]], 40 + 30 * i)]),
    ]);
    const boxes = page.flat().map((box) => ({ ...box, name: `${Math.round(box.cx + box.width / 2)}` }));
    // The right column first; then the left one, the numbers before their lines.
    expect(text(boxes)).toEqual([...Array(22).fill('626'), ...Array(10).fill('284+260'), ...Array(12).fill('284')]);
  });

  it('may stand between verses, which are short, but all about equally long', () => {
    const verses = (lengths) => lengths.flatMap((pair, i) => pair.map((length, c) => ({ ...row([[300 - 200 * c - length, 300 - 200 * c]], 40 + 30 * i), name: `${'rl'[c]}${i + 1}` })));
    const even = [[84, 80], [78, 88], [90, 82], [80, 76], [86, 92], [82, 84], [76, 80], [88, 78], [84, 86], [80, 90]];
    expect(text(verses(even))).toEqual([...'rl'].flatMap((c) => even.map((_, i) => `${c}${i + 1}`)));
    // The words of a list with their meanings are not.
    const uneven = [[40, 120], [95, 70], [60, 135], [120, 45], [30, 90], [85, 125], [55, 60], [110, 100], [45, 130], [90, 40]];
    expect(text(verses(uneven))).toEqual(uneven.map((_, i) => `r${i + 1}+l${i + 1}`));
  });

  it('are one, though a few lines are longer than the others, with a space beside it', () => {
    // White at 290 to 300 and at 318 to 330 all the way down, but only the last six rows have a word in between.
    const random = numbers(14);
    const page = Array.from({ length: 30 }, (_, i) => row([...words(0, 290, random), ...(i < 24 ? [] : [[300, 318]]), ...words(330, 630, random)], 40 + 30 * i));
    expect(tallGutters(layOut(page).ink).filter((gutter) => gutter.isText)).toHaveLength(1);
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(60);
    expect(ends(boxes).filter(([from]) => from === 0).slice(-7).map(([, to]) => to)).toEqual([290, 318, 318, 318, 318, 318, 318]);
  });

  it('show that the last line of a short column is no headline, though nothing stands beside it', () => {
    // Below the middle column the white is as wide as it is; its last line stands between two rows of the others.
    const random = numbers(16);
    const lines = (name, x0, count, last = 0) => Array.from({ length: count }, (_, i) => ({ ...row(words(x0, x0 + 300, random), 40 + 30 * i + (i === count - 1 ? last : 0)), name: `${name}${i + 1}` }));
    const page = [...lines('a', 660, 16), ...lines('b', 330, 11, 15), ...lines('c', 0, 16)];
    expect(text(page)).toEqual(page.map(({ name }) => name));
  });

  it('hold where the finder found every word by itself', () => {
    const random = numbers(11);
    const lines = Array.from({ length: 12 }, (_, i) => [0, 330, 660].map((x) => words(x, x + 300, random).map((word) => row([word], 40 + 30 * i))));
    const boxes = named(lines.flat(2));
    const order = readingOrder(boxes);
    expect(order.columns).toBe(3);
    expect(order.rows).toHaveLength(36);
    // The third column of every line first, each row from its right end.
    const inColumn = (c) => lines.map((line) => line[c].map((box) => boxes.findIndex((b) => b.cx === box.cx && b.cy === box.cy)).reverse());
    expect(order.rows.map((r) => r.items)).toEqual([...inColumn(2), ...inColumn(1), ...inColumn(0)]);
  });
});

describe('a newspaper with narrow columns', () => {
  /**
   * Lines set to the full width, 30 from one to the next. A line is whole (0), not there (null),
   * or torn by a wide space ([from, to]): the finder takes its halves for two lines, the left one a pixel lower.
   */
  const column = (name, x0, x1, lines, top = 40) => lines.flatMap((space, i) => {
    if (space === null) return [];
    const [from, to, height] = space || [x0, x0];
    return [[to, x1, height], [x0, from]].filter(([left, right]) => right > left)
      .map(([left, right, low], k) => ({ ...row([[left, right]], top + 30 * i + k, low && { height: low }), name: `${name}${i + 1}` }));
  });
  /** Column by column and line by line, the right half first. */
  const inOrder = (page) => page.filter(({ name }, i) => page[i - 1]?.name !== name)
    .map(({ name }) => page.filter((half) => half.name === name).map(() => name).join('+'));

  it('has no gutter where the wide spaces of a few lines stand above each other', () => {
    for (const spaces of [
      [[76, 106], [85, 118], [117, 145], [117, 140], [81, 110], [104, 126]],
      [[76, 106], [85, 118], [117, 145], null, [81, 110], null, [53, 83], [91, 114]],
    ]) {
      const page = [...column('a', 234, 454, [0, 0, 0, 0, 0, 0]), ...column('b', 0, 220, spaces)];
      expect(text(page)).toEqual(inOrder(page));
    }
  });

  it('... even if one of the lines is lower than the others, and its space seems wider', () => {
    const page = [...column('a', 230, 450, [0, 0, 0, [390, 420], 0, 0]), ...column('b', 0, 220, [0, 0, 0, [150, 180], null, [110, 150, 11], [120, 150, 15]])];
    expect(text(page)).toEqual(inOrder(page));
  });

  it('... and what stands beyond the next column does not count as beside it', () => {
    const page = [
      ...column('a', 468, 688, [0, 0, 0, 0, 0, 0]),
      ...column('b', 234, 454, [0, null, null, 0, [340, 371], [321, 346, 14], 0]),
      ...column('c', 0, 220, [0, [70, 95, 11], [114, 144], 0, 0, 0]),
    ];
    expect(text(page)).toEqual(inOrder(page));
  });

  it('is cut above and below what crosses a gutter, not in its row', () => {
    const page = [
      ...column('a', 468, 688, [0, [613, 639], null, [537, 566], null, null, [522, 550], [629, 658], [505, 534]]),
      ...column('b', 234, 454, [[306, 328], 0, 0, 0, [290, 320], [234, 305]]),
      ...column('c', 0, 220, [null, null, null, [145, 173], null, [150, 175], 0, 0, 0]),
    ];
    expect(text(page)).toEqual(inOrder(page));
  });

  it('has no headline where one column ends and the others go on beside it', () => {
    const page = [...column('a', 470, 690, [0, 0, [520, 550]], 190), ...column('b', 230, 450, [0], 205), ...column('c', 0, 220, [0, 0], 220)];
    expect(text(page)).toEqual(inOrder(page));
  });
});

describe('a table with text below it', () => {
  // A timetable without borders: five columns, and under it a heading and two notes.
  // In both notes a space stands just under the white between the second column and the third.
  const cells = [[860, 920], [660, 725], [420, 480], [265, 327], [126, 140]];
  const table = Array.from({ length: 7 }, (_, i) => cells.map((cell) => row([cell], 270 + 50 * i, { height: 24 }))).flat();
  const heading = row([[840, 935], [740, 832]], 636, { height: 26 });
  const notes = [
    row([[915, 935], [800, 907], [690, 792], [600, 682], [518, 592], [420, 508], [300, 412], [182, 292]], 683, { height: 24 }),
    row([[915, 935], [830, 907], [700, 822], [610, 692], [520, 602], [450, 510], [382, 442]], 731, { height: 24 }),
  ];

  it('is not taken for two columns of text', () => {
    const boxes = [...table, heading, ...notes];
    expect(cutAtGutters(boxes)).toHaveLength(boxes.length);
    const { columns, rows } = readingOrder(boxes);
    expect(columns).toBe(1);
    expect(rows.map(({ items }) => items.length)).toEqual([5, 5, 5, 5, 5, 5, 5, 1, 1, 1]);
  });
});

describe('a list beside a column of text', () => {
  it('stays a column of its own where the gutter is no wider than the white behind the numbers', () => {
    // Every second line goes on from an item, the first one from the page before. It begins below the text of the item.
    const random = numbers(11);
    const item = (x0, x1, i, cy) => row(i % 2 ? [...words(x0, x1 - 43, random), [x1 - 32, x1]] : words(x0, x1 - 43, random), cy);
    const page = Array.from({ length: 21 }, (_, i) => [row(words(0, 300, random), 40 + 30 * i), item(311, 611, i, 40 + 30 * i)]).flat();
    expect(readingOrder(page).columns).toBe(2);
  });
});
