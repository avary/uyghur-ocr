import { describe, expect, it } from 'vitest';
import { cellBoundaries, detectStructure, structureToMarkdown, structureToText } from '../structure';

/**
 * Build an RTL line from right to left: words are given in reading order and
 * laid out from `right`, each `w` wide with `gap` between them.
 */
function rtlLine(texts, { y = 0, h = 30, right = 1200, w = 80, gap = 12, gaps = [] } = {}) {
  let x = right;
  const words = texts.map((text, i) => {
    const box = { x0: x - w, y0: y, x1: x, y1: y + h };
    x -= w + (gaps[i] ?? gap);
    return { text, bbox: box };
  });
  const x0 = Math.min(...words.map((wd) => wd.bbox.x0));
  return { bbox: { x0, y0: y, x1: right, y1: y + h }, words };
}

/** A full-width prose line (13 words across 1100 px). */
const prose = (y, prefix = 'س', opts = {}) => rtlLine(
  Array.from({ length: 13 }, (_, i) => `${prefix}${i}`),
  { y, ...opts },
);

describe('paragraphs', () => {
  it('joins evenly spaced full lines into one paragraph', () => {
    const blocks = detectStructure([prose(100), prose(160), prose(220)]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('paragraph');
    expect(blocks[0].text.split(' ')).toHaveLength(39);
  });

  it('breaks after a line that ends short (on the left, for RTL)', () => {
    const short = rtlLine(['ئا', 'ب', 'ت'], { y: 160 });
    const blocks = detectStructure([prose(100), short, prose(220), prose(280)]);
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'paragraph']);
    expect(blocks[0].text.endsWith('ئا ب ت')).toBe(true);
  });

  it('breaks on a large vertical gap and on an indented first line', () => {
    const gapBlocks = detectStructure([prose(100), prose(160), prose(300), prose(360)]);
    expect(gapBlocks).toHaveLength(2);
    const indented = prose(220, 'ي', { right: 1140 });
    expect(detectStructure([prose(100), prose(160), indented, prose(280)])).toHaveLength(2);
  });

  it('uses the left edge for indents in LTR text', () => {
    const ltr = (y, x0 = 100) => ({
      bbox: { x0, y0: y, x1: 1200, y1: y + 30 },
      words: [{ text: `w${y}`, bbox: { x0, y0: y, x1: 1200, y1: y + 30 } }],
    });
    expect(detectStructure([ltr(100), ltr(160), ltr(220, 160), ltr(280)], { direction: 'ltr' })).toHaveLength(2);
  });

  it('starts a new paragraph when the flow jumps to another column', () => {
    const right = [100, 160, 220].map((y) => prose(y, 'ر', { right: 1200, w: 30 }));
    const left = [100, 160].map((y) => prose(y, 'ل', { right: 580, w: 30 }));
    expect(detectStructure([...right, ...left])).toHaveLength(2);
  });
});

describe('headings', () => {
  it('detects a tall short line as a heading, with level by size', () => {
    const h1 = rtlLine(['ماۋزۇ', 'بىر'], { y: 20, h: 54 });
    const h2 = rtlLine(['كىچىك', 'ماۋزۇ'], { y: 330, h: 42 });
    const blocks = detectStructure([h1, prose(100), prose(160), prose(220), h2, prose(400), prose(460)]);
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'heading', 'paragraph']);
    expect(blocks[0]).toEqual({ type: 'heading', level: 1, text: 'ماۋزۇ بىر' });
    expect(blocks[2].level).toBe(2);
  });

  it('does not promote a body line whose line box is inflated but whose words are normal', () => {
    const inflated = rtlLine(['قىسقا', 'تام', 'بىلەن'], { y: 220 });
    inflated.bbox = { ...inflated.bbox, y1: inflated.bbox.y0 + 48 }; // line box only
    const blocks = detectStructure([prose(100), prose(160), inflated, prose(300), prose(360)]);
    expect(blocks.every((b) => b.type === 'paragraph')).toBe(true);
  });

  it('merges a wrapped heading', () => {
    const a = rtlLine(['ئۇزۇن'], { y: 20, h: 54 });
    const b = rtlLine(['ماۋزۇ'], { y: 80, h: 54 });
    const blocks = detectStructure([a, b, prose(160), prose(220), prose(280)]);
    expect(blocks[0]).toEqual({ type: 'heading', level: 1, text: 'ئۇزۇن ماۋزۇ' });
  });
});

