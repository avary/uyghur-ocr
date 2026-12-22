import { describe, expect, it, vi } from 'vitest';
import {
  completeLeadingNumber, findMissedRegions, findSkippedLines, inkBands, mergeRecovered, numberedLines,
  otsuThreshold, recoverMissedLines, trimLineEdges, isBetterReread, findMergedLines, textSimilarity, findSlices, dropSlices,
} from '../recovery';

const line = (y0, text = 'سۆز', { x0 = 100, x1 = 1200, h = 30, confidence = 90 } = {}) => ({
  text, confidence, bbox: { x0, y0, x1, y1: y0 + h },
});

const block = (lines, bbox) => ({
  bbox: bbox ?? { x0: 100, y0: lines[0].bbox.y0, x1: 1200, y1: lines[lines.length - 1].bbox.y1 },
  paragraphs: [{ lines }],
});

/** Lines every 60 px: 30 px tall with 30 px leading. */
const evenLines = (ys) => ys.map((y) => line(y, `L${y}`));

describe('findMissedRegions', () => {
  it('finds nothing on an evenly spaced block', () => {
    expect(findMissedRegions([block(evenLines([100, 160, 220, 280, 340]))])).toEqual([]);
  });

  it('finds the strip where two lines are missing', () => {
    // 220 and 280 missing: gap from 190 to 340.
    const regions = findMissedRegions([block(evenLines([100, 160, 340, 400, 460]))]);
    expect(regions).toHaveLength(1);
    const r = regions[0];
    expect(r.blockIndex).toBe(0);
    expect(r.top).toBeGreaterThanOrEqual(190);
    expect(r.top + r.height).toBeLessThanOrEqual(340);
    expect(r.height).toBeGreaterThan(100);
    expect(r).toMatchObject({ left: 100, width: 1100 });
  });

  it('checks the space inside the block above the first and below the last line', () => {
    const lines = evenLines([200, 260, 320]);
    const regions = findMissedRegions([block(lines, { x0: 100, y0: 100, x1: 1200, y1: 460 })]);
    expect(regions).toHaveLength(2);
    expect(regions[0].top).toBeLessThan(200);
    expect(regions[1].top).toBeGreaterThanOrEqual(350);
  });

  it('ignores single-line blocks and empty input', () => {
    expect(findMissedRegions([block([line(100)])])).toEqual([]);
    expect(findMissedRegions(undefined)).toEqual([]);
  });

  it('caps the number of regions per page', () => {
    const ys = Array.from({ length: 40 }, (_, i) => 100 + i * 150);
    expect(findMissedRegions([block(evenLines(ys).concat(evenLines([1e6, 1e6 + 60])))]).length).toBeLessThanOrEqual(12);
  });
});

describe('mergeRecovered', () => {
  const page = () => ({ text: 'L100\nL160\nL340\n', blocks: [block(evenLines([100, 160, 340]))] });

  it('inserts recovered lines in vertical order and rebuilds the text', () => {
    const merged = mergeRecovered(page(), [{ blockIndex: 0, lines: [line(280, 'B'), line(220, 'A')] }]);
    expect(merged.text).toBe('L100\nL160\nA\nB\nL340\n');
    expect(merged.recoveredLines).toBe(2);
  });

  it('returns the page untouched when nothing usable came back', () => {
    const original = page();
    expect(mergeRecovered(original, [])).toBe(original);
    expect(mergeRecovered(original, [{ blockIndex: 0, lines: [line(220, 'x', { confidence: 20 })] }])).toBe(original);
    expect(mergeRecovered(original, [{ blockIndex: 0, lines: [line(220, '   ')] }])).toBe(original);
  });

  it('drops lines that duplicate a line Tesseract already returned', () => {
    const original = page();
    expect(mergeRecovered(original, [{ blockIndex: 0, lines: [line(162, 'L160 again')] }])).toBe(original);
  });

  it('keeps other blocks and separates blocks with a blank line', () => {
    const data = { text: '', blocks: [block(evenLines([100, 160, 340])), block([line(900, 'X'), line(960, 'Y')])] };
    const merged = mergeRecovered(data, [{ blockIndex: 0, lines: [line(250, 'M')] }]);
    expect(merged.text).toBe('L100\nL160\nM\nL340\n\nX\nY\n');
    expect(merged.blocks[1]).toBe(data.blocks[1]);
  });
});

