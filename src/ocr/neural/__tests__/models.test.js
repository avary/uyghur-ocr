import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FINDER, LETTERS, LINE_READER, MODEL_FOLDER } from '../models';

const folder = `public${MODEL_FOLDER}`;
const files = readdirSync(folder);

describe('the models of the line reader', () => {
  it('are in the folder they are loaded from', () => {
    expect(files).toEqual(expect.arrayContaining([FINDER, LINE_READER, LETTERS]));
  });

  it('are all listed with their source and licence', () => {
    const credits = readFileSync(`${folder}/ATTRIBUTION.txt`, 'utf8');
    for (const file of files.filter((name) => !name.endsWith('.txt'))) expect(credits).toContain(`${file}:`);
    expect(files).toContain('LICENSE-APACHE-2.0.txt');
  });

  it('know the whole Uyghur alphabet, digits and punctuation', () => {
    const letters = JSON.parse(readFileSync(`${folder}/${LETTERS}`, 'utf8'));
    expect(letters[0]).toBe('');                // the answer for "nothing new"
    expect(letters).toEqual(expect.arrayContaining([...'ئابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيە0123456789.،؛؟!:«»()- ']));
  });
});
