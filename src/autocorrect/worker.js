/**
 * The corrector in a background worker: the word list is fetched and indexed
 * once (half a second and some 40 MB on a laptop, longer on a phone), off the
 * page's thread, and then each page's text is corrected here.
 *
 * Messages: {type:'init', url, known} once, {type:'known', words} when the
 * personal dictionary changes, {type:'correct', id, text} per page.
 */
import { Lexicon, parseLexiconTsv } from '@uyghurcommunity/spell';
import { Corrector } from './corrector.js';

let ready = null;
let known = new Set();

async function init(url, words) {
  known = new Set(words ?? []);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The word list could not be loaded (${response.status}).`);
  const { words: list, frequencies } = parseLexiconTsv(await response.text());
  const lexicon = new Lexicon(list, { frequencies });
  // Known: the list itself, its inflected forms (the morphology of
  // @uyghurcommunity/spell) and the person's own dictionary.
  return new Corrector({ words: list, frequencies, isKnown: (word) => known.has(word) || lexicon.analyze(word).known });
}

self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    ready = init(data.url, data.known);
    ready.catch(() => {});
    return;
  }
  if (data.type === 'known') {
    known = new Set(data.words ?? []);
    const corrector = await ready?.catch(() => null);
    corrector?.cache.clear();
    return;
  }
  if (data.type === 'correct') {
    try {
      if (!ready) throw new Error('not started');
      const corrector = await ready;
      self.postMessage({ id: data.id, result: corrector.correctText(data.text, { doubtful: data.doubtful }) });
    } catch (error) {
      self.postMessage({ id: data.id, error: String(error?.message ?? error) });
    }
  }
};
