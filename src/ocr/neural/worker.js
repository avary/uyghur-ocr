/**
 * The two networks in a background worker, so the page stays responsive.
 *
 * Messages, each answered with {id, result} or {id, error}:
 *   {id, type: 'start'}        load the runtime and the models; {id, progress} on the way
 *   {id, type: 'find', image}  the lines of a picture, cut out (openPage in upright.js)
 *   {id, type: 'read', cut}    one line read
 *   {id, type: 'again', page}  a second look at all of them, for what is peculiar to the typeface
 *
 * `image` is {data, width, height}, RGBA. The cuts go back to the page, which
 * hands them out to whichever worker is free: only one of them ever holds the
 * whole picture.
 */
import * as ort from 'onnxruntime-web/wasm';
import { DEFAULT_LEXICON_URL } from '@uyghurcommunity/spell';
import runtimeUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { forgetOthers, loadFile } from './files';
import { FINDER, LETTERS, LINE_READER, MODEL_FOLDER } from './models';
import { createReader } from './reader';
import { createSpelling } from './spelling';
import { openPage } from './upright';

/** What there is to load, with its share of the whole for the progress bar. */
const PARTS = [
  { url: runtimeUrl, share: 0.4 },
  { url: `${MODEL_FOLDER}/${FINDER}`, share: 0.15 },
  { url: `${MODEL_FOLDER}/${LINE_READER}`, share: 0.4 },
  { url: `${MODEL_FOLDER}/${LETTERS}`, share: 0.05 },
];

/** The word list helps with doubtful letters; without it the reader still reads. */
async function loadSpelling() {
  try {
    // The service worker keeps this one: it changes under the same name.
    const response = await fetch(DEFAULT_LEXICON_URL);
    return response.ok ? createSpelling(await response.text()) : null;
  } catch {
    return null;
  }
}

async function start(onProgress) {
  let share = 0;
  const words = loadSpelling();
  const [runtime, finder, lines, letters] = await Promise.all(PARTS.map(async (part) => {
    const data = await loadFile(part.url);
    share += part.share;
    onProgress(share);
    return data;
  }));
  forgetOthers(PARTS.map((part) => part.url));
  // The site is not cross-origin isolated, so a worker has one thread; the
  // lines of a page are shared among a few workers instead (client.js).
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = runtime;
  return createReader({
    ort,
    finder: new Uint8Array(finder),
    lines: new Uint8Array(lines),
    classes: JSON.parse(new TextDecoder().decode(letters)),
    spelling: await words,
  });
}

let reader = null;

const tasks = {
  start: async (_, onProgress) => {
    reader ??= start(onProgress);
    await reader;
  },
  find: async ({ image }) => openPage(await reader, image),
  read: async ({ cut }) => (await reader).read(cut),
  again: async ({ page }) => (await reader).again(page),
};

self.onmessage = async ({ data }) => {
  try {
    const result = await tasks[data.type](data, (progress) => self.postMessage({ id: data.id, progress }));
    const cuts = data.type === 'find' ? [...result.cuts, result.whole].filter(Boolean) : [];
    self.postMessage({ id: data.id, result }, cuts.map((cut) => cut.data.buffer));
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error?.message ?? error) });
  }
};
