/**
 * The page's way to the corrector worker. The worker starts on first use and
 * stays; a failure (no word list offline, a worker error) answers null, and
 * the page keeps the OCR text as it is.
 */
import { DEFAULT_LEXICON_URL } from '@uyghurcommunity/spell';
import { userDictionary } from '../correction';

let worker = null;
let nextId = 1;
const pending = new Map();

function start() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const done = pending.get(data.id);
    if (!done) return;
    pending.delete(data.id);
    done(data.error ? null : data.result);
  };
  worker.onerror = () => {
    for (const done of pending.values()) done(null);
    pending.clear();
  };
  worker.postMessage({ type: 'init', url: DEFAULT_LEXICON_URL, known: userDictionary.list() });
  userDictionary.subscribe(() => worker?.postMessage({ type: 'known', words: userDictionary.list() }));
  return worker;
}

/** Start loading the word list ahead of the first page. */
export function warmAutocorrect() {
  if (typeof Worker !== 'undefined') start();
}

/**
 * Correct one page's OCR text.
 * @param {string} text
 * @param {{doubtful?: string[]|null, timeoutMs?: number}} [options]  doubtful: change only these words
 *   (see correctText in corrector.js)
 * @returns {Promise<null | {text: string, original: string, changes: Array<object>}>}
 */
export function autocorrectText(text, { doubtful = null, timeoutMs = 20000 } = {}) {
  if (typeof Worker === 'undefined' || !text?.trim()) return Promise.resolve(null);
  const w = start();
  const id = nextId++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => { pending.delete(id); resolve(null); }, timeoutMs);
    pending.set(id, (result) => { clearTimeout(timer); resolve(result); });
    w.postMessage({ type: 'correct', id, text, doubtful });
  });
}
