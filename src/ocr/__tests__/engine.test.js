import { describe, it, expect } from 'vitest';
import { attachPunctuation, fixUyghurComma, normalize, SEGMENTATION_MODES } from '../engine';

/** A Tesseract 5 style page, trimmed to the fields `normalize` reads. */
function page({ text, confidence, blocks }) {
  return { text, confidence, blocks };
}

function word(text, confidence, box) {
  return { text, confidence, bbox: { x0: box[0], y0: box[1], x1: box[2], y1: box[3] } };
}

function line(text, confidence, box, words) {
  return { text, confidence, bbox: { x0: box[0], y0: box[1], x1: box[2], y1: box[3] }, words };
}

function block(lines) {
  return { paragraphs: [{ lines }] };
}

describe('SEGMENTATION_MODES', () => {
  it('exposes unique ids and real Tesseract PSM values', () => {
    const ids = SEGMENTATION_MODES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const mode of SEGMENTATION_MODES) {
      expect(mode.psm).toMatch(/^\d+$/);
      expect(mode.label).toBeTruthy();
    }
  });

  it('defaults to full page analysis first in the list', () => {
    expect(SEGMENTATION_MODES[0].id).toBe('auto');
  });
});

describe('normalize', () => {
  it('flattens the block/paragraph/line tree into a flat line list', () => {
    const data = page({
      text: 'ئۇيغۇر\nتىلى\n',
      confidence: 88,
      blocks: [
        block([
          line('ئۇيغۇر', 90, [10, 10, 90, 30], [word('ئۇيغۇر', 90, [10, 10, 90, 30])]),
          line('تىلى', 86, [10, 40, 70, 60], [word('تىلى', 86, [10, 40, 70, 60])]),
        ]),
      ],
    });

    const result = normalize(data);
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0].text).toBe('ئۇيغۇر');
    expect(result.lines[0].bbox).toEqual({ x0: 10, y0: 10, x1: 90, y1: 30 });
    expect(result.lines[1].words[0].text).toBe('تىلى');
  });

  it('preserves Tesseract\'s own text rather than re-joining the lines', () => {
    // Tesseract's text carries paragraph breaks and reading order that a naive
    // join would flatten — which matters for RTL multi-column material.
    const data = page({
      text: 'first\n\nsecond\n',
      confidence: 80,
      blocks: [block([
        line('first', 80, [0, 0, 10, 10], []),
        line('second', 80, [0, 20, 10, 30], []),
      ])],
    });
    expect(normalize(data).text).toBe('first\n\nsecond\n');
  });

  it('falls back to joining lines when no page text is present', () => {
    const data = page({
      text: '',
      confidence: 0,
      blocks: [block([
        line('alpha', 70, [0, 0, 10, 10], []),
        line('beta', 90, [0, 20, 10, 30], []),
      ])],
    });
    const result = normalize(data);
    expect(result.text).toBe('alpha\nbeta');
    expect(result.confidence).toBe(80);
  });

  it('drops empty layout regions', () => {
    const data = page({
      text: 'only\n',
      confidence: 75,
      blocks: [block([
        line('only', 75, [0, 0, 10, 10], [word('only', 75, [0, 0, 10, 10])]),
        line('   ', 0, [0, 20, 10, 30], []),
        line('', 0, [0, 40, 10, 50], []),
      ])],
    });
    expect(normalize(data).lines).toHaveLength(1);
  });

  it('drops blank words while keeping the line', () => {
    const data = page({
      text: 'a b\n',
      confidence: 70,
      blocks: [block([
        line('a b', 70, [0, 0, 30, 10], [
          word('a', 70, [0, 0, 10, 10]),
          word('  ', 0, [10, 0, 15, 10]),
          word('b', 70, [15, 0, 30, 10]),
        ]),
      ])],
    });
    const result = normalize(data);
    expect(result.lines[0].words.map((w) => w.text)).toEqual(['a', 'b']);
  });

  it('accepts the older flat lines shape', () => {
    const data = {
      text: 'legacy\n',
      confidence: 65,
      lines: [line('legacy', 65, [1, 2, 3, 4], [word('legacy', 65, [1, 2, 3, 4])])],
    };
    const result = normalize(data);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0].bbox.x1).toBe(3);
  });

  it('survives a result with no geometry at all', () => {
    const result = normalize({ text: 'plain', confidence: 50 });
    expect(result.lines).toEqual([]);
    expect(result.text).toBe('plain');
    expect(result.confidence).toBe(50);
  });

  it('derives line confidence from its words when absent', () => {
    const data = page({
      text: 'x y\n',
      confidence: 0,
      blocks: [block([
        { text: 'x y', bbox: { x0: 0, y0: 0, x1: 10, y1: 10 }, words: [
          word('x', 60, [0, 0, 5, 10]),
          word('y', 80, [5, 0, 10, 10]),
        ] },
      ])],
    });
    expect(normalize(data).lines[0].confidence).toBe(70);
  });

  it('substitutes a zero box for missing geometry rather than throwing', () => {
    const data = page({
      text: 'x\n',
      confidence: 50,
      blocks: [block([{ text: 'x', words: [{ text: 'x', confidence: 50 }] }])],
    });
    const result = normalize(data);
    expect(result.lines[0].bbox).toEqual({ x0: 0, y0: 0, x1: 0, y1: 0 });
    expect(result.lines[0].words[0].bbox).toEqual({ x0: 0, y0: 0, x1: 0, y1: 0 });
  });
});