describe('tables', () => {
  // Three cells per row, separated by ~200 px gaps; RTL reading order.
  const row = (y, cells) => rtlLine(cells, { y, gaps: [200, 200] });

  it('finds column boundaries only at wide gaps', () => {
    expect(cellBoundaries(row(0, ['a', 'b', 'c']), 30)).toHaveLength(2);
    expect(cellBoundaries(prose(0), 30)).toEqual([]);
  });

  it('turns aligned rows into a table with cells in reading order', () => {
    const blocks = detectStructure([
      prose(20),
      row(100, ['ئىسىم', 'يېشى', 'شەھەر']),
      row(160, ['ئەخمەت', '30', 'قەشقەر']),
      row(220, ['مەريەم', '25', 'خوتەن']),
      prose(300),
    ]);
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'table', 'paragraph']);
    expect(blocks[1].rows).toEqual([
      ['ئىسىم', 'يېشى', 'شەھەر'],
      ['ئەخمەت', '30', 'قەشقەر'],
      ['مەريەم', '25', 'خوتەن'],
    ]);
  });

  it('rejoins a row Tesseract split into separate lines at the same height', () => {
    const r1 = row(100, ['ئىسىم', 'يېشى', 'شەھەر']);
    // Row 2 arrives as two lines: the first two cells, then the last cell.
    const full = row(160, ['ئەخمەت', '30', 'قەشقەر']);
    const head = { bbox: { ...full.bbox, x0: full.words[1].bbox.x0 }, words: full.words.slice(0, 2) };
    const tail = { bbox: { ...full.words[2].bbox }, words: full.words.slice(2) };
    const r3 = row(220, ['مەريەم', '25', 'خوتەن']);
    const blocks = detectStructure([r1, head, tail, r3]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].rows[1]).toEqual(['ئەخمەت', '30', 'قەشقەر']);
  });

  it('keeps multi-word cells together', () => {
    const r1 = rtlLine(['a1', 'a2', 'b', 'c'], { y: 100, gaps: [12, 200, 200] });
    const r2 = rtlLine(['x1', 'x2', 'y', 'z'], { y: 160, gaps: [12, 200, 200] });
    expect(detectStructure([r1, r2])[0].rows).toEqual([['a1 a2', 'b', 'c'], ['x1 x2', 'y', 'z']]);
  });

  it('takes a table from words that say in which cell they stand', () => {
    const inCell = (line, ...cells) => ({ ...line, words: line.words.map((word, i) => ({ ...word, cell: cells[i] && { table: cells[i][0], row: cells[i][1], column: cells[i][2] } })) });
    const blocks = detectStructure([
      prose(20),
      // A cell of two lines, read to its end, and one beside it; a dotted line stands in no cell.
      inCell(rtlLine(['a', 'b'], { y: 100 }), [0, 0, 0], [0, 0, 0]), inCell(rtlLine(['c'], { y: 160 }), [0, 0, 0]), inCell(rtlLine(['d', '...'], { y: 130, right: 600 }), [0, 0, 1], undefined),
      // The second row has nothing in its first cell; then another table follows at once.
      inCell(rtlLine(['e'], { y: 220, right: 600 }), [0, 1, 1]), inCell(rtlLine(['f', 'g'], { y: 280 }), [1, 0, 0], [1, 0, 1]),
      prose(340),
    ]);
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'table', 'table', 'paragraph']);
    expect(blocks[1].rows).toEqual([['a b c', 'd'], ['', 'e']]);
    expect(blocks[2].rows).toEqual([['f', 'g']]);
  });

  it('loses nothing of a table with something else in its middle', () => {
    const at = (text, y, row, column) => ({ bbox: { x0: 0, y0: y, x1: 80, y1: y + 30 }, words: [{ text, bbox: { x0: 0, y0: y, x1: 80, y1: y + 30 }, cell: { table: 0, row, column } }] });
    const blocks = detectStructure([at('a', 0, 0, 0), at('b', 0, 0, 1), prose(60), at('c', 120, 3, 1), at('d', 160, 5, 0)]);
    expect(blocks.map((b) => b.rows ?? b.type)).toEqual([[['a', 'b']], 'paragraph', [['', 'c'], ['d', '']]]);
    // A word in no cell, a note in the margin perhaps, is not lost either.
    const row = at('b', 0, 0, 1);
    row.words.push({ text: 'note', bbox: { x0: -200, y0: 0, x1: -100, y1: 30 } });
    expect(detectStructure([at('a', 0, 0, 0), row])[0].rows).toEqual([['a', 'b note']]);
    // Words of which nothing is left make no table.
    expect(detectStructure([at(' ', 0, 0, 0)])).toEqual([]);
  });

  it('looks for no tables where that has been done', () => {
    const rows = [row(100, ['a', 'b', 'c']), row(160, ['d', 'e', 'f']), row(220, ['g', 'h', 'i'])];
    expect(detectStructure(rows).map((b) => b.type)).toEqual(['table']);
    expect(detectStructure(rows, { seekTables: false }).some((b) => b.type === 'table')).toBe(false);
  });

  it('does not make a table from one row, or from rows that do not line up', () => {
    expect(detectStructure([prose(20), row(100, ['a', 'b', 'c']), prose(160)]).some((b) => b.type === 'table')).toBe(false);
    const other = rtlLine(['x', 'y', 'z'], { y: 160, gaps: [500, 100] });
    expect(detectStructure([row(100, ['a', 'b', 'c']), other]).some((b) => b.type === 'table')).toBe(false);
  });

  it('orders cells left to right for LTR text', () => {
    const ltrRow = (y, cells) => ({
      bbox: { x0: 0, y0: y, x1: 1000, y1: y + 30 },
      words: cells.map((text, i) => ({ text, bbox: { x0: i * 400, y0: y, x1: i * 400 + 80, y1: y + 30 } })),
    });
    const blocks = detectStructure([ltrRow(0, ['A', 'B', 'C']), ltrRow(60, ['1', '2', '3'])], { direction: 'ltr' });
    expect(blocks[0].rows[0]).toEqual(['A', 'B', 'C']);
  });
});

