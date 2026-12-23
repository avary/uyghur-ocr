import { describe, it, expect } from 'vitest';
import { analyze } from '../analyze';
import { LINE_READER_PRESET, runPipeline, resolvePreset, upscaleFactor, PRESETS } from '../pipeline';
import { rotate } from '../ops';
import { toGrayArray } from '../raster';
import { addGradient, addSpeckle, makeFlat, makeTextPage } from './fixtures';

describe('analyze', () => {
  it('measures a clean page as low-noise and high-contrast', () => {
    const stats = analyze(makeTextPage({ width: 320, height: 260 }));
    expect(stats.noise).toBeLessThan(0.02);
    expect(stats.contrast).toBeGreaterThan(0.9);
    expect(stats.likelyInverted).toBe(false);
  });

  it('detects light-on-dark material', () => {
    const stats = analyze(makeTextPage({ width: 320, height: 260, inverted: true }));
    expect(stats.likelyInverted).toBe(true);
  });

  it('recovers the text line height it was built with', () => {
    const stats = analyze(makeTextPage({ width: 320, height: 300, lineHeight: 12, gap: 14 }));
    expect(stats.textHeight).toBe(12);
    expect(stats.lineCount).toBeGreaterThan(5);
  });

  it('reports elevated noise for a speckled page', () => {
    const clean = analyze(makeTextPage());
    const noisy = analyze(addSpeckle(makeTextPage(), 0.05));
    expect(clean.noise).toBeLessThan(0.001);
    expect(noisy.noise).toBeGreaterThan(0.02);
  });

  it('counts speckle inside strokes, not only on the paper', () => {
    // Light pinholes within heavy ink are just as damaging as dark specks on
    // paper, and are what a foreground-only noise metric misses.
    const heavy = makeTextPage({ width: 300, height: 240, lineHeight: 20, gap: 6 });
    expect(analyze(addSpeckle(heavy, 0.04)).noise).toBeGreaterThan(0.02);
  });

  it('measures illumination unevenness independently of global contrast', () => {
    const flat = analyze(makeTextPage({ width: 320, height: 260, ink: 90 }));
    const lit = analyze(addGradient(makeTextPage({ width: 320, height: 260, ink: 90 }), 0.5));
    expect(flat.illumination).toBeLessThan(0.02);
    expect(lit.illumination).toBeGreaterThan(0.15);
    // The point of the separate measure: global contrast stays high even as the
    // lighting becomes badly uneven, so it cannot make this call on its own.
    expect(lit.contrast).toBeGreaterThan(0.7);
  });

  it('reports no text bands for a blank image', () => {
    const stats = analyze(makeFlat(50, 50, 255));
    expect(stats.textHeight).toBe(0);
    expect(stats.lineCount).toBe(0);
  });
});

describe('letter height', () => {
  /** Lines of Uyghur-like type: a thin band at the baseline, with letters rising from it. */
  function type(size, { broken = false } = {}) {
    const page = makeFlat(size * 30, size * 14, 255);
    const dot = (x, y) => {
      const i = (y * page.width + x) * 4;
      page.data[i] = 20; page.data[i + 1] = 20; page.data[i + 2] = 20;
    };
    for (let line = 1; line < 7; line++) {
      const base = Math.round(line * size * 1.9);
      for (let x = size; x < size * 29; x++) {
        const inWord = x % (size * 3);
        if (inWord > size * 2.4) continue; // space between words
        for (let y = base - Math.ceil(size / 10); y <= base; y++) dot(x, y);
        if (inWord % size > size / 8) continue; // a letter's upright
        for (let y = base - Math.round(size * 0.7) + 1; y <= base; y++) if (!broken || (x + y) % 9) dot(x, y);
      }
    }
    return page;
  }

  it('measures the letters, not the dense band at the baseline', () => {
    // Measured on rows of ink, 32 px type came out 3–9 px tall.
    for (const size of [16, 24, 32, 48]) {
      const { textHeight } = analyze(type(size));
      expect(textHeight).toBeGreaterThanOrEqual(size * 0.6);
      expect(textHeight).toBeLessThanOrEqual(size * 0.85);
    }
  });

  it('enlarges small type only: enlarging ordinary type triples the errors', () => {
    const enlarged = (size) => runPipeline(type(size), { preset: 'document' }).steps.some((s) => s.startsWith('upscale'));
    expect(enlarged(12)).toBe(true);
    expect(enlarged(24)).toBe(false);
    expect(enlarged(32)).toBe(false);
  });
});

