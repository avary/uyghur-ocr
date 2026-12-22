/**
 * Words the OCR engine read with low confidence, located in the page's
 * current text.
 *
 * Tesseract gives every word a confidence (0–100). A low one often marks a
 * misread that a spelling check cannot catch, because the misread is itself a
 * real word. The words are found in the text in reading order, each search
 * starting after the previous match, so the spans stay right while the text
 * is edited: an edited word simply stops matching and is no longer marked.
 */

/**
 * Below this confidence a word is marked as unsure. The two readers do not mean
 * the same by it: the line reader is nearly always sure, and usually right.
 */
export function unsureBelow(result) {
  return result?.source === 'line-reader' ? 60 : 65;
}

/** Words this short (one letter, a lone digit or mark) are left out: too noisy. */
const MIN_LENGTH = 2;

/**
 * @param {string} text  the page's current text
 * @param {{source?: string, lines?: Array<{words?: Array<{text: string, confidence: number}>}>}} result  the OCR result
 * @param {number} [threshold]
 * @returns {Array<{start: number, end: number, word: string, confidence: number}>}
 */
export function unsureSpans(text, result, threshold = unsureBelow(result)) {
  const spans = [];
  if (!text || !result?.lines?.length) return spans;
  let cursor = 0;
  for (const line of result.lines) {
    for (const word of line.words ?? []) {
      const value = (word.text ?? '').trim();
      if (!value) continue;
      const at = text.indexOf(value, cursor);
      // Not found from here on: the text was edited around it. Skip the word
      // without moving the cursor, so later words can still be found.
      if (at < 0) continue;
      // A match far ahead is more likely a different occurrence after an
      // edit; keep the cursor where it was for the next word.
      if (at - cursor > 200) continue;
      cursor = at + value.length;
      const confidence = Math.round(Number(word.confidence) || 0);
      if (confidence < threshold && [...value].length >= MIN_LENGTH && /\p{L}/u.test(value)) {
        spans.push({ start: at, end: at + value.length, word: value, confidence });
      }
    }
  }
  return spans;
}

/** The line reader is given to doubt below this: a correction may then know better. */
const DOUBTFUL_BELOW = 80;

/**
 * The words automatic correction may change (src/autocorrect). The line reader
 * already reads with the word list at hand, so a word it is sure of is right
 * even when it is not in the list. Tesseract knows little of the list: null,
 * any word may be changed.
 */
export function doubtfulWords(result) {
  if (result?.source !== 'line-reader') return null;
  return (result.lines ?? []).flatMap((line) => line.words ?? [])
    .filter((word) => word.confidence < DOUBTFUL_BELOW).map((word) => word.text);
}
