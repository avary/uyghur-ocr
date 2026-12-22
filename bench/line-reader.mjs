/**
 * The app's line reader (src/ocr/neural) on the command line: the same code and
 * the same WebAssembly runtime as in the browser, without the workers.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FINDER, LETTERS, LINE_READER } from '../src/ocr/neural/models';
import { createReader, readLines } from '../src/ocr/neural/reader';
import { createSpelling } from '../src/ocr/neural/spelling';
import { openPage } from '../src/ocr/neural/upright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const inPublic = (...path) => join(ROOT, 'public', ...path);

/**
 * @param {{lines?: string, letters?: string}} [files]  another line reader than the app's
 * @returns {{read: (image: {data: Uint8ClampedArray, width: number, height: number}) => Promise<object>, release: () => Promise<void>}}
 */
export function createLineReader({ lines = inPublic('models', LINE_READER), letters = inPublic('models', LETTERS) } = {}) {
  const require = createRequire(import.meta.url);
  const ort = require('onnxruntime-web/wasm');
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = readFileSync(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'));
  const reader = createReader({
    ort,
    finder: readFileSync(inPublic('models', FINDER)),
    lines: readFileSync(lines),
    classes: JSON.parse(readFileSync(letters, 'utf8')),
    spelling: createSpelling(readFileSync(inPublic('lexicon', 'ug-wiki.tsv'), 'utf8')),
  });
  // One line at a time: there is only one session to share.
  let last = Promise.resolve();
  const inTurn = (cut) => {
    last = last.then(() => reader.read(cut));
    return last;
  };
  return {
    read: async (image) => readLines(await openPage(reader, image), { read: inTurn, again: reader.again }),
    release: reader.release,
  };
}
