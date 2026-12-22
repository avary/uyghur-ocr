import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetOthers, loadFile } from '../files';

const SITE = 'https://site.test';
let kept;
let site;

/** Stand-in for Cache Storage: one cache, by full address. */
const cache = {
  match: async (url) => kept.get(new URL(url, SITE).href)?.clone(),
  put: async (url, response) => { kept.set(new URL(url, SITE).href, response); },
  keys: async () => [...kept.keys()].map((url) => ({ url })),
  delete: async ({ url }) => kept.delete(url),
};

beforeEach(() => {
  kept = new Map();
  site = { '/models/a.onnx': () => new Response('one') };
  vi.stubGlobal('caches', { open: async () => cache });
  vi.stubGlobal('fetch', vi.fn(async (url) => site[url]?.() ?? new Response('', { status: 404 })));
});
afterEach(() => vi.unstubAllGlobals());

const textOf = async (url) => new TextDecoder().decode(await loadFile(url));

describe('loadFile', () => {
  it('downloads a file once', async () => {
    expect(await textOf('/models/a.onnx')).toBe('one');
    expect(await textOf('/models/a.onnx')).toBe('one');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('works without a cache', async () => {
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('private window')) });
    expect(await textOf('/models/a.onnx')).toBe('one');
    vi.stubGlobal('caches', undefined);
    expect(await textOf('/models/a.onnx')).toBe('one');
  });

  it('refuses a missing file and the start page in its place, and keeps neither', async () => {
    site['/models/b.onnx'] = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    await expect(loadFile('/models/none.onnx')).rejects.toThrow('404');
    await expect(loadFile('/models/b.onnx')).rejects.toThrow('not on this site');
    expect(kept.size).toBe(0);
  });
});

describe('forgetOthers', () => {
  it('drops earlier versions of our files only', async () => {
    for (const path of ['/models/a.onnx', '/models/old.onnx', '/assets/ort-1.wasm', '/assets/ort-2.wasm', '/pdfjs/5/font.bin', '/tesseract/core.js']) {
      kept.set(SITE + path, new Response(''));
    }
    kept.set('https://cdn.jsdelivr.net/npm/tesseract.js@5/worker.js', new Response(''));
    await forgetOthers(['/models/a.onnx', '/assets/ort-2.wasm']);
    expect([...kept.keys()]).toEqual([
      `${SITE}/models/a.onnx`, `${SITE}/assets/ort-2.wasm`, `${SITE}/pdfjs/5/font.bin`, `${SITE}/tesseract/core.js`,
      'https://cdn.jsdelivr.net/npm/tesseract.js@5/worker.js',
    ]);
  });

  it('never fails', async () => {
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('private window')) });
    await expect(forgetOthers(['/models/a.onnx'])).resolves.toBeUndefined();
  });
});
