/**
 * The two networks and the runtime they need, all served from this site.
 *
 * About 10 MB to download the first time (the page itself does not wait for
 * them), kept on the device after that. The files are cached by name: a new
 * version needs a new name. public/models/ATTRIBUTION.txt has the sources.
 */

/** Finds the lines: PaddleOCR's PP-OCRv6 tiny text finder. */
export const FINDER = 'line-finder-202612.onnx';

/** Reads a line: PaddleOCR's small Arabic-script reader, taught Uyghur (training/). */
export const LINE_READER = 'uyghur-line-202612b.onnx';

/** The characters the line reader knows, in the order of its answers. */
export const LETTERS = 'uyghur-line-202612b.json';

/** Folder of public/ that holds them. */
export const MODEL_FOLDER = '/models';

/** Kept next to the Tesseract files the service worker caches (public/sw.js). */
export const CACHE = 'uyghur-ocr-engine-v1';
