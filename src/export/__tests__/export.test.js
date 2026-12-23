import { describe, it, expect } from 'vitest';
import { buildSearchablePdf, textLayer } from '../pdf';
import { createZip, crc32 } from '../zip';
import { planGroundTruth, buildGroundTruthZip } from '../groundTruth';
import { joinLineBreakHyphens, layoutPlainText, pageDocument } from '../index';
import { dataUrlToBytes, utf8 } from '../bytes';
import { fromResult, alignText, lineSpans, toText } from '../../ocr/document';

/** A 1×1 baseline JPEG, enough for a structurally valid image XObject. */
const TINY_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

function ocrResult() {
  const word = (text, x0, y0, x1, y1) => ({ text, confidence: 90, bbox: { x0, y0, x1, y1 } });
  return {
    text: 'ئۇيغۇر تىلى\nكىتاب',
    confidence: 90,
    imageSize: { width: 1000, height: 1400 },
    lines: [
      {
        text: 'ئۇيغۇر تىلى',
        confidence: 90,
        bbox: { x0: 100, y0: 100, x1: 900, y1: 160 },
        // Reading order: rightmost word first.
        words: [word('ئۇيغۇر', 500, 100, 900, 160), word('تىلى', 100, 100, 450, 160)],
      },
      {
        text: 'كىتاب',
        confidence: 90,
        bbox: { x0: 500, y0: 200, x1: 900, y1: 260 },
        words: [word('كىتاب', 500, 200, 900, 260)],
      },
    ],
  };
}

async function extractText(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: bytes, useSystemFonts: false, disableFontFace: true });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str).join(''));
  }
  await task.destroy();
  return pages;
}

describe('buildSearchablePdf', () => {
  const image = { ...dataUrlToBytes(TINY_JPEG), width: 1000, height: 1400 };

  it('writes a structurally valid PDF', () => {
    const bytes = buildSearchablePdf([{ image, words: [] }]);
    const head = new TextDecoder('latin1').decode(bytes.slice(0, 8));
    const tail = new TextDecoder('latin1').decode(bytes.slice(-6));
    expect(head).toBe('%PDF-1.4');
    expect(tail.trim()).toBe('%%EOF');
  });

  it('round-trips Uyghur text through a real PDF parser in reading order', async () => {
    const doc = fromResult(ocrResult());
    const words = doc.lines.flatMap((l) => l.words);
    const bytes = buildSearchablePdf([
      { image, words },
      { image, words: [{ text: 'Page two', bbox: { x0: 10, y0: 10, x1: 300, y1: 60 } }] },
    ], { title: 'ئۇيغۇرچە' });

    const pages = await extractText(bytes);
    expect(pages).toHaveLength(2);
    for (const expected of ['ئۇيغۇر', 'تىلى', 'كىتاب']) {
      expect(pages[0]).toContain(expected);
    }
    expect(pages[1]).toContain('Page two');
  });

  it('writes RTL words in visual order and scales each to its box', () => {
    const ops = textLayer(
      [{ text: 'ئاب', bbox: { x0: 0, y0: 0, x1: 100, y1: 20 } }],
      { scale: 1, pageHeight: 100 },
    );
    // Space first, then the letters reversed: ب ا ئ
    expect(ops).toContain('<0020062806270626> Tj');
    expect(ops).toContain('3 Tr');
    expect(ops).toMatch(/\/F0 20 Tf/);
    expect(ops).toMatch(/1 0 0 1 0 80 Tm/);
  });

  it('gives years, times and Latin words inside Uyghur text back as they were typed', async () => {
    const line = '1958-يىلى 12-ئاينىڭ 5-كۈنى سائەت 9:30دا NASAنىڭ \u200e0991-2555513 نومۇرى';
    let x = 1900;
    const words = line.split(' ').map((text) => {
      const box = { x0: x - 14 * text.length, x1: x, y0: 100, y1: 140 };
      x = box.x0 - 12;
      return { text, bbox: box };
    });
    const [page] = await extractText(buildSearchablePdf([{ image: { ...image, width: 2000, height: 300 }, words }]));
    // The mark for the direction has no picture on the page, so it is not in the text layer.
    for (const word of line.replace('\u200e', '').split(' ')) expect(page).toContain(word);
    expect(page.replace(/\s/g, '')).toBe(line.replace(/[\s\u200e]/g, ''));
  });

  it('refuses an empty document', () => {
    expect(() => buildSearchablePdf([])).toThrow();
  });
});

