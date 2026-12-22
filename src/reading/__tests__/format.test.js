import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  formatForReading, buildLines, nextOverride, splitWord,
} from '../format';
import {
  ARTICLE, ARTICLE_EXPECTED, STORY, STORY_WORDS, STORY_EXPECTED, POEM, POEM_EXPECTED,
  TWO_COLUMNS, TWO_COLUMNS_EXPECTED, AMBIGUOUS, COUPLETS, RAGGED_POEM, textOf,
} from './fixtures';

const isWord = (w) => STORY_WORDS.has(w);
const run = (lines, mode, extra = {}) => formatForReading({
  text: textOf(lines), ocrLines: lines, mode, direction: 'rtl', isWord, ...extra,
});
/** Every word of the input, in order: proves nothing was reversed, dropped, moved or added. */
const tokens = (s) => s.split(/\s+/).filter(Boolean);

describe('original', () => {
  it('returns the OCR text byte for byte, odd spacing and all', () => {
    const text = 'بىرىنچى  قۇر \n\n\n ئىككىنچى\tقۇر\n';
    const result = formatForReading({ text, mode: 'original' });
    expect(result.text).toBe(text);
    expect(result.changed).toBe(false);
  });

  it('switching to a reading mode and back restores the original exactly', () => {
    const text = textOf(ARTICLE);
    const prose = formatForReading({ text, ocrLines: ARTICLE, mode: 'prose' });
    expect(prose.text).not.toBe(text);
    expect(formatForReading({ text, ocrLines: ARTICLE, mode: 'original' }).text).toBe(text);
  });

  it('never mutates its inputs', () => {
    const lines = structuredClone(ARTICLE);
    const text = textOf(lines);
    run(lines, 'auto');
    run(lines, 'prose');
    expect(lines).toEqual(ARTICLE);
    expect(textOf(lines)).toBe(text);
  });
});

describe('article / story', () => {
  it('joins a wrapped article into paragraphs and keeps the heading', () => {
    const result = run(ARTICLE, 'prose');
    expect(result.text).toBe(ARTICLE_EXPECTED);
    expect(result.geometry).toBe(true);
  });

  it('keeps numbers, quotation marks and their order intact', () => {
    const { text } = run(ARTICLE, 'prose');
    expect(text).toContain('1985-يىلى');
    expect(text).toContain('«ئوقۇغان ئادەم ھەرگىز يالغۇز قالمايدۇ»');
    expect(text).toContain('20 مىنۇت');
    expect(tokens(text)).toEqual(tokens(textOf(ARTICLE)));
  });

  it('starts a paragraph at each dialogue turn and rejoins a known split word', () => {
    const result = run(STORY, 'prose');
    expect(result.text).toBe(STORY_EXPECTED);
    // The dash that opens a turn is never taken for a word-break hyphen.
    expect(result.text.match(/^— /gm)).toHaveLength(3);
  });

  it('leaves an uncertain split for review instead of guessing', () => {
    const result = run(STORY, 'prose');
    const split = result.review.filter((r) => r.kind === 'split-word');
    expect(split).toHaveLength(1);
    expect(split[0].text).toContain('ئاتا-');
    const brk = result.breaks.find((b) => b.id === split[0].breakId);
    expect(brk).toMatchObject({ hyphen: true, decision: 'line' });
  });

  it('does not rejoin a hyphen without a lexicon to confirm it', () => {
    const result = run(STORY, 'prose', { isWord: undefined });
    expect(result.text).toContain('مەك-\nتەپتە');
  });

  it('works from the text alone when there are no boxes', () => {
    const text = 'بىرىنچى قۇر داۋام\nقىلىدۇ ۋە تۈگەيدۇ.\n\n— سەن كىم؟\n— مەن.';
    const result = formatForReading({ text, mode: 'prose' });
    expect(result.geometry).toBe(false);
    expect(result.text).toBe('بىرىنچى قۇر داۋام قىلىدۇ ۋە تۈگەيدۇ.\n\n— سەن كىم؟\n\n— مەن.');
  });

  it('keeps list items and isolated marks on their own lines, in place', () => {
    const text = 'تۆۋەندىكىلەر:\n1. ئالما\n2. ئۈزۈم\n* * *\nئاخىرقى قۇر بۇ يەردە\nداۋاملىشىدۇ.\n12';
    const result = formatForReading({ text, mode: 'prose' });
    expect(result.text).toBe('تۆۋەندىكىلەر:\n\n1. ئالما\n\n2. ئۈزۈم\n* * *\nئاخىرقى قۇر بۇ يەردە داۋاملىشىدۇ.\n12');
    expect(result.review.filter((r) => r.kind === 'isolated').map((r) => r.text)).toEqual(['* * *', '12']);
  });

  it('knows the circled numbers of notes as the start of an item', () => {
    const text = '① ئالما بىلەن\nئۈزۈم\n②نەشپۈت';
    expect(formatForReading({ text, mode: 'prose' }).text).toBe('① ئالما بىلەن ئۈزۈم\n\n②نەشپۈت');
  });

  it('collapses repeated spaces and blank lines', () => {
    const text = 'بىر  ئىككى   ئۈچ\n\n\n\nتۆت    بەش';
    expect(formatForReading({ text, mode: 'prose' }).text).toBe('بىر ئىككى ئۈچ\n\nتۆت بەش');
  });

  it('treats a soft hyphen as a split even without a lexicon', () => {
    expect(splitWord('ئوقۇ­', 'غۇچى')).toBe(true);
    expect(formatForReading({ text: 'بىر ئوقۇ­\nغۇچى كەلدى', mode: 'prose' }).text).toBe('بىر ئوقۇغۇچى كەلدى');
  });
});

