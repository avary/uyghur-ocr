/**
 * The page's way to the two networks: a few background workers with one queue
 * of work between them.
 *
 * A page is one task ("find the lines") followed by one task per line and a last
 * one for all of them, so the lines of a page, and of several pages read side by
 * side, keep every worker busy. Workers start when there is enough to do and stay for the next page.
 * Nothing here has a fallback: when something fails `readPage` rejects, and the
 * caller reads the page with Tesseract instead (index.js).
 */
import { readLines } from './reader';

/** Another worker is started when this many tasks wait for each one there is. */
const WAITING_PER_WORKER = 4;

/** Phones get fewer workers: each takes memory of its own. */
export function workersFor({ cores = globalThis.navigator?.hardwareConcurrency ?? 2, mobile = false } = {}) {
  return Math.max(1, Math.min(mobile ? 2 : 4, cores - 1));
}

export function isSupported() {
  return typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';
}

/** @type {Array<{worker: Worker, started: Promise<void>, ready: boolean, task: object|null}>} */
const pool = [];
/** Work nobody has taken yet. @type {Array<{message: object, transfer: Array, resolve: Function, reject: Function}>} */
const queue = [];
let limit = 1;
let nextId = 1;
/** Called with 0..1 while the first worker loads. */
const loading = new Set();

function startWorker() {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const member = { worker, ready: false, task: null };
  worker.onmessage = ({ data }) => {
    const { task } = member;
    if (!task || data.id !== task.id) return;
    if (data.progress !== undefined) {
      task.onProgress?.(data.progress);
      return;
    }
    member.task = null;
    if (data.error) task.reject(new Error(data.error));
    else task.resolve(data.result);
    next();
  };
  worker.onerror = (event) => {
    event.preventDefault?.();
    remove(member, new Error(event.message || 'The reader stopped.'));
  };
  pool.push(member);
  new Promise((resolve, reject) => {
    hand(member, { message: { type: 'start' }, resolve, reject, onProgress: (share) => loading.forEach((tell) => tell(share)) });
  }).then(
    () => { member.ready = true; next(); },
    (error) => remove(member, error),
  );
}

function hand(member, task) {
  task.id = nextId++;
  member.task = task;
  member.worker.postMessage({ ...task.message, id: task.id }, task.transfer ?? []);
}

/** Take a worker out. With none left, what still waits cannot be done. */
function remove(member, error) {
  const at = pool.indexOf(member);
  if (at >= 0) pool.splice(at, 1);
  member.worker.terminate();
  const { task } = member;
  member.task = null;
  task?.reject(error);
  if (!pool.length) queue.splice(0).forEach((waiting) => waiting.reject(error));
  else next();
}

/** Give waiting work to free workers, and start another worker if it piles up. */
function next() {
  for (const member of pool) {
    if (!queue.length) return;
    if (member.ready && !member.task) hand(member, queue.shift());
  }
  const starting = pool.some((member) => !member.ready);
  if (queue.length && !starting && (!pool.length || (pool.length < limit && queue.length >= WAITING_PER_WORKER * pool.length))) startWorker();
}

/** @param {{first?: boolean}} [options]  first: before all that waits */
function ask(message, transfer, { first = false } = {}) {
  return new Promise((resolve, reject) => {
    queue[first ? 'unshift' : 'push']({ message, transfer, resolve, reject });
    next();
  });
}

/** Load the networks before there is a page to read. */
export function warmUp() {
  if (!pool.length) startWorker();
}

/**
 * Read a page.
 *
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image  RGBA;
 *   its buffer goes to the worker and is empty afterwards
 * @param {object} [options]
 * @param {number} [options.workers]  how many may work at once
 * @param {'rtl'|'ltr'} [options.direction]
 * @param {boolean} [options.across]  read every row from edge to edge (see readingOrder)
 * @param {(percent: number, phase: 'load'|'read') => void} [options.onProgress]
 * @returns {Promise<ReturnType<typeof import('./reader').assemblePage> & {turn: number, imageSize: {width: number, height: number}}>}
 *   turn: how many quarters clockwise the picture was turned to read it; the
 *   word boxes and the size are those of the turned picture
 */
export async function readPage(image, { workers = workersFor(), onProgress, ...layout } = {}) {
  limit = Math.max(1, workers);
  const { width, height } = image;
  const tell = (share) => onProgress?.(100 * share, 'load');
  loading.add(tell);
  let page;
  try {
    page = await ask({ type: 'find', image: { data: image.data, width, height } }, [image.data.buffer]);
  } finally {
    loading.delete(tell);
  }
  onProgress?.(10, 'read');
  const reader = {
    read: (cut) => ask({ type: 'read', cut }, [cut.data.buffer]),
    // It takes a moment only. The lines of the next pages can wait for it.
    again: (lines) => ask({ type: 'again', page: lines }, [], { first: true }),
  };
  const result = await readLines(page, reader, { ...layout, onProgress: (share) => onProgress?.(10 + 90 * share, 'read') });
  return { ...result, turn: page.turn, imageSize: { width: page.width, height: page.height } };
}

/** Stop all workers and give their memory back; the next page starts new ones. */
export function stopReaders() {
  const stopped = new Error('The reader was stopped.');
  for (const waiting of queue.splice(0)) waiting.reject(stopped);
  for (const member of pool.splice(0)) {
    member.worker.terminate();
    member.task?.reject(stopped);
    member.task = null;
  }
}