describe('resolvePreset', () => {
  it('routes a clean high-contrast page to the screenshot preset', () => {
    expect(resolvePreset(analyze(makeTextPage({ width: 320, height: 260 })))).toBe('screenshot');
  });

  it('routes a speckled capture to the photo preset', () => {
    expect(resolvePreset(analyze(addSpeckle(makeTextPage(), 0.06)))).toBe('photo');
  });

  it('routes an unevenly lit capture to the photo preset', () => {
    const lit = addGradient(makeTextPage({ width: 320, height: 260, ink: 90 }), 0.5);
    expect(resolvePreset(analyze(lit))).toBe('photo');
  });
});

describe('upscaleFactor', () => {
  it('leaves already-large text alone', () => {
    expect(upscaleFactor({ textHeight: 40, width: 1000, height: 800 })).toBe(1);
  });

  it('scales small text toward the target height', () => {
    const factor = upscaleFactor({ textHeight: 10, width: 400, height: 300 });
    expect(factor).toBeGreaterThan(2);
    expect(factor).toBeLessThanOrEqual(3);
  });

  it('never exceeds 3x however small the text', () => {
    expect(upscaleFactor({ textHeight: 2, width: 200, height: 150 })).toBeLessThanOrEqual(3);
  });

  it('backs off rather than blowing past the size ceiling', () => {
    // A wide image with small text: the ceiling binds before the target does.
    const factor = upscaleFactor({ textHeight: 8, width: 2400, height: 1000 }, 2600);
    expect(factor * 2400).toBeLessThanOrEqual(2600);
  });

  it('returns 1 when the text height could not be measured', () => {
    expect(upscaleFactor({ textHeight: 0, width: 100, height: 100 })).toBe(1);
  });
});

