import { describe, expect, it } from 'vitest';
import { closerLook, FINDER_SIZE, inkOf, LINE_HEIGHT, lineInput, pageInput, uprightLines } from '../crop';

function picture(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set([...paint(x, y), 255], (y * width + x) * 4);
  }
  return { data, width, height };
}

describe('pageInput', () => {
  it('shrinks to the finder size, in multiples of 32', () => {
    const input = pageInput(picture(400, 200, () => [255, 255, 255]), 128);
    expect([input.width, input.height]).toEqual([128, 64]);
    expect(input.data).toHaveLength(3 * 128 * 64);
    expect(input.scaleX).toBeCloseTo(3.125);
    expect(input.data[0]).toBeCloseTo((1 - 0.485) / 0.229, 4);
  });

  it('never enlarges, and never goes below one step', () => {
    const input = pageInput(picture(70, 10, () => [0, 0, 0]));
    expect([input.width, input.height]).toEqual([64, 32]);
  });

  it('puts blue first', () => {
    const input = pageInput(picture(32, 32, () => [255, 0, 0]));
    const size = 32 * 32;
    expect(input.data[0]).toBeLessThan(0);
    expect(input.data[2 * size]).toBeGreaterThan(0);
  });
});

describe('closerLook', () => {
  const sheet = { width: 3000, height: 5000 };
  const seen = (lineHeight, longest) => (lineHeight * longest) / 5000;

  it('is not needed where the lines are high enough', () => {
    expect(closerLook(sheet, 90)).toBe(null);
    expect(closerLook({ width: 900, height: 600 }, 12)).toBe(null);
  });

  it('brings small print to a good size', () => {
    const longest = closerLook(sheet, 52);
    expect(seen(52, FINDER_SIZE)).toBeLessThan(16);
    expect(seen(52, longest)).toBeCloseTo(20, 1);
  });

  it('keeps to the limit, and to the size of the picture', () => {
    const longest = closerLook(sheet, 20);
    expect((longest * longest * 3000) / 5000).toBeLessThan(2.62e6);
    expect(closerLook({ width: 1000, height: 1500 }, 12)).toBe(1500);
    // Nothing found at all: perhaps it is too small.
    expect(closerLook(sheet, 0)).toBe(longest);
  });
});

describe('lineInput', () => {
  it('brings a line to the reader height, draws it wider and pads a short one with grey', () => {
    const image = picture(200, 100, () => [0, 0, 0]);
    const line = lineInput(image, { cx: 100, cy: 50, width: 50, height: 40, angle: 0 });
    expect(line.height).toBe(LINE_HEIGHT);
    expect(line.width).toBe(128);
    // 50 x 40 is 60 x 48 at this height, and 84 wide after stretching.
    expect(line.data[0]).toBeCloseTo(-1);
    expect(line.data[83]).toBeCloseTo(-1);
    expect(line.data[84]).toBe(0);
    expect(line.scale).toBeCloseTo(50 / 84);
  });

  it('squeezes a line that is far too long', () => {
    const image = picture(3000, 20, () => [0, 0, 0]);
    const line = lineInput(image, { cx: 1500, cy: 10, width: 3000, height: 20, angle: 0 });
    expect(line.width).toBe(3200);
    expect(line.scale).toBeCloseTo(3000 / 3200);
  });

  it('averages when shrinking, so that thin strokes and dots are kept', () => {
    // Every fourth row is black: a quarter of the light goes everywhere.
    const image = picture(480, 192, (_x, y) => (y % 4 === 0 ? [0, 0, 0] : [255, 255, 255]));
    const line = lineInput(image, { cx: 240, cy: 96, width: 480, height: 192, angle: 0 });
    const values = [...line.data.slice(0, 100)];
    expect(Math.max(...values)).toBeLessThan(0.65);
    expect(Math.min(...values)).toBeGreaterThan(0.35);
  });

  it('cuts along the tilt', () => {
    const angle = 0.2;
    // A black band along the tilt, 20 pixels high, on white.
    const image = picture(300, 200, (x, y) => {
      const v = (y - 100) * Math.cos(angle) - (x - 150) * Math.sin(angle);
      return Math.abs(v) < 10 ? [0, 0, 0] : [255, 255, 255];
    });
    const line = lineInput(image, { cx: 150, cy: 100, width: 200, height: 40, angle });
    const row = (y) => [...line.data.slice(y * line.width, y * line.width + 200)];
    expect(Math.max(...row(24))).toBeLessThan(-0.9);
    expect(Math.min(...row(3))).toBeGreaterThan(0.9);
    expect(Math.min(...row(44))).toBeGreaterThan(0.9);
  });

  it('goes on with the edge pixel outside the picture', () => {
    const image = picture(50, 20, () => [200, 200, 200]);
    const line = lineInput(image, { cx: 25, cy: 10, width: 80, height: 30, angle: 0 });
    expect(line.data[0]).toBeCloseTo(200 / 127.5 - 1, 4);
  });
});