describe('poem', () => {
  it('keeps verse lines and finds the stanza break from the gap', () => {
    expect(run(POEM, 'poem').text).toBe(POEM_EXPECTED);
  });

  it('keeps blank-line stanzas in text without boxes', () => {
    const text = 'بىر\nئىككى\n\n\n\nئۈچ\nتۆت';
    expect(formatForReading({ text, mode: 'poem' }).text).toBe('بىر\nئىككى\n\nئۈچ\nتۆت');
  });
});

describe('auto', () => {
  it('formats a wrapped article as prose', () => {
    expect(run(ARTICLE, 'auto').text).toBe(ARTICLE_EXPECTED);
  });

  it('formats a story as prose, dialogue turns and all', () => {
    expect(run(STORY, 'auto').text).toBe(STORY_EXPECTED);
  });

  it('recognises verse and does not turn it into prose', () => {
    expect(run(POEM, 'auto').text).toBe(POEM_EXPECTED);
  });

  it('keeps ragged, unpunctuated verse as verse', () => {
    expect(run(RAGGED_POEM, 'auto').text).toBe(textOf(RAGGED_POEM));
  });

  it('reads clear RTL columns right column first, top to bottom', () => {
    const result = run(TWO_COLUMNS, 'auto');
    expect(result.columns).toBe(2);
    expect(result.text).toBe(TWO_COLUMNS_EXPECTED);
    expect(result.review.some((r) => r.kind === 'columns')).toBe(true);
    // Article mode uses the same reading order.
    expect(run(TWO_COLUMNS, 'prose').text).toBe(TWO_COLUMNS_EXPECTED);
  });

  it('leaves an ambiguous page exactly as it was', () => {
    const text = textOf(AMBIGUOUS);
    const result = run(AMBIGUOUS, 'auto');
    expect(result.text).toBe(text);
    expect(result.changed).toBe(false);
    expect(result.review.some((r) => r.kind === 'unsure-block')).toBe(true);
  });

  it('keeps the order of side-by-side couplets rather than reading them as columns', () => {
    const text = textOf(COUPLETS);
    const result = run(COUPLETS, 'auto');
    expect(result.columns).toBe(1);
    expect(result.text).toBe(text);
    expect(result.review.some((r) => r.kind === 'columns-unsure')).toBe(true);
  });

  it('changes nothing without boxes, and says why', () => {
    const text = 'بىرىنچى قۇر\nئىككىنچى قۇر\n\nئۈچىنچى قۇر';
    const result = formatForReading({ text, mode: 'auto' });
    expect(result.text).toBe(text);
    expect(result.review).toEqual([{ kind: 'no-layout' }]);
  });

  it('ignores boxes that no longer match the text line for line', () => {
    const text = `${textOf(ARTICLE)}\nقوشۇلغان قۇر`;
    expect(buildLines(text, ARTICLE).geometry).toBe(false);
    // Only the surplus space inside a line goes; every line break stays.
    expect(formatForReading({ text, ocrLines: ARTICLE, mode: 'auto' }).text).toBe(text.replace('بۇ  سۆز', 'بۇ سۆز'));
  });

  it('keeps the reader\'s corrections when pairing text with boxes', () => {
    const text = textOf(ARTICLE).replace('ماقالىدە', 'ماقالىسىدە');
    const result = formatForReading({ text, ocrLines: ARTICLE, mode: 'auto' });
    expect(result.geometry).toBe(true);
    expect(result.text).toContain('ماقالىسىدە');
  });
});

