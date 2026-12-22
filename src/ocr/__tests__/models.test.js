import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_FOLDER, modelsFor } from '../models';

const calls = [];
let failOurs = false;
let failAll = false;
vi.mock('tesseract.js', () => ({
  PSM: { AUTO: '3', SINGLE_BLOCK: '6', SINGLE_LINE: '7', SINGLE_WORD: '8', SPARSE_TEXT: '11' },
  createWorker: vi.fn(async (models, oem, options) => {
    calls.push({ models, langPath: options.langPath });
    if (failAll || (failOurs && models !== 'uig')) {
      // As tesseract.js 5.1.1 does: the handler hears of it, the promise never settles.
      options.errorHandler('Error: Network error while fetching');
      return new Promise(() => {});
    }
    return {
      setParameters: async () => {},
      recognize: async () => ({ data: { text: 'ok', confidence: 90, blocks: [] } }),
      terminate: async () => {},
    };
  }),
}));
const engine = await import('../engine');

beforeEach(async () => {
  await engine.terminateWorker();
  calls.length = 0;
  failOurs = false;
  failAll = false;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('Uyghur models', () => {
  it('ships the model it asks for, with its source and licence', () => {
    const credits = readFileSync(`public${MODEL_FOLDER}/ATTRIBUTION.txt`, 'utf8');
    const name = modelsFor('uig').models;
    const file = `public${MODEL_FOLDER}/${name}.traineddata.gz`;
    expect(existsSync(file)).toBe(true);
    expect(gunzipSync(readFileSync(file)).length).toBeGreaterThan(1e6);
    expect(credits).toContain(`${name}.traineddata.gz`);
  });

  it('reads Uyghur with our model, from this site', async () => {
    const result = await engine.recognize('img', { language: 'uig', mode: 'line' });
    expect(calls).toHaveLength(1);
    expect(calls[0].models).toMatch(/^uyghur\d+$/);
    expect(calls[0].langPath).toMatch(/\/models$/);
    expect(result.language).toBe('uig');
  });

  it('falls back to the standard model when ours does not load', async () => {
    failOurs = true;
    const result = await engine.recognize('img', { language: 'uig', mode: 'line' });
    expect(result.text).toBe('ok');
    expect(calls.map((c) => c.models)).toEqual([modelsFor('uig').models, 'uig']);
    expect(calls[1].langPath).toBeUndefined();
  });

  it('reports an error instead of waiting for ever when no model loads', async () => {
    failAll = true;
    await expect(engine.recognize('img', { language: 'uig', mode: 'line' })).rejects.toThrow('Network error');
    await expect(engine.recognize('img', { language: 'eng', mode: 'line' })).rejects.toThrow('Network error');
    failAll = false;
    expect((await engine.recognize('img', { language: 'eng', mode: 'line' })).text).toBe('ok');
  });

  it('leaves other languages as they were', async () => {
    await engine.recognize('img', { language: 'eng', mode: 'line' });
    expect(calls).toEqual([{ models: 'eng', langPath: undefined }]);
  });
});