describe('robustness', () => {
  it('handles empty input and lines without geometry', () => {
    expect(detectStructure([])).toEqual([]);
    expect(detectStructure(null)).toEqual([]);
    expect(detectStructure([{ bbox: { x0: 0, y0: 0, x1: 0, y1: 0 }, text: 'x' }])).toEqual([]);
  });

  it('accepts lines with text but no words', () => {
    const blocks = detectStructure([{ bbox: { x0: 0, y0: 0, x1: 100, y1: 30 }, text: 'سالام' }]);
    expect(blocks).toEqual([{ type: 'paragraph', text: 'سالام' }]);
  });
});

describe('rendering', () => {
  const blocks = [
    { type: 'heading', level: 1, text: 'ماۋزۇ' },
    { type: 'paragraph', text: 'بىرىنچى ئابزاس' },
    { type: 'table', rows: [['a', 'b|c'], ['1']] },
  ];

  it('renders Markdown with a header row and escaped pipes', () => {
    expect(structureToMarkdown(blocks)).toBe(
      '# ماۋزۇ\n\nبىرىنچى ئابزاس\n\n| a | b\\|c |\n| --- | --- |\n| 1 |  |',
    );
  });

  it('renders plain text with tab-separated table rows', () => {
    expect(structureToText(blocks)).toBe('ماۋزۇ\n\nبىرىنچى ئابزاس\n\na\tb|c\n1');
  });
});
