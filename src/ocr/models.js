/**
 * The Uyghur model.
 *
 * Our own: gheyret's `ukij` model trained further on more typefaces (training/),
 * because Tesseract's `uig` model makes many mistakes in the typefaces of Uyghur
 * books and `ukij` alone is weak on Kufi and web fonts. bench/README.md has the
 * numbers, public/models/ATTRIBUTION.txt the sources.
 *
 * It is served from this site, so reading Uyghur asks no third party for a
 * model. tesseract.js keeps it in IndexedDB, by name, for offline use: a new
 * version needs a new name. It is requested by name, not passed as data,
 * because tesseract.js 5.1.1 silently ignores a model given as data.
 */

export const UYGHUR = 'uyghur202612';

/** Folder of public/ that holds `<name>.traineddata.gz`. */
export const MODEL_FOLDER = '/models';

/**
 * @param {string} language e.g. 'uig'
 * @returns {{models: string, langPath?: string}} what tesseract.js should load:
 *   for Uyghur our model from this site, anything else unchanged
 */
export function modelsFor(language) {
  if (language !== 'uig') return { models: language };
  // Absolute, because the worker runs from a blob: URL.
  const origin = globalThis.location?.origin ?? '';
  return { models: UYGHUR, langPath: `${origin}${MODEL_FOLDER}` };
}