describe('inkOf', () => {
  const box = { cx: 200, cy: 40, width: 400, height: 40, angle: 0 };
  /** Upright strokes every six pixels between the given ends, 24 pixels high; `rules` are single strokes: [x, top, bottom]. */
  const page = (words, rules = []) => picture(400, 80, (x, y) => {
    const isInk = (y >= 28 && y < 52 && words.some(([from, to]) => x >= from && x < to && (x - from) % 6 < 3))
      || rules.some(([at, top, bottom = 80]) => x >= at && x < at + 2 && y >= top && y < bottom);
    return isInk ? [0, 0, 0] : [250, 250, 250];
  });

  it('are the words of a line, with the white between them left out', () => {
    const pieces = inkOf(page([[20, 120], [140, 250], [255, 380]]), box).ink;
    // The last two are nearer to each other than a fifth of the height of the line.
    expect(pieces).toHaveLength(2);
    expect(pieces.map(({ from, to }) => [Math.round(from / 10), Math.round(to / 10)])).toEqual([[2, 12], [14, 38]]);
    expect(pieces.some((piece) => piece.rule)).toBe(false);
  });

  it('know the beginning of a printed line, and take no notice of it further down', () => {
    const words = [[20, 180], [220, 380]];
    const begins = inkOf(page(words, [[199, 25]]), box).ink;
    expect(begins.map((piece) => piece.rule)).toEqual([false, true, false]);
    expect(inkOf(page(words, [[199, 0]]), box).ink).toHaveLength(2);
    // A full stop is as narrow, but not as high.
    expect(inkOf(page(words, [[199, 46, 52]]), box).ink.map((piece) => piece.rule)).toEqual([false, false, false]);
  });

  it('find nothing on white', () => {
    const { ink, borders } = inkOf(picture(400, 80, () => [250, 250, 250]), box);
    expect(ink.every((piece) => piece.to - piece.from > 0)).toBe(true);
    expect(borders).toEqual([]);
  });
});