describe('recoverMissedLines', () => {
  it('re-reads each gap as a single block and restores the page mode', async () => {
    const data = { text: 'L100\nL160\nL340\n', blocks: [block(evenLines([100, 160, 340]))] };
    const calls = [];
    const worker = {
      setParameters: vi.fn(async (p) => calls.push(p.tessedit_pageseg_mode)),
      recognize: vi.fn(async (_image, { rectangle }) => ({
        data: { blocks: [block([line(rectangle.top + 10, 'found')])] },
      })),
    };
    const merged = await recoverMissedLines(worker, 'img', data, { restorePsm: 3 });
    expect(calls).toEqual(['6', '3']);
    expect(worker.recognize).toHaveBeenCalledTimes(1);
    expect(merged.text).toContain('found');
  });

  it('does no extra work on a clean page', async () => {
    const worker = { setParameters: vi.fn(), recognize: vi.fn() };
    const data = { text: 'a', blocks: [block(evenLines([100, 160, 220]))] };
    expect(await recoverMissedLines(worker, 'img', data, { restorePsm: 3 })).toBe(data);
    expect(worker.recognize).not.toHaveBeenCalled();
  });

  it('restores the page mode even if a re-read fails', async () => {
    const calls = [];
    const worker = {
      setParameters: vi.fn(async (p) => calls.push(p.tessedit_pageseg_mode)),
      recognize: vi.fn(async () => { throw new Error('boom'); }),
    };
    const data = { text: '', blocks: [block(evenLines([100, 160, 340]))] };
    await expect(recoverMissedLines(worker, 'img', data, { restorePsm: 3 })).rejects.toThrow('boom');
    expect(calls).toEqual(['6', '3']);
  });
});

/** A white page with dark bars where the given rows of type are. */
function page(rows, { width = 400, height = 300 } = {}) {
  const data = new Uint8Array(width * height).fill(250);
  for (const { top, bottom, left = 50, right = 350 } of rows) {
    for (let y = top; y < bottom; y++) {
      // Type is not solid: leave every third column white.
      for (let x = left; x < right; x++) if (x % 3) data[y * width + x] = 20;
    }
  }
  return { data, width, height };
}

const ROW_A = { top: 20, bottom: 40 };
const ROW_B = { top: 60, bottom: 80, left: 120, right: 330 };
const ROW_C = { top: 100, bottom: 120 };
const recognised = (top, bottom) => ({ bbox: { x0: 50, y0: top, x1: 350, y1: bottom } });

describe('otsuThreshold', () => {
  it('falls between ink and paper', () => {
    const t = otsuThreshold(page([ROW_A]).data);
    expect(t).toBeGreaterThanOrEqual(20);
    expect(t).toBeLessThan(250);
  });
});

describe('inkBands', () => {
  it('finds each row of type with its horizontal extent', () => {
    const bands = inkBands(page([ROW_A, ROW_B, ROW_C]));
    expect(bands.map((b) => [b.top, b.bottom])).toEqual([[20, 40], [60, 80], [100, 120]]);
    expect(bands[1].left).toBeGreaterThanOrEqual(120);
    expect(bands[1].right).toBeLessThanOrEqual(330);
  });

  it('returns nothing for a blank page or missing pixels', () => {
    expect(inkBands(page([]))).toEqual([]);
    expect(inkBands(null)).toEqual([]);
  });
});

