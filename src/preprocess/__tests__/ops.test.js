import { describe, it, expect } from 'vitest';
import {
  binarizeGlobal,
  binarizeSauvola,
  lightTextTiles,
  brightnessContrast,
  grayscale,
  invert,
  medianFilter,
  otsuThreshold,
  pad,
  resize,
  rotate,
  flattenBackground,
  stretchContrast,
  paleTextShare,
} from '../ops';
import { createRaster, rasterFromGray, toGrayArray } from '../raster';
import { addGradient, addSpeckle, getPixel, makeBimodal, makeFlat, makeTextPage } from './fixtures';

describe('raster', () => {
  it('rejects buffers that do not match the dimensions', () => {
    expect(() => createRaster(2, 2, new Uint8ClampedArray(4))).toThrow(/expected 16 bytes/);
  });

  it('allocates opaque pixels by default', () => {
    const img = createRaster(2, 2);
    expect(img.data[3]).toBe(255);
    expect(img.data[7]).toBe(255);
  });
});

describe('grayscale', () => {
  it('collapses channels to a single luminance value', () => {
    const img = createRaster(1, 1, [255, 0, 0, 255]);
    const out = grayscale(img);
    // Rec.601 red weight.
    expect(out.data[0]).toBe(76);
    expect(out.data[0]).toBe(out.data[1]);
    expect(out.data[1]).toBe(out.data[2]);
  });

  it('leaves an already-grey image unchanged', () => {
    const img = makeFlat(4, 4, 128);
    expect(Array.from(grayscale(img).data)).toEqual(Array.from(img.data));
  });

  it('does not mutate its input', () => {
    const img = createRaster(1, 1, [255, 0, 0, 255]);
    grayscale(img);
    expect(img.data[0]).toBe(255);
  });
});

describe('brightnessContrast', () => {
  it('is a no-op at 100/100', () => {
    const img = makeBimodal(8, 8);
    expect(Array.from(brightnessContrast(img).data)).toEqual(Array.from(img.data));
  });

  it('scales linearly with brightness', () => {
    const img = makeFlat(2, 2, 100);
    expect(getPixel(brightnessContrast(img, { brightness: 150 }), 0, 0)).toBe(150);
    expect(getPixel(brightnessContrast(img, { brightness: 50 }), 0, 0)).toBe(50);
  });

  it('pivots contrast around mid-grey, matching the CSS filter', () => {
    // 128 is (near) the pivot, so contrast should barely move it...
    const mid = makeFlat(2, 2, 128);
    expect(getPixel(brightnessContrast(mid, { contrast: 200 }), 0, 0)).toBeCloseTo(128, -1);
    // ...while values away from the pivot are pushed toward the extremes.
    const dark = makeFlat(2, 2, 80);
    expect(getPixel(brightnessContrast(dark, { contrast: 200 }), 0, 0)).toBeLessThan(80);
  });

  it('clamps rather than wrapping', () => {
    const img = makeFlat(2, 2, 250);
    expect(getPixel(brightnessContrast(img, { brightness: 200 }), 0, 0)).toBe(255);
  });
});

describe('otsuThreshold', () => {
  it('separates the two modes of a bimodal image', () => {
    // With only two intensities present, every threshold in [dark, light) is
    // equally optimal and the implementation returns the lowest such value.
    // What matters is that binarising at it splits the image correctly.
    const img = makeBimodal(40, 40, 40, 210);
    const t = otsuThreshold(img);
    expect(t).toBeGreaterThanOrEqual(40);
    expect(t).toBeLessThan(210);

    const binary = binarizeGlobal(img, t);
    expect(getPixel(binary, 5, 20)).toBe(0);
    expect(getPixel(binary, 35, 20)).toBe(255);
  });

  it('separates text from background on a synthetic page', () => {
    const t = otsuThreshold(makeTextPage());
    const binary = binarizeGlobal(makeTextPage(), t);
    // Margin is background, the first bar is ink.
    expect(getPixel(binary, 5, 5)).toBe(255);
    expect(getPixel(binary, 120, 22)).toBe(0);
  });
});

describe('binarizeSauvola', () => {
  it('produces only pure black and white', () => {
    const out = binarizeSauvola(makeTextPage());
    const values = new Set(toGrayArray(out));
    expect([...values].every((v) => v === 0 || v === 255)).toBe(true);
  });

  it('recovers text under an illumination gradient that defeats a global threshold', () => {
    // Mid-tone ink under a strong side-light: the shadowed paper ends up darker
    // than the lit ink, so no single global threshold can be correct on both
    // halves of the page. This is the everyday case for a phone photo of a book.
    const page = addGradient(makeTextPage({ width: 300, height: 200, ink: 90 }), 0.5);

    const global = binarizeGlobal(page);
    const local = binarizeSauvola(page, { window: 31, k: 0.2 });

    // Sample a gutter (between bars) and a bar, on each side.
    const shadowGutter = [25, 34];
    const litBar = [260, 22];
    const at = (img, [x, y]) => getPixel(img, x, y);

    // Whatever threshold Otsu picks, the global result gets one of these wrong:
    // either the shadowed gutter turns to ink or the lit bar disappears.
    const globalCorrect = at(global, shadowGutter) === 255 && at(global, litBar) === 0;
    expect(globalCorrect).toBe(false);

    // Sauvola resolves both, because each pixel is judged against its neighbours.
    expect(at(local, shadowGutter)).toBe(255);
    expect(at(local, litBar)).toBe(0);
  });
});

