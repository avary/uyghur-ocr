import { describe, expect, it } from 'vitest';
import { cutAtGutters, tallGutters } from '../gutters';
import { layOut } from '../level';
import { readingOrder } from '../order';

const HEIGHT = 20;

/** One box round some words, given as [left, right], with a little room at its ends. */
function row(words, cy, { height = HEIGHT, rules = [], inCell = false } = {}) {
  const room = 0.3 * height;
  const x0 = Math.min(...words.map((w) => w[0])) - room;
  const x1 = Math.max(...words.map((w) => w[1])) + room;
  const ink = [...words.map((w) => [...w, false]), ...rules.map((w) => [...w, true])]
    .map(([from, to, rule]) => ({ from: from - x0, to: to - x0, rule })).sort((a, b) => a.from - b.from);
  return { cx: (x0 + x1) / 2, cy, width: x1 - x0, height, angle: 0, ink, inCell };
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

  it('leaves the headline at the top of a page whole, too', () => {
    const page = [row([[180, 299], [308, 420]], 0, { height: 30 }), ...twoColumns(14)];
    const boxes = cutAtGutters(page);
    expect(boxes).toHaveLength(29);
    expect(ends(boxes)[0]).toEqual([180, 420]);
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
    const cells = (inCell) => {
      const random = numbers(6);
      return Array.from({ length: 12 }, (_, i) => [[320, 600], [0, 280]].map(([x0, x1]) => row([[x1 - 170 - Math.floor(random() * (x1 - x0 - 170)), x1]], 40 + 30 * i, { inCell })));
    };
    const inOrder = (named_) => text(named_);
    expect(inOrder(named(cells(true).flat()))).toEqual(cells(true).map((_, i) => `${2 * i}+${2 * i + 1}`));
    // The same without: two columns, each line a paragraph of its own.
    expect(inOrder(named(cells(false).flat()))).toEqual([0, 1].flatMap((c) => cells(false).map((_, i) => `${2 * i + c}`)));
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