describe('findSkippedLines', () => {
  const size = { width: 400, height: 300 };

  it('reports the row no recognised line covers, with room around it', () => {
    const bands = inkBands(page([ROW_A, ROW_B, ROW_C]));
    const regions = findSkippedLines(bands, [recognised(20, 40), recognised(100, 120)], size);
    expect(regions).toHaveLength(1);
    const [r] = regions;
    expect(r.top).toBeLessThan(60);
    expect(r.top + r.height).toBeGreaterThan(80);
    // A line height of margin at the sides, but never column 0.
    expect(r.left).toBe(101); // ink starts at 121: column 120 is a gap in the type
    expect(r.left + r.width).toBe(350);
  });

  it('keeps one pixel off the left edge, which tesseract.js would ignore', () => {
    const bands = inkBands(page([ROW_A, { top: 60, bottom: 80, left: 5, right: 200 }]));
    const [r] = findSkippedLines(bands, [recognised(20, 40)], size);
    expect(r.left).toBe(1);
  });

  it('finds nothing when every row is covered, or nothing was recognised', () => {
    const bands = inkBands(page([ROW_A, ROW_C]));
    expect(findSkippedLines(bands, [recognised(20, 40), recognised(100, 120)], size)).toEqual([]);
    expect(findSkippedLines(bands, [], size)).toEqual([]);
  });

  it('leaves out bands too tall to be one line, such as a picture', () => {
    const bands = inkBands(page([ROW_A, { top: 150, bottom: 260 }]));
    expect(findSkippedLines(bands, [recognised(20, 40)], size)).toEqual([]);
  });
});

const word = (text, x0, confidence = 90) => ({ text, confidence, bbox: { x0, y0: 0, x1: x0 + 40, y1: 30 } });

describe('trimLineEdges', () => {
  it('drops bars, ticks and underscores read at the ends of a line', () => {
    const line = { text: '` 273 كېلۇر »| ____', confidence: 50, words: [word('`', 0, 1), word('273', 50), word('كېلۇر', 100), word('»|', 150, 10), word('____', 200, 5)] };
    const trimmed = trimLineEdges(line);
    expect(trimmed.text).toBe('273 كېلۇر');
    expect(trimmed.confidence).toBe(90);
    expect(trimmed.bbox).toEqual({ x0: 50, y0: 0, x1: 140, y1: 30 });
  });

  it('keeps ordinary punctuation and returns null when only junk is left', () => {
    const line = { text: 'سۆز .', words: [word('سۆز', 0), word('.', 50)] };
    expect(trimLineEdges(line)).toBe(line);
    expect(trimLineEdges({ text: '|', words: [word('|', 0)] })).toBeNull();
  });
});

describe('completeLeadingNumber', () => {
  const original = { text: '2 نېمە دەيدۇ', confidence: 82, words: [word('2', 300), word('نېمە', 200), word('دەيدۇ', 100)] };

  it('restores the leading digits layout analysis dropped', () => {
    const reread = { words: [word('`', 360, 1), word('4152', 290), word('نېمە', 200)] };
    const done = completeLeadingNumber(original, reread);
    expect(done.text).toBe('4152 نېمە دەيدۇ');
    expect(done.words[0]).toMatchObject({ text: '4152', bbox: { x0: 290, x1: 340 } });
    expect(done.words.slice(1)).toEqual(original.words.slice(1));
  });

  it('leaves the line alone when the re-read number is not a longer form of it', () => {
    expect(completeLeadingNumber(original, { words: [word('7', 300)] })).toBeNull();
    expect(completeLeadingNumber(original, { words: [word('2', 300)] })).toBeNull();
    expect(completeLeadingNumber(original, { words: [word('نېمە', 300)] })).toBeNull();
    expect(completeLeadingNumber({ ...original, words: [word('سۆز', 0)] }, { words: [word('42', 0)] })).toBeNull();
  });
});

describe('numberedLines', () => {
  it('lists lines that begin with a number', () => {
    const numbered = { ...line(100, '4 سۆز'), words: [word('4', 0), word('سۆز', 50)] };
    const plain = { ...line(160, 'سۆز 4'), words: [word('سۆز', 0), word('4', 50)] };
    expect(numberedLines([block([numbered, plain])])).toEqual([numbered]);
  });
});

describe('mergeRecovered between blocks', () => {
  it('gives a line outside every block a block of its own, in vertical order', () => {
    const data = { text: '', blocks: [block([line(100, 'heading')]), block(evenLines([300, 360]))] };
    const merged = mergeRecovered(data, [{ blockIndex: -1, lines: [line(200, 'lost', { confidence: 40 })], trusted: true }]);
    expect(merged.blocks).toHaveLength(3);
    expect(merged.text).toBe('heading\n\nlost\n\nL300\nL360\n');
  });
});

