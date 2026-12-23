/**
 * Opening a page the right way up.
 *
 * On a page photographed or scanned sideways the lines stand on end. One that is
 * upside down looks like any other to the finder, but not to the reader: its
 * confidence drops from over 90% to about 20%. So a line or two read for a try
 * settle which way is up.
 */
import { readTurned, turnBox } from './boxes';
import { withLargeLetters } from './large';
import { confidenceOf, cutLine, cutPage } from './reader';

/** An upright line is read with at least this confidence, except for a very poor one. */
const SURE = 0.6;

/** ... and this much better than the same line the wrong way up. */
const CLEARLY = 0.2;

/** Lines to read for a try. */
const TRIES = 3;

/** A box this many times longer than high is a line; a short word may well be higher than long. */
const LINE = 2.5;

const length = (box) => Math.max(box.width, box.height);
const isLine = (box) => length(box) >= LINE * Math.min(box.width, box.height);

/**
 * Find the lines of a picture, turn it upright if need be, and cut them out.
 *
 * @param {ReturnType<typeof import('./reader').createReader>} reader
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image  RGBA
 * @returns {Promise<ReturnType<typeof cutPage> & {found: Array, turn: number, width: number, height: number}>}
 *   turn: how many quarters the picture was turned clockwise, and then its size;
 *   found: the lines that have been read already
 */
export async function openPage(reader, image) {
  const boxes = await withLargeLetters(reader, image, await reader.find(image));
  const lines = boxes.filter(isLine).sort((a, b) => length(b) - length(a));
  const onEnd = lines.reduce((sum, box) => sum + (box.height > box.width ? 1 : -1) * length(box), 0) > 0;

  const page = { ...cutPage(image, boxes), found: [], turn: 0, width: image.width, height: image.height };
  if (!onEnd && page.cuts.length) {
    // The usual case costs nothing: this line has to be read anyway.
    const longest = page.cuts.reduce((best, cut, i) => (cut.width > page.cuts[best].width ? i : best), 0);
    page.found[longest] = await reader.read(page.cuts[longest]);
    if (confidenceOf(page.found[longest].words) >= SURE) return page;
  }
  if (!lines.length) return page;

  const sure = async (quarters) => {
    const words = [];
    for (const box of lines.slice(0, TRIES)) words.push(...(await reader.read(cutLine(image, readTurned(box, quarters)))).words);
    return confidenceOf(words);
  };
  const ways = onEnd ? [1, 3] : [2, 0];
  const [one, other] = [await sure(ways[0]), await sure(ways[1])];
  const turn = one > other ? ways[0] : ways[1];
  if (!turn || Math.max(one, other) < SURE || Math.abs(one - other) < CLEARLY) return page;

  const turned = turnPicture(image, turn);
  return { ...cutPage(turned, boxes.map((box) => turnBox(box, image, turn))), found: [], turn, width: turned.width, height: turned.height };
}

/** The picture turned clockwise by 1, 2 or 3 quarters. */
export function turnPicture({ data, width, height }, quarters) {
  const from = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const to = new Uint32Array(width * height);
  const [w, h] = quarters % 2 ? [height, width] : [width, height];
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++, at++) {
      const place = quarters === 1 ? x * w + (w - 1 - y) : quarters === 2 ? to.length - 1 - at : (h - 1 - x) * w + y;
      to[place] = from[at];
    }
  }
  return { data: new Uint8ClampedArray(to.buffer), width: w, height: h };
}
