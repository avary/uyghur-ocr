import { describe, expect, it } from 'vitest';
import { sidesOf } from '../sides';

const rows = [40, 80, 120, 160, 200, 240];
const box = (x0, x1, cy) => ({ cx: (x0 + x1) / 2, cy, width: x1 - x0, height: 24, angle: 0, score: 0.9 });

/** Words, each upright strokes standing on a line, and thin upright lines down the whole page. */
function page(words, lines) {
  const [width, height] = [600, 280];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const paint = (x, y, grey) => data.fill(grey, (y * width + x) * 4, (y * width + x) * 4 + 3);
  for (const [x0, x1, cy] of words) {
    for (let y = cy - 7; y < cy + 7; y++) for (let x = x0; x < x1; x++) if ((x - x0) % 6 < 3 || y >= cy + 4) paint(x, y, 30);
  }
  for (const at of lines) for (let y = 0; y < height; y++) for (const x of [at, at + 1]) paint(x, y, 60);
  return { data, width, height };
}

/** Where on the page the sides are, one after the other. */
const found = (image, boxes) => [...new Set(sidesOf(image, boxes, 0.3).map((side) => Math.round(side.x / 5) * 5))].sort((a, b) => a - b);

describe('sidesOf', () => {
  it('finds the sides of cells, whether a line of text stops there or goes on into the next one', () => {
    const words = rows.flatMap((cy) => [[60, 200, cy], [226, 380, cy]]);
    const image = page(words, [210, 390]);
    const apart = rows.slice(1).flatMap((cy) => [box(56, 204, cy), box(222, 384, cy)]);
    expect(found(image, [box(56, 384, rows[0]), ...apart])).toEqual([210, 390]);
    expect(sidesOf(image, [box(56, 384, rows[0])], 0.3).map(({ x }) => Math.round(x / 5) * 5)).toEqual([210, 390]);
  });

  it('takes a streak through the words of a page for none', () => {
    const words = rows.flatMap((cy, i) => [[60 + 7 * i, 240 + 9 * i, cy], [262 + 9 * i, 520 - 5 * i, cy]]);
    const boxes = rows.map((cy) => box(56, 524, cy));
    expect(found(page(words, [150, 420]), boxes)).toEqual([]);
    // Even where it stands between two words now and then.
    expect(found(page(words, [250]), boxes)).toEqual([]);
  });

  it('does not mind letters that reach the side at the end of a narrow cell', () => {
    const words = rows.map((cy, i) => [60, i % 2 ? 208 : 190, cy]);
    expect(found(page(words, [209]), words.map(([x0, x1, cy]) => box(x0 - 4, Math.min(x1 + 4, 208), cy)))).toEqual([210]);
  });

  it('finds nothing where there is only text', () => {
    expect(sidesOf(page(rows.map((cy) => [60, 500, cy]), []), rows.map((cy) => box(56, 504, cy)), 0.3)).toEqual([]);
  });
});