describe('recoverMissedLines with pixels', () => {
  it('re-reads a skipped row as a raw line and merges it', async () => {
    const pixels = page([ROW_A, ROW_B, ROW_C]);
    const data = {
      text: 'A\nC\n',
      blocks: [block([{ ...line(20, 'A', { x0: 50, x1: 350, h: 20 }) }, { ...line(100, 'C', { x0: 50, x1: 350, h: 20 }) }])],
    };
    const calls = [];
    const worker = {
      setParameters: vi.fn(async (p) => calls.push(p.tessedit_pageseg_mode)),
      recognize: vi.fn(async (_image, { rectangle }) => ({
        data: { blocks: [block([line(rectangle.top + 8, 'B', { x0: 120, x1: 330, h: 20, confidence: 70 })])] },
      })),
    };
    const merged = await recoverMissedLines(worker, 'img', data, { restorePsm: 3, pixels });
    expect(merged.text).toBe('A\nB\nC\n');
    expect(merged.recoveredLines).toBe(1);
    expect(calls[0]).toBe('13');
    expect(calls[calls.length - 1]).toBe('3');
  });

  it('completes a verse number and keeps the rest of the line', async () => {
    const verse = { ...line(100, '2 سۆز'), words: [word('2', 300), word('سۆز', 200)] };
    const data = { text: '2 سۆز\n', blocks: [block([verse])] };
    const worker = {
      setParameters: vi.fn(),
      recognize: vi.fn(async () => ({ data: { blocks: [block([{ ...line(100, '4152 سوز'), words: [word('4152', 290), word('سوز', 200)] }])] } })),
    };
    const result = await recoverMissedLines(worker, 'img', data, { restorePsm: 3 });
    expect(result.text).toBe('4152 سۆز\n');
  });
});

describe('trimLineEdges, stuck marks', () => {
  it('removes a mark stuck to the outer end of the first or last word', () => {
    const line = { text: '_شىگە بارا`', confidence: 70, words: [word('_شىگە', 100), word('بارا`', 0)] };
    expect(trimLineEdges(line).text).toBe('شىگە بارا');
  });
});

describe('isBetterReread', () => {
  const original = { text: 'شعكه قاراپ تاڭدىق', confidence: 20 };
  it('takes a clearly more confident read that kept the text', () => {
    expect(isBetterReread(original, { text: 'شىگە قاراپ ماڭدى', confidence: 79 })).toBe(true);
  });
  it('refuses a read that is barely better or lost text', () => {
    expect(isBetterReread(original, { text: 'شىگە قاراپ ماڭدى', confidence: 25 })).toBe(false);
    expect(isBetterReread(original, { text: 'قاراپ', confidence: 90 })).toBe(false);
    expect(isBetterReread(original, null)).toBe(false);
  });
});

describe('findMergedLines', () => {
  it('splits a box over two printed lines that no other line accounts for', () => {
    const pixels = page([ROW_A, ROW_B, ROW_C, { top: 140, bottom: 160 }, { top: 180, bottom: 200 }]);
    const lines = [
      { bbox: { x0: 50, y0: 20, x1: 350, y1: 40 } },
      { bbox: { x0: 50, y0: 60, x1: 350, y1: 80 } },
      { bbox: { x0: 50, y0: 100, x1: 350, y1: 120 } },
      { bbox: { x0: 50, y0: 140, x1: 350, y1: 200 } }, // merged
    ];
    const merged = findMergedLines(lines, pixels);
    expect(merged).toHaveLength(1);
    expect(merged[0].line).toBe(lines[3]);
    expect(merged[0].rows).toHaveLength(2);
  });

  it('leaves a tall box whose other row is a neighbouring line already read', () => {
    const pixels = page([ROW_A, ROW_B, ROW_C, { top: 140, bottom: 160 }]);
    const lines = [
      { bbox: { x0: 50, y0: 20, x1: 350, y1: 40 } },
      { bbox: { x0: 50, y0: 60, x1: 350, y1: 80 } },
      { bbox: { x0: 50, y0: 100, x1: 350, y1: 160 } }, // tall, but row 100-120 is its own
      { bbox: { x0: 50, y0: 140, x1: 350, y1: 160 } },
    ];
    expect(findMergedLines(lines, pixels)).toEqual([]);
  });
});