describe('invert', () => {
  it('is its own inverse', () => {
    const img = makeBimodal(8, 8);
    expect(Array.from(invert(invert(img)).data)).toEqual(Array.from(img.data));
  });

  it('preserves alpha', () => {
    const img = createRaster(1, 1, [10, 20, 30, 128]);
    expect(invert(img).data[3]).toBe(128);
  });
});

describe('medianFilter', () => {
  it('removes isolated speckle', () => {
    const clean = makeTextPage();
    const noisy = addSpeckle(clean, 0.03);
    const filtered = medianFilter(noisy, 1);

    const countMismatches = (img) => {
      let n = 0;
      const a = toGrayArray(clean);
      const b = toGrayArray(img);
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
      return n;
    };
    expect(countMismatches(filtered)).toBeLessThan(countMismatches(noisy) / 2);
  });

  it('preserves a dot large enough to be a real diacritic', () => {
    // Uyghur letters differ only by their dots, so this is the property that
    // matters most when despeckling Arabic-script material.
    const gray = new Uint8ClampedArray(21 * 21).fill(255);
    const set = (x, y) => { gray[y * 21 + x] = 0; };
    for (let y = 9; y <= 11; y++) for (let x = 9; x <= 11; x++) set(x, y);
    const out = medianFilter(rasterFromGray(21, 21, gray), 1);
    expect(getPixel(out, 10, 10)).toBe(0);
  });
});

describe('resize', () => {
  it('returns the requested dimensions', () => {
    const out = resize(makeTextPage(), 120, 100);
    expect(out.width).toBe(120);
    expect(out.height).toBe(100);
  });

  it('round-trips a flat field without drift', () => {
    const out = resize(makeFlat(10, 10, 200), 30, 30);
    expect(getPixel(out, 15, 15)).toBe(200);
    expect(getPixel(out, 0, 0)).toBe(200);
  });

  it('short-circuits when the size is unchanged', () => {
    const img = makeTextPage();
    const out = resize(img, img.width, img.height);
    expect(Array.from(out.data)).toEqual(Array.from(img.data));
    expect(out.data).not.toBe(img.data);
  });
});

describe('pad', () => {
  it('grows the canvas on all four sides', () => {
    const out = pad(makeFlat(10, 10, 0), 5);
    expect(out.width).toBe(20);
    expect(out.height).toBe(20);
  });

  it('fills the border with the given colour and keeps the original centred', () => {
    const out = pad(makeFlat(10, 10, 0), 5);
    expect(getPixel(out, 0, 0)).toBe(255);
    expect(getPixel(out, 10, 10)).toBe(0);
  });
});

describe('rotate', () => {
  it('is a no-op at 0 and 360 degrees', () => {
    const img = makeTextPage();
    expect(Array.from(rotate(img, 0).data)).toEqual(Array.from(img.data));
    expect(rotate(img, 360).width).toBe(img.width);
  });

  it('swaps the axes at 90 degrees', () => {
    const out = rotate(makeFlat(40, 20, 100), 90);
    expect(out.width).toBe(20);
    expect(out.height).toBe(40);
  });

  it('expands the canvas so no content is clipped', () => {
    const out = rotate(makeFlat(100, 100, 0), 45);
    expect(out.width).toBeGreaterThan(100);
    // Corners fall outside the source and take the background fill.
    expect(getPixel(out, 1, 1)).toBe(255);
    // The centre still holds original content.
    expect(getPixel(out, Math.floor(out.width / 2), Math.floor(out.height / 2))).toBe(0);
  });
});

/**
 * A photographed coloured page: pale strokes on a mid-tone ground, next to a
 * bright area (paper, a hand, the window behind) — the case that used to come
 * out blank, because the page as a whole is not "mostly dark".
 */
function paleTextOnColouredPage() {
  const width = 200;
  const height = 120;
  const gray = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = x < 60 ? 235 : 120; // bright surround | mid-tone page
      // Thin pale strokes, every 12 px, on the page only.
      if (x >= 70 && x < 190 && y % 12 < 3 && (x % 9) < 6) v = 175;
      gray[y * width + x] = v;
    }
  }
  return rasterFromGray(width, height, gray);
}

