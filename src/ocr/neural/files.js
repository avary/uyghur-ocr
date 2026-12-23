/**
 * The files the reader needs, kept on the device after the first download.
 *
 * They are kept here rather than by the service worker, so that they are there
 * offline even when it was not running yet the first time, and whichever
 * version of it is running (public/sw.js leaves them alone).
 */
import { CACHE } from './models';

/** Files of this kind in the cache are ours; the others belong to Tesseract and the PDF reader. */
const OURS = /^\/(models|assets)\//;

/**
 * A file from the device, or from the site and then onto the device.
 * @param {string} url  carries the version: a new version has a new name
 * @returns {Promise<ArrayBuffer>}
 */
export async function loadFile(url) {
  // Private windows and old browsers may refuse the cache; that only means
  // downloading again.
  const cache = await globalThis.caches?.open(CACHE).catch(() => null);
  const kept = await cache?.match(url).catch(() => null);
  if (kept) return kept.arrayBuffer();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} could not be loaded (${response.status}).`);
  // A server that answers every address with its start page must not poison the cache.
  if (/text\/html/.test(response.headers.get('content-type') ?? '')) throw new Error(`${url} is not on this site.`);
  await cache?.put(url, response.clone()).catch(() => {});
  return response.arrayBuffer();
}

/** Drop earlier versions, once the present files are all here. */
export async function forgetOthers(urls) {
  try {
    const cache = await globalThis.caches?.open(CACHE);
    const present = new Set(urls.map(pathOf));
    const old = (await cache?.keys() ?? []).filter(({ url }) => OURS.test(pathOf(url)) && !present.has(pathOf(url)));
    await Promise.all(old.map((request) => cache.delete(request)));
  } catch {
    // They only take room; the next page tries again.
  }
}

const pathOf = (url) => new URL(url, 'https://here.invalid').pathname;