describe('overrides', () => {
  it('keeps a joined break, and joins a kept one', () => {
    const first = run(ARTICLE, 'prose');
    const joined = first.breaks.find((b) => b.decision === 'space');
    const kept = first.breaks.find((b) => b.decision === 'paragraph' && b.reason === 'short-line');

    const after = run(ARTICLE, 'prose', { overrides: { [joined.id]: 'keep', [kept.id]: 'join' } });
    const a = after.breaks.find((b) => b.id === joined.id);
    const b = after.breaks.find((x) => x.id === kept.id);
    expect(a).toMatchObject({ decision: 'line', overridden: true });
    expect(b).toMatchObject({ decision: 'space', overridden: true });
    expect(tokens(after.text)).toEqual(tokens(textOf(ARTICLE)));
  });

  it('cycles a hyphen break through split, one word, and hyphenated compound', () => {
    const base = run(STORY, 'prose');
    const brk = base.breaks.find((b) => b.hyphen && b.decision === 'line');
    const step1 = nextOverride(brk);
    expect(step1).toBe('join-word');
    const r1 = run(STORY, 'prose', { overrides: { [brk.id]: step1 } });
    expect(r1.text).toContain('ئاتائانىمىزغا');
    const b1 = r1.breaks.find((b) => b.id === brk.id);
    const r2 = run(STORY, 'prose', { overrides: { [brk.id]: nextOverride(b1) } });
    expect(r2.text).toContain('ئاتا-ئانىمىزغا');
    const b2 = r2.breaks.find((b) => b.id === brk.id);
    expect(nextOverride(b2)).toBe('keep');
  });

  it('marks the dropped hyphen so the preview can show it', () => {
    const result = run(STORY, 'prose');
    const piece = result.pieces.find((p) => p.type === 'line' && p.droppedHyphen);
    expect(piece.text.endsWith('مەك')).toBe(true);
    expect(piece.droppedHyphen).toBe('-');
  });

  it('assembles the text from its pieces', () => {
    const result = run(STORY, 'auto');
    const sep = { space: ' ', word: '', hyphen: '', line: '\n', paragraph: '\n\n' };
    expect(result.pieces.map((p) => (p.type === 'line' ? p.text : sep[p.decision])).join('')).toBe(result.text);
  });
});

/**
 * Real Tesseract output (text and line boxes) for two of the synthetic pages
 * above, rendered with the app's font and read by the app. It carries what a
 * hand-made fixture would not: a detached line-end hyphen, blank lines the
 * engine invented, lone RLM marks and underscores read from wide spaces.
 */
describe('real Tesseract output', () => {
  const load = (name) => JSON.parse(readFileSync(new URL(`./tesseract/${name}.json`, import.meta.url), 'utf8'));

  it('poem: ignores the blank line Tesseract put inside a stanza', () => {
    const { text, lines } = load('poem');
    expect(text).toContain('ياشىغان\n\nيبتەر');
    const expected = [
      lines.slice(0, 4).map((l) => l.text).join('\n'),
      lines.slice(4).map((l) => l.text).join('\n'),
    ].join('\n\n');
    expect(formatForReading({ text, ocrLines: lines, mode: 'poem' }).text).toBe(expected);
    expect(formatForReading({ text, ocrLines: lines, mode: 'auto' }).text).toBe(expected);
  });

  it('story: joins wrapped narration and rejoins the detached split word', () => {
    const { text, lines } = load('story');
    const isKnown = (w) => w === 'مەكتەپتە';
    const result = formatForReading({ text, ocrLines: lines, mode: 'prose', isWord: isKnown });
    const paragraphs = result.text.split('\n\n');
    expect(paragraphs).toHaveLength(4);
    expect(paragraphs[0]).toMatch(/بىر ئاز تۈرۈپ قالدى\..*تۈرۈپ سورىدى:$/);
    expect(paragraphs[1]).toContain('مەكتەپتە دەرس يوقمۇ؟');
    // The lone RLM marks become ordinary spaces; the underscores stay, flagged.
    expect(result.text).not.toMatch(/‏/);
    expect(result.text).toContain('ئىشىكنى _ ئېچىپ');
    expect(result.review.filter((r) => r.kind === 'stray-mark')).toHaveLength(3);
    expect(formatForReading({ text, ocrLines: lines, mode: 'auto', isWord: isKnown }).text).toBe(result.text);
  });

  it('story: without a word list the detached split stays for review', () => {
    const { text, lines } = load('story');
    const result = formatForReading({ text, ocrLines: lines, mode: 'prose' });
    expect(result.text).toContain('مەك -\nتەپتە');
    expect(result.review.some((r) => r.kind === 'split-word')).toBe(true);
  });
});