describe('recoverMissedLines, weak lines', () => {
  it('replaces a weak line with a clearly better read of it alone', async () => {
    const weak = { ...line(100, 'شعكه بارلا'), confidence: 10, words: [word('شعكه', 100, 10), word('بارلا', 0, 10)] };
    const data = { text: 'شعكه بارلا\n', blocks: [block([weak])] };
    const worker = {
      setParameters: vi.fn(),
      recognize: vi.fn(async () => ({ data: { blocks: [block([{ ...line(100, 'شىگە بارا'), confidence: 80, words: [word('شىگە', 100, 80), word('بارا', 0, 80)] }])] } })),
    };
    const result = await recoverMissedLines(worker, 'img', data, { restorePsm: 3 });
    expect(result.text).toBe('شىگە بارا\n');
  });
});

describe('duplicate guard', () => {
  it('measures how much two texts share', () => {
    expect(textSimilarity('ھاياتىنىڭ بىر پۈتۈن', 'ھاياتىنىڭ بىر پۈتۈن')).toBe(1);
    expect(textSimilarity('ھاياتىنىڭ بىر پۈتۈن', 'قانائەتچانلىق')).toBeLessThan(0.3);
  });

  it('drops a recovered line that repeats the line beside it', () => {
    const kept = line(100, 'ھاياتىنىڭ بىر پۈتۈن باسقۇچلىرىدىكى تەقدىر');
    const data = { text: '', blocks: [block([kept, line(160, 'كېيىنكى قۇر')])] };
    const copy = line(130, 'ھاياتىنىڭ بىر پۇتۇن باسقۈچلىرىدىكى', { confidence: 80 });
    expect(mergeRecovered(data, [{ blockIndex: 0, lines: [copy] }])).toBe(data);
    const fresh = line(130, 'يېڭى بىر قۇر بۇ يەردە', { confidence: 80 });
    expect(mergeRecovered(data, [{ blockIndex: 0, lines: [fresh] }]).recoveredLines).toBe(1);
  });
});

describe('joinPagesForText', () => {
  it('marks every page, empty ones too, so pages can be found in the file', async () => {
    const { joinPagesForText } = await import('../../export/index');
    expect(joinPagesForText(['بىرىنچى', '', 'ئۈچىنچى\n'])).toBe(
      '--- بەت 1 / Page 1 ---\nبىرىنچى\n\n--- بەت 2 / Page 2 ---\n\n\n--- بەت 3 / Page 3 ---\nئۈچىنچى\n',
    );
  });
});

describe('slices of a line read as symbols', () => {
  // Boxes and confidences as measured on a page of large type.
  const box = (text, confidence, x0, y0, x1, y1) => ({ text, confidence, bbox: { x0, y0, x1, y1 } });
  const slice = box('»7 پيهەريىەاە ادى', 45, 177, 859, 1596, 908);
  const whole = box('بىز پەقەت باشقىلار بىلەن', 81, 134, 849, 1629, 972);
  const next = box('ئۇلارغا ئۆزىمىزنىڭ', 73, 302, 1020, 1652, 1145);
  const pageOf = (...lines) => ({
    text: 'as read', blocks: [{ bbox: { x0: 0, y0: 0, x1: 1700, y1: 1200 }, paragraphs: [{ lines }] }],
  });

  it('drops the slice and keeps the line', () => {
    expect(dropSlices(pageOf(slice, whole, next)).text).toBe('بىز پەقەت باشقىلار بىلەن\nئۇلارغا ئۆزىمىزنىڭ\n');
  });

  it('leaves a page without slices untouched', () => {
    const data = pageOf(whole, next);
    expect(dropSlices(data)).toBe(data);
    expect(dropSlices({ text: '', blocks: undefined }).text).toBe('');
  });

  it('keeps a small mark, a line read as surely, and a line below', () => {
    const mark = box('*', 20, 1500, 860, 1540, 900);
    const sure = { ...slice, confidence: 78 };
    const below = { ...slice, bbox: { x0: 177, y0: 960, x1: 1596, y1: 1009 } };
    for (const line of [mark, sure, below]) expect(findSlices([line, whole, next]).size).toBe(0);
  });

  it('keeps a line inside a box that covers two printed lines', () => {
    const merged = box('two lines in one box', 90, 134, 300, 1629, 600);
    const real = box('بىر قۇر', 60, 140, 310, 1600, 430);
    expect(findSlices([merged, real, whole, next]).size).toBe(0);
  });
});
