import { describe, expect, it, vi } from 'vitest';
import UTIF from 'utif2';
import { isTiffFile, readTiff, tiffPages } from '../tiff';

vi.mock('../../preprocess/canvas', () => ({ toDataUrl: ({ width, height }, { type }) => `${type} ${width}x${height}` }));

/** One black pixel in the corner of a white picture. */
function picture(width, height) {
  const data = new Uint8Array(width * height * 4).fill(255);
  data.fill(0, 0, 3);
  return data;
}

const collect = async (buffer) => {
  const pages = [];
  for await (const page of tiffPages(buffer)) pages.push(page);
  return pages;
};

/**
 * A black-and-white scan of 16 x 2 dots on two pages, as archives keep them:
 * CCITT Group 4, every line white but for the first dot of the second line.
 */
function scan({ thumbnail = false } = {}) {
  const out = [];
  const u16 = (v) => out.push(v & 255, v >> 8);
  const u32 = (v) => { u16(v & 65535); u16(v >>> 16); };
  const page = (offset, last, subfile) => {
    // Vertical(0) for the white line; then horizontal: 0 white, 1 black, and vertical(0) to the end.
    // 1 | 001 00110101 010 | 1 | end of block 000000000001 000000000001
    const bits = '1001001101010101000000000001000000000001'.padEnd(48, '0');
    const strip = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
    const tags = [[254, 4, subfile], [256, 3, 16], [257, 3, 2], [258, 3, 1], [259, 3, 4], [262, 3, 0], [273, 4, 0], [277, 3, 1], [278, 3, 2], [279, 4, strip.length]];
    const size = 2 + tags.length * 12 + 4;
    u16(tags.length);
    for (const [tag, type, value] of tags) { u16(tag); u16(type); u32(1); u32(tag === 273 ? offset + size : value); }
    const next = offset + size + strip.length;
    u32(last ? 0 : next);
    out.push(...strip);
    return next;
  };
  out.push(0x49, 0x49); u16(42); u32(8);
  page(page(8, false, 0), true, thumbnail ? 1 : 2);
  return new Uint8Array(out).buffer;
}

describe('isTiffFile', () => {
  it('goes by the type, or by the name where the type is missing', () => {
    expect(isTiffFile({ type: 'image/tiff', name: 'x' })).toBe(true);
    expect(isTiffFile({ type: '', name: 'Kitab 12.TIF' })).toBe(true);
    expect(isTiffFile({ type: 'image/png', name: 'tiff.png' })).toBe(false);
    expect(isTiffFile(null)).toBe(false);
  });
});

describe('tiffPages', () => {
  it('unpacks a colour picture', async () => {
    const [page, ...rest] = await collect(UTIF.encodeImage(picture(5, 3), 5, 3));
    expect(rest).toHaveLength(0);
    expect(page).toMatchObject({ width: 5, height: 3, bilevel: false });
    expect([...page.data.subarray(0, 8)]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  });

  it('unpacks every page of a black-and-white scan', async () => {
    const pages = await collect(scan());
    expect(pages).toHaveLength(2);
    for (const page of pages) {
      expect(page).toMatchObject({ width: 16, height: 2, bilevel: true });
      const dark = Array.from({ length: 32 }, (_, i) => page.data[i * 4]).flatMap((v, i) => (v < 128 ? [i] : []));
      expect(dark).toEqual([16]);
    }
  });

  it('leaves out a small copy kept for previews', async () => {
    expect(await collect(scan({ thumbnail: true }))).toHaveLength(1);
  });
});

describe('readTiff', () => {
  const file = (buffer) => ({ name: 'scan.tif', arrayBuffer: async () => buffer });

  it('gives one picture a browser can show for each page', async () => {
    expect(await readTiff(file(scan()))).toEqual(['image/png 16x2', 'image/png 16x2']);
    expect(await readTiff(file(UTIF.encodeImage(picture(5, 3), 5, 3)))).toEqual(['image/jpeg 5x3']);
  });

  it('says so when there is nothing to read in it', async () => {
    await expect(readTiff(file(new ArrayBuffer(16)))).rejects.toThrow();
  });
});