describe('fixUyghurComma', () => {
  const result = {
    text: 'بىراق › بىز',
    lines: [{ text: 'بىراق › بىز', words: [{ text: 'بىراق' }, { text: '›' }, { text: 'بىز' }] }],
  };

  it('puts the Arabic comma back for Uyghur', () => {
    const fixed = fixUyghurComma(result, 'uig');
    expect(fixed.text).toBe('بىراق ، بىز');
    expect(fixed.lines[0].text).toBe('بىراق ، بىز');
    expect(fixed.lines[0].words[1].text).toBe('،');
    expect(fixUyghurComma(result, 'uig+eng').text).toBe('بىراق ، بىز');
  });

  it('leaves other languages alone', () => {
    expect(fixUyghurComma(result, 'eng')).toBe(result);
  });
});

describe('attachPunctuation', () => {
  const result = {
    text: 'بىراق ، بىز كەلدۇق .\n. يەنە 12.5',
    lines: [
      line('بىراق ، بىز كەلدۇق .', 90, [0, 0, 100, 10], [
        word('بىراق', 90, [80, 0, 100, 10]), word('،', 60, [76, 6, 78, 12]),
        word('بىز', 90, [50, 0, 70, 10]), word('كەلدۇق', 90, [20, 0, 45, 10]), word('.', 50, [15, 8, 17, 10]),
      ]),
      line('. يەنە 12.5', 90, [0, 20, 100, 30], [word('.', 50, [98, 28, 100, 30]), word('يەنە', 90, [60, 20, 90, 30]), word('12.5', 90, [40, 20, 55, 30])]),
    ],
  };

  it('joins marks to the word before, in the text and in the words', () => {
    const { text, lines } = attachPunctuation(result, 'uig');
    expect(text).toBe('بىراق، بىز كەلدۇق.\n. يەنە 12.5');
    expect(lines[0].text).toBe('بىراق، بىز كەلدۇق.');
    expect(lines[0].words.map((w) => w.text)).toEqual(['بىراق،', 'بىز', 'كەلدۇق.']);
    expect(lines[0].words[0].bbox).toEqual({ x0: 76, y0: 0, x1: 100, y1: 12 });
    expect(lines[1].words.map((w) => w.text)).toEqual(['.', 'يەنە', '12.5']);
  });

  it('leaves other languages alone', () => {
    expect(attachPunctuation(result, 'eng')).toBe(result);
  });
});
