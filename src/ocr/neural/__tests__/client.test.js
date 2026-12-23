import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Stand-ins for the browser's workers: they answer as `script` says. */
let workers;
let script;

class FakeWorker {
  constructor() {
    this.seen = [];
    this.stopped = false;
    workers.push(this);
  }

  postMessage(message) {
    this.seen.push(message.type);
    Promise.resolve()
      .then(() => script[message.type](message, this))
      .then(
        (result) => { if (!this.stopped) this.onmessage({ data: { id: message.id, result } }); },
        (error) => { if (!this.stopped) this.onmessage({ data: { id: message.id, error: error.message } }); },
      );
  }

  terminate() { this.stopped = true; }
}

const LINES = 24;
const box = (i) => ({ cx: 200, cy: 20 + i * 30, width: 360, height: 20, angle: 0, score: 0.9 });
const cut = (i) => ({ data: new Float32Array(4), width: 100 + i, height: 48, scale: 1, box: box(i) });
const image = () => ({ data: new Uint8ClampedArray(16), width: 2, height: 2 });
const lineText = (n) => 'ئابپتجچخدرزژسشغفقكگڭلمنھ'[n];
const wordOf = (text) => ({ text, confidence: 0.9, bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } });

let client;
beforeEach(async () => {
  workers = [];
  script = {
    start: async () => {},
    find: async () => ({ boxes: Array.from({ length: LINES }, (_, i) => box(i)), cuts: Array.from({ length: LINES }, (_, i) => cut(i)), whole: null }),
    read: async ({ cut: c }) => {
      await new Promise((resolve) => { setTimeout(resolve, 1); });
      return { words: [wordOf(lineText(c.width - 100))], seen: { line: c.width - 100 } };
    },
    again: async () => null,
  };
  vi.stubGlobal('Worker', FakeWorker);
  vi.resetModules();
  client = await import('../client');
});
afterEach(() => vi.unstubAllGlobals());

describe('readPage', () => {
  it('shares the lines of a page among several workers and keeps their order', async () => {
    const result = await client.readPage(image(), { workers: 3 });
    expect(result.lines.map((l) => l.text)).toEqual(Array.from({ length: LINES }, (_, i) => lineText(i)));
    expect(workers).toHaveLength(3);
    // Only the first one ever held the picture.
    expect(workers.map((w) => w.seen.includes('find'))).toEqual([true, false, false]);
    expect(workers.every((w) => w.seen.includes('read'))).toBe(true);
  });

  it('keeps the workers for the next page', async () => {
    await client.readPage(image(), { workers: 2 });
    await client.readPage(image(), { workers: 2 });
    expect(workers).toHaveLength(2);
    expect(workers[0].seen.filter((type) => type === 'start')).toHaveLength(1);
  });

  it('can be started before there is a page', async () => {
    client.warmUp();
    client.warmUp();
    expect(workers.map((w) => w.seen)).toEqual([['start']]);
    await client.readPage(image(), { workers: 1 });
    expect(workers).toHaveLength(1);
  });

  it('reads several pages at once', async () => {
    const pages = await Promise.all([1, 2, 3].map(() => client.readPage(image(), { workers: 2 })));
    expect(pages.map((p) => p.lines.length)).toEqual([LINES, LINES, LINES]);
  });

  it('has all lines of a page looked at again, before those of the next pages', async () => {
    const pages = [];
    let waiting = 0;
    script.again = async ({ page }, worker) => {
      pages.push(page.map(({ line }) => line));
      // How many lines were read after this one was asked for, by the only worker there is?
      waiting = Math.max(waiting, 2 * LINES - worker.seen.filter((type) => type === 'read').length);
      return page.map(({ line }) => [wordOf(`${lineText(line)}ا`)]);
    };
    const results = await Promise.all([1, 2].map(() => client.readPage(image(), { workers: 1 })));
    for (const { lines } of results) expect(lines.map((l) => l.text)).toEqual(Array.from({ length: LINES }, (_, i) => `${lineText(i)}ا`));
    expect(pages).toEqual([1, 2].map(() => Array.from({ length: LINES }, (_, i) => i)));
    expect(waiting).toBeGreaterThan(LINES / 2);
  });

  it('starts a single worker for a short text', async () => {
    script.find = async () => ({ boxes: [box(0), box(1)], cuts: [cut(0), cut(1)], whole: null });
    await client.readPage(image(), { workers: 4 });
    expect(workers).toHaveLength(1);
  });

  it('reports loading first, then reading, never backwards', async () => {
    script.start = async ({ id }, worker) => { worker.onmessage({ data: { id, progress: 0.5 } }); };
    const seen = [];
    await client.readPage(image(), { workers: 1, onProgress: (percent, phase) => seen.push([phase, percent]) });
    expect(seen[0]).toEqual(['load', 50]);
    const read = seen.filter(([phase]) => phase === 'read').map(([, percent]) => percent);
    expect(read).toEqual([...read].sort((a, b) => a - b));
    expect(read.at(-1)).toBeCloseTo(100);
  });

  it('fails when the models cannot be loaded, and tries again next time', async () => {
    const { start } = script;
    script.start = async () => { throw new Error('offline'); };
    await expect(client.readPage(image())).rejects.toThrow('offline');
    expect(workers[0].stopped).toBe(true);
    script.start = start;
    expect((await client.readPage(image())).lines).toHaveLength(LINES);
  });

  it('fails when a worker dies while it reads, instead of waiting for ever', async () => {
    script.read = (message, worker) => { worker.onerror({ message: 'out of memory' }); return new Promise(() => {}); };
    await expect(client.readPage(image(), { workers: 1 })).rejects.toThrow('out of memory');
  });
});

describe('stopReaders', () => {
  it('stops the workers and everything that waits', async () => {
    script.read = () => new Promise(() => {});
    const page = client.readPage(image(), { workers: 1 });
    const outcome = expect(page).rejects.toThrow('stopped');
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    client.stopReaders();
    await outcome;
    expect(workers.every((w) => w.stopped)).toBe(true);
  });
});

describe('workersFor', () => {
  it('leaves a core for the page, and spares phones', () => {
    expect(client.workersFor({ cores: 8 })).toBe(4);
    expect(client.workersFor({ cores: 8, mobile: true })).toBe(2);
    expect(client.workersFor({ cores: 2 })).toBe(1);
    expect(client.workersFor({ cores: 1 })).toBe(1);
  });
});
