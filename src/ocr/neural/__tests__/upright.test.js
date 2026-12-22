import { describe, expect, it, vi } from 'vitest';
import { openPage, turnPicture } from '../upright';
import { readTurned, turnBox } from '../boxes';

const QUARTER = Math.PI / 2;

/** A picture whose pixels all differ. */
function picture(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([i & 255, i >> 8, 7, 255], i * 4);
  return { data, width, height };
}

const pixel = ({ data, width }, x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

describe('turnPicture', () => {
  it('turns clockwise: what was on top comes to the right', () => {
    const before = picture(7, 4);
    const after = turnPicture(before, 1);
    expect([after.width, after.height]).toEqual([4, 7]);
    expect(pixel(after, 3, 0)).toEqual(pixel(before, 0, 0));
    expect(pixel(after, 3, 6)).toEqual(pixel(before, 6, 0));
    expect(pixel(after, 0, 0)).toEqual(pixel(before, 0, 3));
  });

  it('comes back to where it was after four quarters, one by one or together', () => {
    const before = picture(5, 3);
    const twice = turnPicture(turnPicture(before, 1), 1);
    expect(turnPicture(before, 2)).toEqual(twice);
    expect(turnPicture(before, 3)).toEqual(turnPicture(twice, 1));
    expect(turnPicture(turnPicture(before, 3), 1)).toEqual(before);
  });
});

describe('turnBox', () => {
  it('follows the picture, and keeps the angle within 45 degrees of level', () => {
    const size = { width: 400, height: 300 };
    // A line on end near the left edge, as on a page turned by 90 degrees.
    const box = { cx: 30, cy: 140, width: 20, height: 200, angle: 0.05, score: 0.9 };
    const once = turnBox(box, size, 1);
    expect(once).toMatchObject({ cx: 160, cy: 30, width: 200, height: 20, score: 0.9 });
    expect(once.angle).toBeCloseTo(0.05);
    expect(turnBox(box, size, 2)).toMatchObject({ cx: 370, cy: 160, width: 20, height: 200 });
    expect(turnBox(box, size, 3)).toMatchObject({ cx: 140, cy: 370, width: 200, height: 20 });
  });

  it('gives the same box after going all the way round', () => {
    const box = { cx: 70, cy: 50, width: 90, height: 20, angle: -0.1, score: 0.9 };
    const back = turnBox(turnBox(box, { width: 400, height: 300 }, 1), { width: 300, height: 400 }, 3);
    for (const key of ['cx', 'cy', 'width', 'height', 'angle']) expect(back[key]).toBeCloseTo(box[key]);
  });
});

describe('readTurned', () => {
  it('describes a line on end as a level one, seen from the side', () => {
    const box = { cx: 30, cy: 140, width: 20, height: 200, angle: 0, score: 0.9 };
    const read = readTurned(box, 1);
    expect(read).toMatchObject({ cx: 30, cy: 140, width: 200, height: 20 });
    expect(read.angle).toBeCloseTo(-QUARTER);
    expect(readTurned(box, 3).angle).toBeCloseTo(-3 * QUARTER);
  });
});

describe('openPage', () => {
  const WIDTH = 400;
  const HEIGHT = 300;
  const image = { data: new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255), width: WIDTH, height: HEIGHT };
  const level = [40, 80, 120, 160].map((cy, i) => ({ cx: 200, cy, width: 300 - 10 * i, height: 20, angle: 0, score: 0.9 }));

  /** A reader for a page that has to be turned by `turn` quarters: sure of itself only that way up. */
  function readerFor(turn, { boxes = turn % 2 ? level.map((b) => turnBox(b, { width: HEIGHT, height: WIDTH }, 1)).map((b) => ({ ...b, width: 20, height: 200 })) : level, sure = 0.95, unsure = 0.2 } = {}) {
    return {
      find: vi.fn(async () => boxes),
      findLarge: vi.fn(async () => []),
      read: vi.fn(async (cut) => {
        const turned = ((Math.round(-cut.box.angle / QUARTER) % 4) + 4) % 4;
        const onPage = cut.box.width > cut.box.height;
        return { words: [{ text: 'سالام', confidence: onPage && turned === turn ? sure : unsure, bbox: { x0: 0, x1: 9, y0: 0, y1: 9 } }], seen: null };
      }),
    };
  }

  it('reads one line, which it keeps, and leaves an upright page alone', async () => {
    const reader = readerFor(0);
    const page = await openPage(reader, image);
    expect(page).toMatchObject({ turn: 0, width: WIDTH, height: HEIGHT });
    expect(reader.read).toHaveBeenCalledTimes(1);
    expect(page.found[0].words[0].text).toBe('سالام');
    expect(page.cuts).toHaveLength(level.length);
  });

  it('turns a page that is upside down, with its lines', async () => {
    const page = await openPage(readerFor(2), image);
    expect(page).toMatchObject({ turn: 2, width: WIDTH, height: HEIGHT, found: [] });
    // The first line, the longest, is the last now.
    expect(page.boxes.map((b) => [b.cx, b.cy, b.width])).toEqual([[200, 140, 270], [200, 180, 280], [200, 220, 290], [200, 260, 300]]);
  });

  it('turns a page that lies on its side, either way', async () => {
    for (const turn of [1, 3]) {
      const page = await openPage(readerFor(turn), image);
      expect(page).toMatchObject({ turn, width: HEIGHT, height: WIDTH });
      expect(page.boxes.every((b) => b.width > b.height)).toBe(true);
    }
  });

  it('leaves a page alone that reads badly every way up', async () => {
    const reader = readerFor(2, { sure: 0.4, unsure: 0.3 });
    expect(await openPage(reader, image)).toMatchObject({ turn: 0 });
    expect(await openPage(readerFor(2, { sure: 0.7, unsure: 0.58 }), image)).toMatchObject({ turn: 0 });
  });

  it('copes with a picture without any line', async () => {
    const page = await openPage(readerFor(0, { boxes: [] }), image);
    expect(page).toMatchObject({ turn: 0, boxes: [], cuts: [] });
    expect(page.whole).not.toBeNull();
  });
});