describe('the border of a cell', () => {
  const box = { cx: 200, cy: 80, width: 200, height: 40, angle: 0 };
  /** Words like those above, from 105 to 295; `thin` are lines two pixels high: [from, to, y at the left edge of the picture, y at the right edge, grey]. */
  const page = (thin, more = []) => picture(400, 160, (x, y) => {
    const isInk = [[105, 180], [190, 295]].some(([from, to]) => x >= from && x < to && (x - from) % 6 < 3) && y >= 68 && y < 92;
    if (isInk || more.some((is) => is(x, y))) return [20, 20, 20];
    const line = thin.find(([from, to, left, right = left]) => x >= from && x < to && Math.abs(y - left - ((right - left) * x) / 400) < 1);
    const grey = line ? line[4] ?? 20 : 240;
    return [grey, grey, grey];
  });

  it('is a printed line above or below that is longer than the text', () => {
    const found = (...lines) => inkOf(page(lines), box).borders;
    expect(found()).toEqual([]);
    // It says how far below the middle of the text (y = 80) it runs.
    const [above, below] = found([60, 340, 50], [60, 340, 112]);
    expect(Math.abs(above + 30)).toBeLessThan(2);
    expect(Math.abs(below - 32)).toBeLessThan(2);
    expect(found([60, 340, 112])).toEqual([below]);
    // Under the words only, it underlines them. Far away, it is something else.
    expect(found([105, 295, 110])).toEqual([]);
    expect(found([60, 340, 15])).toEqual([]);
  });

  it('may be faint, and not quite in the direction of the text', () => {
    expect(inkOf(page([[60, 340, 108, 114, 190]]), box).borders).toHaveLength(1);
    expect(inkOf(page([[60, 340, 98, 132]]), box).borders).toEqual([]);
  });

  it('is told from the grey stripes of a dirty scanner, which are soft', () => {
    // Darkest at y = 106, half as dark five pixels further on; for the border it is one pixel.
    const striped = (half) => picture(400, 160, (x, y) => {
      const isInk = [[105, 180], [190, 295]].some(([from, to]) => x >= from && x < to && (x - from) % 6 < 3) && y >= 68 && y < 92;
      const grey = isInk ? 20 : 240 - 70 * 2 ** -(((y - 106) / half) ** 2);
      return [grey, grey, grey];
    });
    expect(inkOf(striped(1), box).borders).toHaveLength(1);
    expect(inkOf(striped(5), box).borders).toEqual([]);
  });

  it('is told from the next line of print by the white between words', () => {
    const next = (x, y) => y >= 106 && y < 110 && [[0, 90], [102, 150], [156, 210], [222, 280], [286, 300], [312, 400]].some(([from, to]) => x >= from && x < to);
    expect(inkOf(page([], [next]), box).borders).toEqual([]);
    // Nor is a thick bar a border.
    expect(inkOf(page([], [(x, y) => y >= 104 && y < 124]), box).borders).toEqual([]);
  });
});

describe('uprightLines', () => {
  const box = { cx: 200, cy: 80, width: 200, height: 40, angle: 0 };
  /** Words from 105 to 180 and from 190 to 295; `thin` are upright lines two pixels wide: [x at the top, x at the bottom, from, to]. */
  const page = (thin, [ink, paper] = [20, 240]) => picture(400, 160, (x, y) => {
    const isInk = [[105, 180], [190, 295]].some(([from, to]) => x >= from && x < to && (x - from) % 6 < 3) && y >= 68 && y < 92;
    const isLine = thin.some(([top, bottom, from = 0, to = 160]) => y >= from && y < to && Math.abs(x - top - ((bottom - top) * y) / 160) < 1);
    const grey = isInk || isLine ? ink : paper;
    return [grey, grey, grey];
  });
  const found = (image, at = box) => uprightLines(image, at, -12, at.width + 12);
  /** Does it tell where a line runs, and not much more than that? */
  const isAt = ({ from, to }, x) => from <= x - 101 && to >= x - 99 && to - from < 24;

  it('are the sides of cells, in the box and near its ends', () => {
    expect(found(page([]))).toEqual([]);
    const sides = found(page([[94, 94], [185, 185], [305, 305]]));
    expect(sides).toHaveLength(3);
    expect(sides.map((side, i) => isAt(side, [94, 185, 305][i]))).toEqual([true, true, true]);
    expect(found(page([[80, 80], [320, 320]]))).toEqual([]);
  });

  it('may be faint, light on dark, and not quite upright', () => {
    expect(found(page([[185, 185]], [190, 240]))).toHaveLength(1);
    expect(found(page([[185, 185]], [250, 60]))).toHaveLength(1);
    expect(found(page([[182, 188]]))).toHaveLength(1);
  });

  it('run on above the text and below it, which no letter does', () => {
    // An ا, a bracket, and something that hangs down from above.
    expect(found(page([[185, 185, 66, 94]]))).toEqual([]);
    expect(found(page([[185, 185, 62, 98]]))).toEqual([]);
    expect(found(page([[185, 185, 0, 92]]))).toEqual([]);
  });

  it('are seen from a tilted box, too', () => {
    const angle = 0.1;
    const tilted = picture(400, 160, (x, y) => {
      const along = (x - 200) * Math.cos(angle) + (y - 80) * Math.sin(angle);
      return Math.abs(along - 60) < 1 ? [20, 20, 20] : [240, 240, 240];
    });
    const [side, ...others] = found(tilted, { ...box, angle });
    expect(others).toEqual([]);
    expect(side.from).toBeLessThan(160);
    expect(side.to).toBeGreaterThan(160);
  });
});
