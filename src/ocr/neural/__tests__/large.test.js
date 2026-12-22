import { describe, expect, it, vi } from 'vitest';
import { withLargeLetters, worth } from '../large';

const image = { data: new Uint8ClampedArray(1600 * 900 * 4).fill(255), width: 1600, height: 900 };
const box = (cx, cy, width, height) => ({ cx, cy, width, height, angle: 0, score: 0.9 });
const words = (text, confidence) => text.split(' ').filter(Boolean).map((t) => ({ text: t, confidence, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }));

/** Says of each box what `says` has for it: [box, text, confidence]. */
function readerOf(large, says) {
  const near = (a, b) => Math.abs(a.cx - b.cx) < 1 && Math.abs(a.cy - b.cy) < 1 && Math.abs(a.height - b.height) < 0.2 * b.height;
  return {
    findLarge: vi.fn(async () => large),
    read: vi.fn(async (cut) => ({ words: words(...says.find(([known]) => near(cut.box, known)).slice(1)), seen: null })),
  };
}

describe('withLargeLetters', () => {
  const line = box(800, 400, 1300, 500);
  const pieces = [box(300, 300, 90, 60), box(700, 420, 200, 90), box(1300, 500, 60, 60)];
  const below = box(800, 800, 400, 40);

  it('puts a word that fills the photo in place of the strokes and dots seen of it', async () => {
    const reader = readerOf([line], [[line, 'دۇكىنى', 0.9], [pieces[0], 'ا', 0.3], [pieces[1], 'لا ر', 0.4], [pieces[2], '.', 0.2]]);
    expect(await withLargeLetters(reader, image, [...pieces, below])).toEqual([line, below]);
    // What does not lie in it is none of its business.
    expect(reader.read).toHaveBeenCalledTimes(4);
  });

  it('keeps the lines of a paragraph that looks like one line from far away', async () => {
    const lines = [box(800, 250, 1200, 40), box(800, 350, 1200, 40), box(800, 450, 1200, 40)];
    const nonsense = readerOf([line], [[line, 'ئالا', 0.2]]);
    expect(await withLargeLetters(nonsense, image, lines)).toEqual(lines);
    // It is so doubtful that nothing else has to be read.
    expect(nonsense.read).toHaveBeenCalledTimes(1);
    const doubtful = readerOf([line], [[line, 'ئالما', 0.7], ...lines.map((one) => [one, 'بۇ بىر قۇر تېكىست', 0.9])]);
    expect(await withLargeLetters(doubtful, image, lines)).toEqual(lines);
  });

  it('does not read again what was seen from near just as well', async () => {
    const reader = readerOf([line], []);
    const same = box(805, 396, 1250, 540);
    expect(await withLargeLetters(reader, image, [same])).toEqual([same]);
    expect(reader.read).not.toHaveBeenCalled();
  });

  it('takes what it sees from far away where it had seen nothing, and stands by nothing', async () => {
    const reader = readerOf([line], [[line, 'يىلەن', 0.5]]);
    expect(await withLargeLetters(reader, image, [])).toEqual([line]);
    expect(reader.findLarge).toHaveBeenCalledWith(image, true);
    expect(await withLargeLetters(readerOf([], []), image, [])).toEqual([]);
  });
});

describe('worth', () => {
  it('counts doubtful letters against a reading', () => {
    const clean = words('يىيىشلىك', 1);
    expect(worth(clean)).toBeGreaterThan(worth([...clean, ...words('الا ر', 0.5)]));
    expect(worth(words('ئالا', 0.2))).toBeLessThan(worth([]));
  });
});