describe('createZip', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(utf8('123456789'))).toBe(0xcbf43926);
  });

  it('writes local headers, a central directory and an end record', () => {
    const zip = createZip([
      { name: 'a.txt', data: 'hello' },
      { name: 'ئۇيغۇر.txt', data: utf8('تىل') },
    ]);
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const eocd = zip.length - 22;
    expect(view.getUint32(eocd, true)).toBe(0x06054b50);
    expect(view.getUint16(eocd + 10, true)).toBe(2);

    // The stored data sits right after the first header and name.
    const nameLength = view.getUint16(26, true);
    const data = new TextDecoder().decode(zip.slice(30 + nameLength, 30 + nameLength + 5));
    expect(data).toBe('hello');
  });
});

describe('alignText', () => {
  it('returns the same document when the text is unchanged', () => {
    const doc = fromResult(ocrResult());
    expect(alignText(doc, toText(doc))).toBe(doc);
  });

  it('carries word-level edits onto the boxes', () => {
    const doc = fromResult(ocrResult());
    const aligned = alignText(doc, 'ئۇيغۇر تىلىمىز\nكىتاب');
    expect(aligned.lines[0].words[1].text).toBe('تىلىمىز');
    expect(aligned.lines[0].words[1].bbox).toEqual(doc.lines[0].words[1].bbox);
    expect(aligned.lines[0].words[1].edited).toBe(true);
  });

  it('falls back to a line span when the word count changed', () => {
    const doc = fromResult(ocrResult());
    const aligned = alignText(doc, 'ئۇيغۇر تىلى ۋە ئەدەبىياتى\nكىتاب');
    expect(aligned.lines[0].words).toHaveLength(1);
    expect(aligned.lines[0].words[0].bbox).toEqual(doc.lines[0].bbox);
  });

  it('keeps the cells of a table apart when words are added or taken away', () => {
    const result = ocrResult();
    const at = (text, column, i) => ({ text, confidence: 90, bbox: { x0: 800 - 100 * i, y0: 100, x1: 880 - 100 * i, y1: 160 }, cell: { table: 0, row: 0, column } });
    result.lines[0].words = [at('شەھەر', 0, 0), at('ئۈرۈمچى', 0, 1), at('نوپۇس', 1, 2), at('3', 1, 3), at('يىل', 2, 4)];
    const cells = (text) => alignText(fromResult(result), `${text}\nكىتاب`).lines[0].words.map((w) => [w.cell.column, w.text]);
    expect(cells('شەھەر ئۈرۈمچى نوپۇسى 3 يىل')).toEqual([[0, 'شەھەر'], [0, 'ئۈرۈمچى'], [1, 'نوپۇسى'], [1, '3'], [2, 'يىل']]);
    expect(cells('شەھەر ئۈرۈمچى نوپۇس 3 مىليون يىل')).toEqual([[0, 'شەھەر ئۈرۈمچى'], [1, 'نوپۇس 3 مىليون'], [2, 'يىل']]);
    expect(cells('شەھەر نوپۇس 3 يىل')).toEqual([[0, 'شەھەر'], [1, 'نوپۇس 3'], [2, 'يىل']]);
    expect(cells('شەھەر ئۈرۈمچى يىل')).toEqual([[0, 'شەھەر ئۈرۈمچى'], [2, 'يىل']]);
    expect(cells('شەھەر ئۈرۈمچى نوپۇس 3 يىل 2020')).toEqual([[0, 'شەھەر ئۈرۈمچى'], [1, 'نوپۇس 3'], [2, 'يىل 2020']]);
    // Each span lies over its own cell.
    const [, second] = alignText(fromResult(result), 'شەھەر ئۈرۈمچى نوپۇس يىل\nكىتاب').lines[0].words;
    expect(second.bbox).toEqual({ x0: 500, y0: 100, x1: 680, y1: 160 });
    expect(second.edited).toBe(true);
  });

  it('realigns re-broken lines word by word', () => {
    const doc = fromResult(ocrResult());
    const aligned = alignText(doc, 'ئۇيغۇر\nتىلى\nكىتابلار');
    expect(aligned.lines[1].words[0].text).toBe('كىتابلار');
  });

  it('keeps the recognised words when nothing lines up', () => {
    const doc = fromResult(ocrResult());
    expect(alignText(doc, 'something completely different here')).toBe(doc);
  });

  it('exposes line spans for training export', () => {
    const spans = lineSpans(fromResult(ocrResult()));
    expect(spans.map((s) => s.text)).toEqual(['ئۇيغۇر تىلى', 'كىتاب']);
  });
});

