import { describe, expect, it } from 'vitest';
import { assemblePage, confidenceOf, createReader, cutLine, cutPage, joinDots, ownWords, readLines, toLines } from '../reader';

const box = (x0, x1, cy, height = 20) => ({ cx: (x0 + x1) / 2, cy, width: x1 - x0, height, angle: 0, score: 0.9 });
const word = (text, x0, x1, confidence = 0.9) => ({ text, confidence, bbox: { x0, x1, y0: 0, y1: 10 } });

/** A white page with "text": black strokes every six pixels inside the given parts. */
function page(width, height, parts) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const { x0, x1, cy, tall = 14 } of parts) {
    for (let y = cy - tall / 2; y < cy + tall / 2; y++) {
      for (let x = x0; x < x1; x++) if (x % 6 < 3) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return { data, width, height };
}

describe('boxes over two columns', () => {
  /** Two columns, some of their rows taken for one line. */
  const rows = Array.from({ length: 8 }, (_, i) => 40 + i * 28);
  const columns = rows.flatMap((cy) => [{ x0: 20, x1: 385, cy }, { x0: 405, x1: 780, cy }]);
  const joined = (row) => toLines(page(800, 280, columns), [box(14, 786, rows[row])]);

  it('are cut at the gap: at the top, in the middle and at the end of a column', () => {
    for (const row of [0, 1, 4, 7]) {
      const boxes = joined(row);
      expect(boxes).toHaveLength(2);
      expect(Math.abs(boxes[0].cx + boxes[0].width / 2 - 385)).toBeLessThan(6);
      expect(Math.abs(boxes[1].cx - boxes[1].width / 2 - 405)).toBeLessThan(6);
      expect(boxes[0].cx - boxes[0].width / 2).toBeCloseTo(14);
      expect(boxes[1].cx + boxes[1].width / 2).toBeCloseTo(786);
    }
  });

  it('are cut where a rule stands in the gap, and into three where there are three columns', () => {
    const ruled = page(800, 280, columns);
    for (let y = 20; y < 260; y++) ruled.data.fill(0, (y * 800 + 395) * 4, (y * 800 + 397) * 4 + 3);
    expect(toLines(ruled, [box(14, 786, rows[3])])).toHaveLength(2);
    const three = rows.flatMap((cy) => [{ x0: 20, x1: 250, cy }, { x0: 270, x1: 510, cy }, { x0: 530, x1: 780, cy }]);
    expect(toLines(page(800, 280, three), [box(14, 786, rows[3])])).toHaveLength(3);
  });

  it('stay whole on the first and the last line of a page, however wide the spaces between its words', () => {
    // Rows of words; under the last one, and above the first, everything is white.
    const words = (cy, at) => [{ x0: 20, x1: at, cy }, { x0: at + 20, x1: at + 160, cy }, { x0: at + 180, x1: 780, cy }];
    const text = page(800, 280, rows.flatMap((cy, i) => words(cy, 200 + ((i * 83) % 190))));
    for (const row of [0, 3, 7]) expect(toLines(text, [box(14, 786, rows[row])])).toHaveLength(1);
    expect(toLines(page(800, 280, words(140, 300)), [box(14, 786, 140)])).toHaveLength(1);
  });

  it('stay whole over a headline, and where only this line has a wide space', () => {
    const headline = page(800, 280, [{ x0: 20, x1: 780, cy: rows[0] }, ...columns.slice(2)]);
    expect(toLines(headline, [box(14, 786, rows[0])])).toHaveLength(1);
    const text = page(800, 280, rows.flatMap((cy, i) => (i === 3 ? [{ x0: 20, x1: 385, cy }, { x0: 405, x1: 780, cy }] : [{ x0: 20, x1: 780, cy }])));
    expect(toLines(text, [box(14, 786, rows[3])])).toHaveLength(1);
  });
});

describe('the cells of a table', () => {
  const drawn = (parts, sides) => {
    const image = page(400, 100, parts);
    for (const x of sides) for (let y = 0; y < 100; y++) image.data.fill(0, (y * 400 + x) * 4, (y * 400 + x + 2) * 4);
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    return image;
  };
  const ends = ({ cx, width }) => [cx - width / 2, cx + width / 2];

  it('are read one by one, although the finder took two for one', () => {
    const boxes = toLines(drawn([{ x0: 40, x1: 180, cy: 50 }, { x0: 212, x1: 360, cy: 50 }], [195]), [box(32, 368, 50, 24)]);
    expect(boxes).toHaveLength(2);
    expect(ends(boxes[0])[1]).toBeLessThan(195);
    expect(ends(boxes[1])[0]).toBeGreaterThan(197);
  });

  it('end before their sides, which would look like a bracket', () => {
    const image = drawn([{ x0: 60, x1: 340, cy: 50 }], [48, 351]);
    const [cell, ...others] = toLines(image, [box(54, 346, 50, 24)]);
    expect(others).toEqual([]);
    const [left, right] = ends(cutLine(image, cell).box);
    expect(left).toBeGreaterThan(50);
    expect(right).toBeLessThan(351);
    // Elsewhere there is some room on both sides.
    const free = page(400, 100, [{ x0: 60, x1: 340, cy: 50 }]);
    expect(ends(cutLine(free, toLines(free, [box(54, 346, 50, 24)])[0]).box).map(Math.round)).toEqual([47, 353]);
  });

  it('leave nothing over beyond the side that a box reached over', () => {
    const image = drawn([{ x0: 60, x1: 340, cy: 50 }], [48, 348]);
    expect(toLines(image, [box(44, 354, 50, 24)])).toHaveLength(1);
  });
});

describe('two columns standing close together', () => {
  const at = (text, x0, x1, cy) => ({ text, confidence: 0.9, bbox: { x0, x1, y0: cy - 10, y1: cy + 10 } });

  it('lose the letters of the neighbour that were read in the margin', () => {
    const boxes = [box(100, 306, 50), box(288, 500, 50), box(295, 300, 52)];
    const found = [
      [at('بىلەن', 260, 298, 50), at('ئەڭ', 110, 250, 50)],
      [at('بۇ', 440, 490, 50), at('ئۇزمۇخ', 330, 420, 50), at('بى', 276, 296, 50), at('،', 284, 290, 50)],
      [at('بى', 282, 294, 52)],
    ];
    expect(ownWords(boxes, found).map((words) => words.map((w) => w.text))).toEqual([['بىلەن', 'ئەڭ'], ['بۇ', 'ئۇزمۇخ'], []]);
  });

  it('keep a word that reaches over the end of its line where nothing else is, and lines above each other keep theirs', () => {
    const boxes = [box(100, 300, 50), box(100, 300, 74)];
    const found = [[at('سۆز', 290, 316, 50), at('ئۇ', 80, 98, 50)], [at('سۆز', 290, 300, 74)]];
    expect(ownWords(boxes, found)).toEqual(found);
    const tilted = { ...box(100, 300, 50), angle: 0.2 };
    expect(ownWords([tilted, box(320, 500, 80)], [[at('سۆز', 280, 300, 68)], []])[0]).toHaveLength(1);
  });
});

describe('dotted lines', () => {
  /** Words with boxes from right to left, ten pixels each. */
  const line = (text) => joinDots(text.split(' ').map((t, i) => word(t, 500 - 10 * i, 508 - 10 * i, 0.9)));
  const read = (text) => line(text).map((w) => w.text).join(' ');

  it('become one "..."', () => {
    expect(read('سۆز. .. ... . 132')).toBe('سۆز ... 132');
    expect(read('سۆز .. ... 7')).toBe('سۆز ... 7');
    expect(read('سۆز .. 7')).toBe('سۆز ... 7');
    expect(line('سۆز .. ... 7')[1].bbox).toMatchObject({ x0: 480, x1: 498 });
  });

  it('and other full stops stay as they are', () => {
    for (const same of ['ياتىدۇ. 4. ھە', 'بىيىسىدە . 3. قۇ', 'سۆز ... ئا', 'سۆز... ئا', '1.5 سۆز.']) expect(read(same)).toBe(same);
  });
});

describe('lines found in two pieces', () => {
  const rows = Array.from({ length: 8 }, (_, i) => 40 + i * 28);

  it('are one line again, unless the gap between two columns runs there', () => {
    // The boxes overlap by eight pixels, at 395.
    const pieces = [box(14, 399, rows[3]), box(391, 786, rows[3])];
    const lines = page(800, 280, rows.map((cy) => ({ x0: 20, x1: 780, cy })));
    expect(cutPage(lines, pieces).boxes).toEqual([expect.objectContaining({ cx: 400, width: 772 })]);
    const columns = page(800, 280, rows.flatMap((cy) => [{ x0: 20, x1: 385, cy }, { x0: 405, x1: 780, cy }]));
    expect(cutPage(columns, pieces).boxes).toHaveLength(2);
  });
});

describe('assemblePage', () => {
  it('puts lines in order, with paragraphs, boxes and confidence', () => {
    const boxes = [box(20, 380, 130), box(20, 380, 40), box(20, 380, 70), box(20, 380, 200)];
    const found = [[word('تۆت', 300, 380)], [word('بىر', 340, 380), word('ئىككى', 250, 330)], [word('ئۈچ', 330, 380)], [word('ئاخىرى', 300, 380, 0.7)]];
    const result = assemblePage(boxes, found);
    expect(result.text).toBe('بىر ئىككى\nئۈچ\n\nتۆت\n\nئاخىرى');
    expect(result.lines.map((l) => l.text)).toEqual(['بىر ئىككى', 'ئۈچ', 'تۆت', 'ئاخىرى']);
    expect(result.lines[0].bbox).toEqual({ x0: 20, y0: 30, x1: 380, y1: 50 });
    expect(result.lines[0].words[0].confidence).toBeCloseTo(90);
    expect(result.confidence).toBeGreaterThan(80);
  });

  it('leaves out what is hardly text, and finds nothing on an empty page', () => {
    const boxes = [box(20, 380, 40), box(20, 380, 70)];
    expect(assemblePage(boxes, [[word('ياخشى', 300, 380)], [word('ۋۋۋ', 300, 380, 0.2)]]).text).toBe('ياخشى');
    expect(assemblePage([], [])).toEqual({ text: '', confidence: 0, lines: [], columns: 0 });
  });

  it('shows a word it is not sure of where there is no other', () => {
    const boxes = [box(20, 380, 40), box(20, 380, 90)];
    const doubtful = [word('نۆۋەتچى', 100, 380, 0.28)];
    expect(assemblePage(boxes, [doubtful, []]).text).toBe('نۆۋەتچى');
    // A figure next to it is not text enough to leave it out.
    expect(assemblePage(boxes, [doubtful, [word('9', 200, 220, 0.8)]]).text).toBe('نۆۋەتچى\n9');
    expect(assemblePage(boxes, [[word('نۆۋەتچى', 100, 380, 0.15)], [word('يا', 200, 220, 0.35)]]).text).toBe('');
  });

  it('shows such a word in a cell with printed borders, too', () => {
    const found = [[word('ئادەم', 300, 380)], [word('نوپۇسى', 100, 180, 0.3)]];
    const [name, cell] = [box(290, 390, 40), box(90, 190, 40)];
    expect(assemblePage([name, cell], found).text).toBe('ئادەم');
    expect(assemblePage([name, { ...cell, borders: [-14, 15] }], found).text).toBe('ئادەم نوپۇسى');
    expect(assemblePage([name, { ...cell, room: [Infinity, 4] }], found).text).toBe('ئادەم نوپۇسى');
    // Two letters are no word.
    expect(assemblePage([name, { ...cell, borders: [-14, 15] }], [found[0], [word('نو', 100, 180, 0.3)]]).text).toBe('ئادەم');
  });

  it('takes brackets and dots by themselves for a pattern', () => {
    const boxes = [box(20, 380, 40)];
    expect(assemblePage(boxes, [[word(')', 100, 120), word('%%', 150, 180)]])).toEqual({ text: '', confidence: 0, lines: [], columns: 0 });
    expect(assemblePage(boxes, [[word('(9)', 100, 120)]]).text).toBe('(9)');
  });

  it('says for each word of a table in which cell it stands', () => {
    // Six rows of three columns, each found as one line; its words begin at 380, 250 and 100.
    const rows = [[60, 40, 50], [80, 30, 45], [50, 55, 60], [70, 45, 35], [65, 50, 55], [75, 35, 40]];
    const boxes = rows.map((lengths, r) => ({
      ...box(20, 390, 40 + 30 * r), borders: [], ink: [380, 250, 100].map((right, c) => ({ from: right - lengths[c] - 20, to: right - 20, rule: false })).reverse(),
    }));
    const found = rows.map((lengths, r) => [380, 250, 100].map((right, c) => ({ ...word(`${'ئبت'[c]}${r}`, right - lengths[c], right), bbox: { x0: right - lengths[c], x1: right, y0: 30 + 30 * r, y1: 50 + 30 * r } })));
    const { lines } = assemblePage(boxes, found);
    expect(lines.map((l) => l.words.map(({ cell }) => `${cell.table}.${cell.row}.${cell.column}`).join(' '))).toEqual(rows.map((_, r) => `0.${r}.0 0.${r}.1 0.${r}.2`));
    // Lines of text have none.
    expect(assemblePage([box(20, 380, 40)], [[word('ياخشى', 300, 380)]]).lines[0].words[0]).not.toHaveProperty('cell');
  });

  it('sees through the dots that lead to a page number', () => {
    const lengths = [160, 120, 190, 140, 100, 170];
    const boxes = lengths.map((length, r) => ({
      ...box(20, 390, 40 + 30 * r), borders: [],
      // The number, a row of dots, and the heading.
      ink: [{ from: 6, to: 22, rule: false }, ...Array.from({ length: 10 }, (_, i) => ({ from: 30 + (i * (320 - length)) / 10, to: 34 + (i * (320 - length)) / 10, rule: false })), { from: 360 - length, to: 360, rule: false }],
    }));
    const at = (text, x0, x1, r) => ({ ...word(text, x0, x1), bbox: { x0, x1, y0: 30 + 30 * r, y1: 50 + 30 * r } });
    const found = lengths.map((length, r) => [at('باب', 380 - length, 380, r), at('...', 50, 370 - length, r), at(`${r + 1}2`, 26, 42, r)]);
    const { lines, text } = assemblePage(boxes, found);
    expect(lines.map((l) => l.words.map(({ cell }) => (cell ? `${cell.row}.${cell.column}` : '-')).join(' '))).toEqual(lengths.map((_, r) => `${r}.0 - ${r}.1`));
    expect(text.split('\n')[0]).toBe('باب ... 12');
  });

  it('joins the pieces of one row', () => {
    const boxes = [box(20, 60, 40), box(100, 380, 41)];
    const result = assemblePage(boxes, [[word('12', 20, 60)], [word('مۇندەرىجە', 100, 380)]]);
    expect(result.lines).toHaveLength(1);
    expect(result.text).toBe('مۇندەرىجە 12');
  });
});

describe('confidenceOf', () => {
  it('counts longer words for more', () => {
    expect(confidenceOf([word('ab', 0, 1, 1), word('abcdef', 0, 1, 0.5)])).toBeCloseTo(0.625);
    expect(confidenceOf([])).toBe(0);
  });
});

describe('createReader', () => {
  /** A runtime whose finder marks one line and whose reader always answers the same. */
  function fakeRuntime(answer) {
    class Tensor {
      constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
    }
    const session = (run) => ({ inputNames: ['in'], outputNames: ['out'], run: async (feeds) => ({ out: run(feeds.in) }), release: async () => {} });
    const finder = session(({ dims: [, , height, width] }) => {
      const data = new Float32Array(width * height);
      for (let y = 30; y < 38; y++) data.fill(0.9, y * width + 40, y * width + 280);
      return { data, dims: [1, 1, height, width] };
    });
    const lines = session(({ dims: [, , , width] }) => {
      const steps = width / 8;
      const data = new Float32Array(steps * 4);
      for (let t = 0; t < steps; t++) data[t * 4 + (answer[t] ?? 0)] = 0.9;
      return { data, dims: [1, steps, 4] };
    });
    return { Tensor, InferenceSession: { create: async (model) => (model === 'finder' ? finder : lines) } };
  }

  it('finds a line, reads it from the right and says where each word stands', async () => {
    // From the left: "ب", a space, "ا"; the page reads "ا ب".
    const ort = fakeRuntime([0, 1, 0, 3, 0, 2]);
    const reader = createReader({ ort, finder: 'finder', lines: 'lines', classes: ['', 'ب', 'ا', ' '] });
    const image = page(320, 64, [{ x0: 40, x1: 280, cy: 34, tall: 8 }]);
    const boxes = await reader.find(image);
    expect(boxes).toHaveLength(1);
    const { words, seen } = await reader.read(cutLine(image, boxes[0]));
    expect(words.map((w) => w.text)).toEqual(['ا', 'ب']);
    // Without a word list there is nothing to learn from a page.
    expect(seen).toBeNull();
    expect(words[0].bbox.x0).toBeGreaterThan(words[1].bbox.x0);
    expect(assemblePage(boxes, [words]).text).toBe('ا ب');
    await reader.release();
  });

  it('looks again, from nearer, where the print is small', async () => {
    const sizes = [];
    /** A finder that marks lines of this height (pixels of a picture 2560 high), one every 80 pixels, from edge to edge but for a margin. */
    const finder = (lineHeight, most) => ({
      inputNames: ['in'],
      outputNames: ['out'],
      run: async ({ in: { dims: [, , height, width] } }) => {
        sizes.push(height);
        if (height > most) throw new Error('out of memory');
        const data = new Float32Array(width * height);
        for (let y = 0; y < height; y++) {
          if ((((y + 0.5) * 2560) / height) % 80 < lineHeight) data.fill(0.9, y * width + (width >> 3), (y + 1) * width - (width >> 3));
        }
        return { out: { data, dims: [1, 1, height, width] } };
      },
      release: async () => {},
    });
    const find = (lineHeight, most = Infinity) => {
      const Tensor = class { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } };
      const ort = { Tensor, InferenceSession: { create: async () => finder(lineHeight, most) } };
      return createReader({ ort, finder: 'finder', lines: 'lines', classes: [''] }).find(page(640, 2560, []));
    };
    const large = await find(40);
    expect(sizes.splice(0)).toEqual([1280]);
    const small = await find(10);
    expect(sizes).toHaveLength(2);
    expect(sizes[1]).toBeGreaterThan(sizes[0]);
    // Where there is not enough memory for that, what was seen first has to do.
    const poor = await find(10, 1280);
    // Each way the boxes lie on the picture as it is.
    for (const boxes of [large, small, poor]) {
      expect(boxes).toHaveLength(32);
      expect(Math.max(...boxes.map((box) => box.cy))).toBeGreaterThan(2450);
      expect(boxes.every((box) => Math.abs(box.cx - 320) < 8 && box.width > 480)).toBe(true);
    }
  });

  it('looks for large letters from far away, where there may be any', async () => {
    const sizes = [];
    /** Sees two lines: one 60 pixels high in the smallest picture, one 16. */
    const finder = {
      inputNames: ['in'],
      outputNames: ['out'],
      run: async ({ in: { dims: [, , height, width] } }) => {
        sizes.push(width);
        const data = new Float32Array(width * height);
        const mark = (from, to) => { for (let y = from; y < to; y++) data.fill(0.9, y * width + 40, y * width + 280); };
        mark(20, 60);
        mark(110, 118);
        return { out: { data, dims: [1, 1, height, width] } };
      },
      release: async () => {},
    };
    const Tensor = class { constructor(type, data, dims) { Object.assign(this, { type, data, dims }); } };
    const reader = createReader({ ort: { Tensor, InferenceSession: { create: async () => finder } }, finder: 'finder', lines: 'lines', classes: [''] });
    const found = await reader.findLarge(page(1600, 800, []));
    expect(sizes.splice(0)).toEqual([320]);
    expect(found).toHaveLength(1);
    // On the picture as it is.
    expect(found[0].cy).toBeCloseTo(200, -1);
    expect(found[0].width).toBeGreaterThan(1200);
    // In a small picture no letter is too large, but when nothing was seen, it is worth a try.
    expect(await reader.findLarge(page(500, 250, []))).toEqual([]);
    expect(sizes).toEqual([]);
    expect(await reader.findLarge(page(500, 250, []), true)).toHaveLength(1);
  });

  it('reads the picture itself as one line when the finder sees nothing', async () => {
    const reader = createReader({ ort: fakeRuntime([0, 1, 1, 2]), finder: 'finder', lines: 'lines', classes: ['', 'ب', 'ا', ' '] });
    const result = await readLines(cutPage(page(200, 50, [{ x0: 10, x1: 190, cy: 25 }]), []), reader);
    expect(result.text).toBe('اب');
    expect(result.lines[0].bbox).toEqual({ x0: 0, y0: 0, x1: 200, y1: 50 });
  });
});

