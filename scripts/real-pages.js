/**
 * Reading and checking the app's "Training data (.zip)" before its lines join
 * the real-page dataset. Used by scripts/add-real-pages.mjs.
 */

import { inflateRawSync } from 'node:zlib';

/** The letters of Uyghur in Arabic script. */
const UYGHUR = new Set('ابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيەئ');

/** Look-alikes from other keyboards, and the Uyghur letter that is meant. */
const LOOKALIKES = {
  'ه': 'ھ or ە', 'ة': 'ە', 'ہ': 'ھ', 'ی': 'ى or ي', 'ک': 'ك', 'ێ': 'ې', 'ؤ': 'ۇ', 'أ': 'ئا', 'إ': 'ئى', 'آ': 'ئا', 'ـ': '(stretching mark: leave it out)',
};

/**
 * @param {Buffer} buffer
 * @returns {Map<string, Buffer>} file name → contents
 */
export function readZip(buffer) {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('This is not a ZIP file.');
  const files = new Map();
  let at = buffer.readUInt32LE(end + 16);
  for (let n = buffer.readUInt16LE(end + 10); n > 0; n -= 1) {
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(start, start + size);
    if (!name.endsWith('/')) files.set(name, method === 8 ? inflateRawSync(raw) : raw);
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return files;
}

/**
 * The line images with their text, in page order.
 *
 * @param {Map<string, Buffer>} files
 * @returns {Array<{name: string, image: Buffer, width: number, height: number, text: string}>}
 */
export function linesOf(files) {
  const lines = [];
  for (const [path, data] of files) {
    // Only plain names, so a ZIP can never write outside the dataset folder.
    const match = /(?:^|\/)([\w-]+)\.gt\.txt$/.exec(path);
    const image = match && files.get(path.replace(/\.gt\.txt$/, '.png'));
    if (!image || image.length < 24 || image.toString('latin1', 1, 4) !== 'PNG') continue;
    lines.push({
      name: match[1],
      image,
      width: image.readUInt32BE(16),
      height: image.readUInt32BE(20),
      text: data.toString('utf8').normalize('NFC').replace(/\s+/g, ' ').trim(),
    });
  }
  return lines.sort((a, b) => (a.name < b.name ? -1 : 1));
}

/**
 * Problems a person should look at. `error` lines are left out of the dataset;
 * `check` lines go in, but are listed for a second look.
 *
 * @param {ReturnType<typeof linesOf>} lines
 * @returns {Array<{name: string, level: 'error' | 'check', message: string}>}
 */
export function checkLines(lines) {
  const problems = [];
  const add = (line, level, message) => problems.push({ name: line.name, level, message });
  // Letters per unit of line shape: a text that belongs to another line, or is
  // only half there, stands out from the rest of the book.
  const density = (line) => line.text.length / (line.width / line.height);
  const sorted = lines.filter((l) => l.text.length > 5).map(density).sort((a, b) => a - b);
  const typical = sorted[sorted.length >> 1];

  for (const line of lines) {
    if (!line.text) { add(line, 'error', 'no text'); continue; }
    if (line.height < 12) { add(line, 'error', `only ${line.height} pixels high`); continue; }
    if (line.text.includes('\uFFFD')) { add(line, 'error', 'damaged characters'); continue; }

    const letters = [...new Set(line.text.match(/\p{Script=Arabic}/gu) ?? [])].filter((c) => /\p{L}/u.test(c));
    const foreign = letters.filter((c) => !UYGHUR.has(c));
    if (foreign.length) {
      add(line, 'check', `not Uyghur letters: ${foreign.map((c) => (LOOKALIKES[c] ? `${c} → ${LOOKALIKES[c]}` : c)).join(', ')}`);
    }
    if (!letters.length && !/\d/.test(line.text)) add(line, 'check', 'no Uyghur letters');
    if (sorted.length >= 10 && line.text.length > 5) {
      const ratio = density(line) / typical;
      if (ratio > 1.8 || ratio < 0.5) add(line, 'check', `text looks too ${ratio > 1 ? 'long' : 'short'} for the image`);
    }
  }
  return problems;
}