describe('ground truth', () => {
  const pages = [{ doc: fromResult(ocrResult()), imageSize: { width: 1000, height: 1400 } }];

  it('plans one padded, clamped crop per line', () => {
    const plan = planGroundTruth(pages);
    expect(plan.map((e) => e.name)).toEqual(['p001_l0001', 'p001_l0002']);
    expect(plan[0].crop.y0).toBeLessThan(100);
    expect(plan[0].crop.x1).toBeLessThanOrEqual(1000);
  });

  it('writes png + gt.txt pairs, a manifest and a README', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const { zip, lines } = await buildGroundTruthZip(pages, { crop: async () => png });
    expect(lines).toBe(2);
    const listing = new TextDecoder().decode(zip);
    expect(listing).toContain('ground-truth/p001_l0001.png');
    expect(listing).toContain('ground-truth/p001_l0001.gt.txt');
    expect(listing).toContain('ئۇيغۇر تىلى\n');
    expect(listing).toContain('manifest.tsv');
    expect(listing).toContain('Nothing was uploaded.');
  });

  it('skips pages without geometry', () => {
    expect(planGroundTruth([{ doc: null, imageSize: { width: 1, height: 1 } }])).toEqual([]);
  });
});

describe('page helpers', () => {
  it('stacks plain text over a page when there is no geometry', () => {
    const words = layoutPlainText('بىر\n\nئىككى', { width: 1000, height: 1000 });
    expect(words).toHaveLength(2);
    expect(words[1].bbox.y0).toBeGreaterThan(words[0].bbox.y0);
  });

  it('builds an aligned document only when the result has boxes', () => {
    expect(pageDocument({ image: '', text: 'x', result: { lines: [] } })).toBeNull();
    const doc = pageDocument({ image: '', text: 'ئۇيغۇر تىلى\nكىتابلار', result: ocrResult() });
    expect(doc.lines[1].words[0].text).toBe('كىتابلار');
  });
});

describe('joinLineBreakHyphens', () => {
  const w = (text) => ({ text, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } });
  const doc = (...lines) => ({ lines: lines.map((words) => ({ words: words.map(w) })) });

  it('joins a word a line break split, on the first half', () => {
    const words = joinLineBreakHyphens(doc(['بەشىنچى', 'ۋاپا-'], ['دارلىق', 'ئارقىلىق']));
    expect(words.map((x) => x.text)).toEqual(['بەشىنچى', 'ۋاپادارلىق', '', 'ئارقىلىق']);
  });

  it('keeps a spaced dash, which joins two words, and a hyphen inside a line', () => {
    expect(joinLineBreakHyphens(doc(['تەلىم', '-'], ['تەربىيە'])).map((x) => x.text)).toEqual(['تەلىم', '-', 'تەربىيە']);
    expect(joinLineBreakHyphens(doc(['بارا-بارا', 'سۆز'])).map((x) => x.text)).toEqual(['بارا-بارا', 'سۆز']);
  });

  it('does not join onto a number or punctuation, and leaves the document alone', () => {
    const input = doc(['سۆز-'], ['11']);
    expect(joinLineBreakHyphens(input).map((x) => x.text)).toEqual(['سۆز-', '11']);
    expect(input.lines[0].words[0].text).toBe('سۆز-');
  });
});
