/**
 * The two Uyghur models.
 *
 * Tesseract's own `uig` model makes many mistakes in the typefaces Uyghur books
 * are set in. gheyret's `ukij` model reads those well but is weaker on Kufi
 * headings. Given both, Tesseract keeps the better reading of each word; see
 * bench/README.md for the numbers and public/models/ATTRIBUTION.txt for sources.
 *
 * Both are served from this site, so reading Uyghur asks no third party for a
 * model. tesseract.js keeps them in IndexedDB, by name, for offline use: hence
 * the version in the name. They are requested by name, not passed as data,
 * because tesseract.js 5.1.1 silently ignores a model given as data.
 */

export const UKIJ = 'ukij202601';

/** Folder of public/ that holds `<name>.traineddata.gz` for each model. */
export const MODEL_FOLDER = '/models';

/**
 * @param {string} language e.g. 'uig'
 * @returns {{models: string, langPath?: string}} what tesseract.js should load:
 *   for Uyghur both models from this site, anything else unchanged
 */
export function modelsFor(language) {
  if (language !== 'uig') return { models: language };
  // Absolute, because the worker runs from a blob: URL.
  const origin = globalThis.location?.origin ?? '';
  return { models: `${UKIJ}+uig`, langPath: `${origin}${MODEL_FOLDER}` };
}