describe('runPipeline', () => {
  it('accepts every declared preset without throwing', () => {
    const page = makeTextPage({ width: 200, height: 160 });
    for (const preset of PRESETS) {
      expect(() => runPipeline(page, { preset })).not.toThrow();
    }
  });

  it('passes the image through untouched under the "none" preset', () => {
    const page = makeTextPage({ width: 120, height: 100 });
    const { image } = runPipeline(page, { preset: 'none' });
    expect(image.width).toBe(page.width);
    expect(Array.from(image.data)).toEqual(Array.from(page.data));
  });

  it('still applies manual adjustments under the "none" preset', () => {
    // "Off" means "skip the automatic stage", not "discard what the user asked
    // for" — the sliders are an explicit instruction.
    const page = makeFlat(20, 20, 100);
    const { image } = runPipeline(page, { preset: 'none', adjustments: { brightness: 150 } });
    expect(image.data[0]).toBe(150);
  });

  it('bakes manual rotation into the pixels handed to OCR', () => {
    // Regression guard: the sliders used to drive only a CSS preview filter, so
    // a user who rotated a sideways photo still sent the sideways original.
    const page = makeTextPage({ width: 200, height: 120 });
    const { image } = runPipeline(page, { preset: 'none', adjustments: { rotation: 90 } });
    expect(image.width).toBe(120);
    expect(image.height).toBe(200);
  });

  it('produces a black-and-white image when asked to', () => {
    const { image } = runPipeline(makeTextPage({ width: 300, height: 240 }), { preset: 'document', binarize: true });
    const values = new Set(toGrayArray(image));
    expect([...values].every((v) => v === 0 || v === 255)).toBe(true);
  });

  it('keeps the grey edges of letters on scans and photos', () => {
    // Black and white made five times as many wrong words on faded pages.
    for (const preset of ['document', 'photo']) {
      const { steps } = runPipeline(makeTextPage({ width: 300, height: 240, ink: 150, paper: 220 }), { preset });
      expect(steps.some((s) => s.startsWith('binarize'))).toBe(false);
    }
  });

  it('removes a shadow: ink black and paper white on both sides of it', () => {
    const page = makeTextPage({ width: 400, height: 300, margin: 30 });
    for (let y = 0; y < 300; y++) {
      for (let x = 0; x < 200; x++) {
        for (let c = 0; c < 3; c++) page.data[(y * 400 + x) * 4 + c] *= 0.45;
      }
    }
    const { image, steps } = runPipeline(page, { preset: 'auto', upscale: false, deskew: false });
    expect(steps.some((s) => s.startsWith('even out the light'))).toBe(true);
    const pad = (image.width - 400) / 2;
    const at = (x, y) => image.data[((y + pad) * image.width + x + pad) * 4];
    for (const x of [60, 190, 210, 340]) {
      expect(at(x, 34)).toBeLessThan(60); // in the first bar
      expect(at(x, 43)).toBeGreaterThan(230); // between bars
    }
  });

  it('does not take a page half in shadow for light-on-dark', () => {
    const lit = addGradient(makeTextPage({ width: 320, height: 260 }), 0.8);
    expect(runPipeline(lit).steps.some((s) => s.startsWith('invert'))).toBe(false);
  });

  it('thresholds a page with a dark panel of pale text, region by region', () => {
    const page = makeTextPage({ width: 600, height: 600, lineHeight: 3, gap: 14, paper: 245 });
    for (let y = 0; y < 300; y++) {
      for (let x = 0; x < 600; x++) {
        const p = (y * 600 + x) * 4;
        const v = page.data[p] < 128 ? 240 : 90;
        page.data[p] = v; page.data[p + 1] = v; page.data[p + 2] = v;
      }
    }
    expect(runPipeline(page).steps.some((s) => s.startsWith('binarize'))).toBe(true);
  });

  it('does not binarise screenshots', () => {
    const { steps } = runPipeline(makeTextPage({ width: 300, height: 240 }), { preset: 'screenshot' });
    expect(steps.some((s) => s.startsWith('binarize'))).toBe(false);
  });

  it('corrects skew and reports the angle', () => {
    const skewed = rotate(makeTextPage({ width: 320, height: 260, lineHeight: 6, gap: 12 }), 4);
    const { skewAngle, steps } = runPipeline(skewed, { preset: 'document' });
    expect(Math.abs(skewAngle - 4)).toBeLessThan(0.5);
    expect(steps.some((s) => s.startsWith('deskew'))).toBe(true);
  });

  it('inverts light-on-dark input before thresholding', () => {
    const dark = makeTextPage({ width: 300, height: 240, inverted: true });
    const { steps } = runPipeline(dark, { preset: 'document' });
    expect(steps.some((s) => s.startsWith('invert'))).toBe(true);
  });

  it('despeckles only when the noise estimate warrants it', () => {
    const clean = runPipeline(makeTextPage({ width: 300, height: 240 }), { preset: 'document' });
    const noisy = runPipeline(addSpeckle(makeTextPage({ width: 300, height: 240 }), 0.06), { preset: 'document' });
    expect(clean.steps.some((s) => s.startsWith('despeckle'))).toBe(false);
    expect(noisy.steps.some((s) => s.startsWith('despeckle'))).toBe(true);
  });

  it('honours explicit overrides over the preset default', () => {
    const page = makeTextPage({ width: 300, height: 240 });
    const forced = runPipeline(page, { preset: 'screenshot', binarize: true });
    expect(forced.steps.some((s) => s.startsWith('binarize'))).toBe(true);

    const suppressed = runPipeline(page, { preset: 'document', deskew: false });
    expect(suppressed.steps.some((s) => s.startsWith('deskew'))).toBe(false);
  });

  it('adds a quiet border for layout analysis', () => {
    const page = makeTextPage({ width: 200, height: 160 });
    const { image, steps } = runPipeline(page, { preset: 'document', upscale: false });
    expect(steps.some((s) => s.startsWith('pad'))).toBe(true);
    expect(image.width).toBeGreaterThan(page.width);
  });

  it('keeps the output within the size ceiling', () => {
    const page = makeTextPage({ width: 400, height: 300, lineHeight: 4, gap: 6 });
    const { image } = runPipeline(page, { preset: 'document', maxEdge: 500 });
    expect(Math.max(image.width, image.height)).toBeLessThanOrEqual(500);
  });

  it('records the resolved preset when asked to decide for itself', () => {
    const { preset, steps } = runPipeline(makeTextPage({ width: 320, height: 260 }), { preset: 'auto' });
    expect(PRESETS).toContain(preset);
    expect(steps[0]).toContain('auto-detected');
  });

  it('never mutates the caller\'s raster', () => {
    const page = makeTextPage({ width: 200, height: 160 });
    const before = Array.from(page.data);
    runPipeline(page, { preset: 'document', adjustments: { brightness: 130, rotation: 5 } });
    expect(Array.from(page.data)).toEqual(before);
  });
});

describe('preparing a page for the line reader', () => {
  const page = () => addSpeckle(addGradient(makeTextPage({ width: 320, height: 260, ink: 90 }), 0.5), 0.03);

  it('changes nothing: the reader was taught on pictures as they come', () => {
    const image = page();
    const result = runPipeline(image, { preset: LINE_READER_PRESET });
    expect(result).toMatchObject({ steps: [], skewAngle: 0, preset: LINE_READER_PRESET });
    expect([result.image.width, result.image.height]).toEqual([320, 260]);
    expect(result.image.data).toEqual(image.data);
  });

  it('keeps to the size limit, and to what was set by hand', () => {
    const { image, steps } = runPipeline(page(), { preset: LINE_READER_PRESET, maxEdge: 160, adjustments: { rotation: 90, contrast: 120 } });
    expect([image.width, image.height]).toEqual([130, 160]);
    expect(steps).toHaveLength(3);
    expect(steps.at(-1)).toBe('downscale to 160px max edge');
  });

  it('is not offered as a clean-up preset', () => {
    expect(PRESETS).not.toContain(LINE_READER_PRESET);
  });
});
