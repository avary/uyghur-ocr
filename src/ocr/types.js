/**
 * Shared shapes for OCR results.
 *
 * Everything that reads a page answers in these, so that later stages (the
 * bounding-box editor, post-correction and the export layer) do not have to
 * care whether a result came from the line reader, Tesseract or a vision model.
 *
 * @typedef {object} OcrBox
 * @property {number} x0
 * @property {number} y0
 * @property {number} x1
 * @property {number} y1
 *
 * @typedef {object} OcrWord
 * @property {string} text
 * @property {number} confidence  0-100
 * @property {OcrBox} bbox
 * @property {OcrCell} [cell]    if it stands in a table
 *
 * @typedef {object} OcrCell     where in a table of the page
 * @property {number} table      which table, from 0
 * @property {number} row
 * @property {number} column     0 is the one read first
 *
 * @typedef {object} OcrLine
 * @property {string} text
 * @property {number} confidence  0-100
 * @property {OcrBox} bbox
 * @property {OcrWord[]} words
 *
 * @typedef {object} OcrResult
 * @property {string} text
 * @property {number} confidence         0-100, mean over recognised words
 * @property {OcrLine[]} lines
 * @property {string} language           the traineddata code used
 * @property {string} source             which engine produced this ('line-reader' | 'tesseract' | provider id)
 * @property {number} durationMs
 * @property {{width: number, height: number}} imageSize  size of the image the boxes refer to
 * @property {string[]} [preprocessSteps] what preprocessing was applied, for display
 * @property {number} [columns]          how many columns of text stand side by side
 */

export {};
