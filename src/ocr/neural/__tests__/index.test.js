import { beforeEach, describe, expect, it, vi } from 'vitest';

const readPage = vi.fn();
const runPipelineOffThread = vi.fn();
const rotateDataUrl = vi.fn(async (url, angle) => `${url}@${angle}`);
let supported = true;

vi.mock('../client', () => ({ readPage, isSupported: () => supported, workersFor: () => 2, stopReaders: vi.fn() }));
vi.mock('../../../preprocess', () => ({
  LINE_READER_PRESET: 'lines',
  runPipelineOffThread,
  toRaster: async () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
  toDataUrl: () => 'data:prepared',
}));
vi.mock('../../../utils/rotateImage', () => ({ rotateDataUrl }));

const image = { data: new Uint8ClampedArray(16), width: 600, height: 800 };
const read = (over) => ({ text: 'بۇ بىر بەت', confidence: 95, lines: [], columns: 1, turn: 0, imageSize: { width: 600, height: 800 }, ...over });
const options = { language: 'uig', mode: 'auto' };

describe('readWithNetworks', () => {
  let readWithNetworks;
  let canReadWithNetworks;

  beforeEach(async () => {
    vi.resetModules();
    supported = true;
    rotateDataUrl.mockClear();
    readPage.mockReset().mockResolvedValue(read());
    runPipelineOffThread.mockReset().mockResolvedValue({ image, steps: [], straightened: null });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    ({ canReadWithNetworks, readWithNetworks } = await import('../index'));
  });

  it('is for Uyghur in the layouts it can read, in a browser that can run it', () => {
    expect(canReadWithNetworks(options)).toBe(true);
    expect(canReadWithNetworks({ language: 'uig', mode: 'columns' })).toBe(true);
    expect(canReadWithNetworks({ language: 'eng', mode: 'auto' })).toBe(false);
    expect(canReadWithNetworks({ language: 'uig', mode: 'sparse' })).toBe(false);
    supported = false;
    expect(canReadWithNetworks(options)).toBe(false);
  });

  it('gives the original picture where nothing was changed', async () => {
    const { result, info } = await readWithNetworks('data:original', options);
    expect(result).toMatchObject({ text: 'بۇ بىر بەت', source: 'line-reader', language: 'uig', imageSize: { width: 600, height: 800 }, preprocessSteps: [] });
    expect(result).not.toHaveProperty('turn');
    expect(info).toMatchObject({ preset: 'lines', dataUrl: 'data:original', width: 600, height: 800, steps: [] });
  });

  it('gives the prepared picture after a change, and lists the steps', async () => {
    runPipelineOffThread.mockResolvedValue({ image, steps: ['straighten page'], straightened: [[0, 0]] });
    const { result, info } = await readWithNetworks('data:original', { ...options, steps: ['read the selected area only'] });
    expect(info).toMatchObject({ dataUrl: 'data:prepared', straightened: [[0, 0]] });
    expect(result.preprocessSteps).toEqual(['read the selected area only', 'straighten page']);
  });

  it('gives a turned page as it was read, so that the word boxes fit', async () => {
    readPage.mockResolvedValue(read({ turn: 1, imageSize: { width: 800, height: 600 } }));
    const { result, info } = await readWithNetworks('data:original', options);
    expect(rotateDataUrl).toHaveBeenCalledWith('data:original', 90);
    expect(info).toMatchObject({ dataUrl: 'data:original@90', width: 800, height: 600 });
    expect(info.steps).toEqual(['turned the page by 90°']);
    expect(result.imageSize).toEqual({ width: 800, height: 600 });
  });

  it('leaves a page without text to Tesseract', async () => {
    readPage.mockResolvedValue(read({ text: ' . ' }));
    expect(await readWithNetworks('data:original', options)).toBeNull();
    expect(canReadWithNetworks(options)).toBe(true);
  });

  it('never throws, and stands aside after two failures in a row', async () => {
    readPage.mockRejectedValueOnce(new Error('one'));
    expect(await readWithNetworks('data:original', options)).toBeNull();
    expect(await readWithNetworks('data:original', options)).not.toBeNull();
    readPage.mockRejectedValue(new Error('again'));
    expect(await readWithNetworks('data:original', options)).toBeNull();
    expect(canReadWithNetworks(options)).toBe(true);
    expect(await readWithNetworks('data:original', options)).toBeNull();
    expect(canReadWithNetworks(options)).toBe(false);
    readPage.mockClear();
    expect(await readWithNetworks('data:original', options)).toBeNull();
    expect(readPage).not.toHaveBeenCalled();
  });
});