describe('flattenBackground', () => {
  it('makes shaded paper white and keeps the ink dark', () => {
    const page = addGradient(makeTextPage({ width: 400, height: 300, margin: 30, lineHeight: 5, gap: 14 }), 0.6);
    const out = toGrayArray(flattenBackground(page));
    for (const x of [35, 200, 365]) {
      expect(out[45 * 400 + x]).toBeGreaterThan(240); // between lines
      expect(out[32 * 400 + x]).toBeLessThan(30); // in a line
    }
  });

  it('leaves no dark rim along the hard edge of a shadow', () => {
    const page = makeFlat(400, 300, 240);
    for (let y = 0; y < 300; y++) for (let x = 200; x < 400; x++) for (let c = 0; c < 3; c++) page.data[(y * 400 + x) * 4 + c] = 100;
    const out = toGrayArray(flattenBackground(page));
    const dark = [...out.subarray(150 * 400, 151 * 400)].filter((v) => v < 200).length;
    expect(dark).toBeLessThan(6);
  });

  it('does not brighten a dark table to paper white', () => {
    const page = makeFlat(400, 300, 20);
    for (let y = 0; y < 300; y++) for (let x = 0; x < 200; x++) for (let c = 0; c < 3; c++) page.data[(y * 400 + x) * 4 + c] = 240;
    expect(toGrayArray(flattenBackground(page))[150 * 400 + 350]).toBeLessThan(90);
  });
});

describe('stretchContrast', () => {
  it('turns faded ink black and grey paper white, and keeps the greys between in order', () => {
    const page = makeTextPage({ width: 200, height: 150, ink: 150, paper: 210 });
    page.data[0] = 180; page.data[1] = 180; page.data[2] = 180; // the edge of a letter
    const out = toGrayArray(stretchContrast(page));
    expect(out[24 * 200 + 100]).toBeLessThan(5);
    expect(out[5 * 200 + 100]).toBe(255);
    expect(out[0]).toBeGreaterThan(80);
    expect(out[0]).toBeLessThan(200);
  });

  it('leaves an empty page alone', () => {
    expect(toGrayArray(stretchContrast(makeFlat(50, 50, 200)))[0]).toBe(200);
  });
});

describe('paleTextShare', () => {
  it('sees a dark panel with pale text, and none on ordinary or shaded pages', () => {
    const page = makeTextPage({ width: 600, height: 600, lineHeight: 3, gap: 14 });
    expect(paleTextShare(page)).toBe(0);
    expect(paleTextShare(flattenBackground(addGradient(page, 0.6)))).toBe(0);
    expect(paleTextShare(makeTextPage({ width: 600, height: 600, lineHeight: 3, gap: 14, inverted: true, ink: 80 }))).toBeGreaterThan(0.1);
  });
});

describe('binarizeSauvola polarity', () => {
  const strokeInk = (img) => {
    const out = toGrayArray(img);
    let ink = 0;
    let strokes = 0;
    for (let y = 0; y < img.height; y++) {
      for (let x = 70; x < 190; x++) {
        if (y % 12 < 3 && x % 9 < 6) {
          strokes++;
          if (out[y * img.width + x] === 0) ink++;
        }
      }
    }
    return ink / strokes;
  };

  it('loses pale strokes with the default dark-ink assumption', () => {
    expect(strokeInk(binarizeSauvola(paleTextOnColouredPage(), { window: 25, k: 0.25 }))).toBeLessThan(0.1);
  });

  it('keeps them as black ink on white with polarity auto', () => {
    const img = binarizeSauvola(paleTextOnColouredPage(), { window: 25, k: 0.25, polarity: 'auto' });
    expect(strokeInk(img)).toBeGreaterThan(0.9);
    // The ground between strokes stays white.
    expect(toGrayArray(img)[6 * img.width + 120]).toBe(255);
  });

  it('leaves ordinary dark text unchanged', () => {
    const page = makeTextPage();
    const a = toGrayArray(binarizeSauvola(page, { window: 25, k: 0.2 }));
    const b = toGrayArray(binarizeSauvola(page, { window: 25, k: 0.2, polarity: 'auto' }));
    expect(b).toEqual(a);
  });
});

describe('lightTextTiles', () => {
  it('marks tiles of light ink and not tiles of dark ink or blank ground', () => {
    const img = paleTextOnColouredPage();
    const { tiles, cols, size } = lightTextTiles(toGrayArray(img), img.width, img.height, 25);
    const at = (x, y) => tiles[Math.floor(y / size) * cols + Math.floor(x / size)];
    expect(at(120, 30)).toBe(1);
    expect(at(20, 30)).toBe(0);
    const dark = makeTextPage();
    expect(lightTextTiles(toGrayArray(dark), dark.width, dark.height, 25).tiles.some(Boolean)).toBe(false);
  });
});