describe('readLines', () => {
  const image = page(400, 200, [{ x0: 20, x1: 380, cy: 40 }, { x0: 200, x1: 380, cy: 70 }]);
  const boxes = [box(200, 380, 70), box(20, 380, 40)];

  it('hands out the longest lines first and reports how far it is', async () => {
    const widths = [];
    const shares = [];
    const read = async (cut) => {
      widths.push(cut.width);
      return { words: [word(cut.box.cy < 50 ? 'بىر' : 'ئىككى', 300, 380)], seen: null };
    };
    const result = await readLines(cutPage(image, boxes), { read }, { onProgress: (share) => shares.push(share) });
    expect(result.text).toBe('بىر\nئىككى');
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
    expect(shares.at(-1)).toBeCloseTo(1);
  });

  it('keeps the lines when the picture as a whole reads worse', async () => {
    const wide = page(400, 60, [{ x0: 40, x1: 360, cy: 30 }]);
    const cut = cutPage(wide, [box(40, 360, 30)]);
    expect(cut.whole).not.toBeNull();
    const read = async (line) => ({ words: [word(line === cut.whole ? 'ۋۋۋۋۋ' : 'سالام', 40, 360, line === cut.whole ? 0.5 : 0.95)], seen: null });
    expect((await readLines(cut, { read })).text).toBe('سالام');
  });

  it('does not try the whole picture for a page of several lines', () => {
    expect(cutPage(image, boxes).whole).toBeNull();
  });

  it('fails when a line cannot be read, so that the caller can use another way', async () => {
    const read = async () => { throw new Error('out of memory'); };
    await expect(readLines(cutPage(image, boxes), { read })).rejects.toThrow('out of memory');
  });

  it('looks at the lines a second time when it has seen them all', async () => {
    const read = async (cut) => ({ words: [word(cut.box.cy < 50 ? 'بىر' : 'ئىككى', 300, 380)], seen: cut.box.cy });
    const twice = async (again) => (await readLines({ ...cutPage(image, boxes), found: [await read({ box: { cy: 40 } })] }, { read, again })).text;
    const pages = [];
    expect(await twice(async (page) => { pages.push(page); return page.map((cy) => [word(cy < 50 ? 'ئۈچ' : 'تۆت', 300, 380)]); })).toBe('ئۈچ\nتۆت');
    expect(pages).toEqual([[40, 70]]);
    // Nothing to learn, or something wrong: what was read first stays.
    expect(await twice(async () => null)).toBe('بىر\nئىككى');
    expect(await twice(async () => { throw new Error('out of memory'); })).toBe('بىر\nئىككى');
    // A line without what the network saw in it: no second look.
    const blind = async (cut) => ({ ...await read(cut), seen: null });
    expect((await readLines(cutPage(image, boxes), { read: blind, again: async () => { throw new Error('asked'); } })).text).toBe('بىر\nئىككى');
  });
});
