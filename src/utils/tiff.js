/**
 * TIFF files. Scanners and archives use them, but browsers cannot show them
 * (Safari can), so each picture in the file is turned into one they can.
 *
 * The decoder is only downloaded when somebody opens such a file.
 */
import { toDataUrl } from '../preprocess/canvas';

/** Tags of a picture in the file (TIFF 6.0, section 8 and Technical Note 1). */
const SUBFILE = 't254';
const BITS = 't258';

/** A smaller copy of another picture, or a mask: not a page. */
const NOT_A_PAGE = 1 | 4;

export function isTiffFile(file) {
  return /^image\/tiff?$/i.test(file?.type ?? '') || /\.tiff?$/i.test(file?.name ?? '');
}

/**
 * The pages of a TIFF file, one at a time, so that only one is ever held unpacked.
 * @param {ArrayBuffer} buffer
 * @returns {AsyncGenerator<{data: Uint8ClampedArray, width: number, height: number, bilevel: boolean}>}
 */
export async function* tiffPages(buffer) {
  const { default: UTIF } = await import('utif2');
  for (const picture of UTIF.decode(buffer)) {
    if (picture[SUBFILE]?.[0] & NOT_A_PAGE) continue;
    UTIF.decodeImage(buffer, picture);
    const { width, height } = picture;
    if (!width || !height || !picture.data?.length) continue;
    const rgba = UTIF.toRGBA8(picture);
    yield { data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height, bilevel: (picture[BITS]?.[0] ?? 1) === 1 };
  }
}

/**
 * @param {Blob} file
 * @returns {Promise<string[]>}  a data URL for each page
 */
export async function readTiff(file) {
  const pages = [];
  for await (const page of tiffPages(await file.arrayBuffer())) {
    // Black and white is smallest, and exact, as PNG; a photograph is not.
    pages.push(toDataUrl(page, page.bilevel ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.92 }));
  }
  if (!pages.length) throw new Error(`Could not read ${file.name}.`);
  return pages;
}
