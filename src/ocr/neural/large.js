/**
 * Letters as large as the picture.
 *
 * Of a word that fills a photo the finder sees a stroke here and a dot there: it
 * learned with letters of ordinary size. So it looks once more, from far away,
 * and only for large lines. From there a paragraph looks like one thick line,
 * too. What the reader makes of the line, and of the pieces, settles which it is.
 */
import { isInside } from './boxes';
import { confidenceOf, cutLine } from './reader';

/** A line read with less confidence than this is none: from far away even a newspaper has some. */
const PLAUSIBLE = 0.3;

/** Letters read more surely than this speak for a reading, the others against it. */
const EVEN = 0.6;

/** Boxes that differ by less than this share are the same line. */
const SAME = 0.25;

const isSame = (a, b) => Math.abs(a.width / b.width - 1) < SAME && Math.abs(a.height / b.height - 1) < SAME;

/** What a reading is worth: many sure letters, and few doubtful ones. */
export const worth = (words) => (confidenceOf(words) - EVEN) * words.reduce((sum, word) => sum + word.text.length, 0);

/**
 * @param {ReturnType<typeof import('./reader').createReader>} reader
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image  RGBA
 * @param {import('./boxes').TiltedBox[]} boxes  as the finder saw them from near
 * @returns {Promise<import('./boxes').TiltedBox[]>}  with large lines in place of their pieces, from top to bottom
 */
export async function withLargeLetters(reader, image, boxes) {
  const read = async (box) => (await reader.read(cutLine(image, box))).words;
  let all = boxes;
  for (const line of await reader.findLarge(image, !boxes.length)) {
    const pieces = all.filter((box) => isInside(line, box.cx, box.cy) || isInside(box, line.cx, line.cy));
    if (pieces.length === 1 && isSame(pieces[0], line)) continue;
    const words = await read(line);
    if (confidenceOf(words) < PLAUSIBLE) continue;
    const others = [];
    for (const piece of pieces) others.push(...await read(piece));
    if (!others.length || worth(words) > worth(others)) all = [...all.filter((box) => !pieces.includes(box)), line];
  }
  return all === boxes ? boxes : all.sort((a, b) => a.cy - b.cy);
}
