/**
 * Export entry points used by the UI.
 *
 * The writers (`pdf.js`, `zip.js`, `groundTruth.js`) are pure and tested in
 * Node; this module adds the canvas work they need — JPEG encoding for PDF
 * pages, PNG crops for training lines — and turns the app's page state into
 * their inputs.
 */

import { alignText, fromResult, toText } from '../ocr/document';
import { hasGeometry } from '../ocr/geometry';
import { buildSearchablePdf } from './pdf';
import { buildGroundTruthZip, planGroundTruth } from './groundTruth';
import { buildDocx } from './docx';
import { detectStructure, structureToMarkdown } from '../ocr/structure';
import { dataUrlToBytes, downloadBlob } from './bytes';

export { downloadBlob, joinPagesForText } from './bytes';
export { createZip } from './zip';

/**
 * @typedef {object} ExportPage
 * @property {string} image           data URL of the image the boxes refer to
 * @property {string} text            the user's current text for the page
 * @property {import('../ocr/types').OcrResult | null} result
 * @property {import('../ocr/document').OcrDocument | null} [doc]  box-editor edits
 */

/**
 * The document for a page, with the user's latest text carried onto the boxes.
 * @param {ExportPage} page
 */
export function pageDocument(page) {
  const base = page.doc ?? (page.result?.lines?.length ? fromResult(page.result) : null);
  if (!base || !base.hasGeometry) return null;
  return alignText(base, page.text ?? '');
}

/**
 * Lay plain text over a page when there is no geometry — an AI transcription,
 * or text typed by hand. Lines are stacked from the top across the full width,
 * so the PDF is still searchable even though hits land only approximately.
 *
 * @param {string} text
 * @param {{width: number, height: number}} size
 * @returns {Array<{text: string, bbox: {x0: number, y0: number, x1: number, y1: number}}>}
 */
export function layoutPlainText(text, { width, height }) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length || !width || !height) return [];

  const margin = Math.round(width * 0.05);
  const lineHeight = Math.max(4, Math.min(height * 0.04, (height * 0.9) / lines.length));
  return lines.map((line, index) => {
    const y0 = height * 0.05 + index * lineHeight;
    return { text: line, bbox: { x0: margin, y0, x1: width - margin, y1: y0 + lineHeight * 0.8 } };
  });
}


/** A hyphen attached to the end of a word: the word continues on the next line. */
const TRAILING_HYPHEN = /(\p{L})[-\u2010\u2011]$/u;

/**
 * The page's words for the PDF text layer, with words a line break split
 * ("ۋاپا-" / "دارلىق") put back together, so a search for the whole word
 * finds it. The joined word sits on the first half's box; the second half
 * keeps its box with no text, so it is not found or copied twice.
 *
 * Only a hyphen attached to the word counts. A spaced dash at the end of a
 * line ("تەلىم -" / "تەربىيە") joins two words and stays as it is.
 *
 * @param {import('../ocr/document').OcrDocument} doc
 * @returns {Array<{text: string, bbox: object}>}
 */
export function joinLineBreakHyphens(doc) {
  const lines = (doc?.lines ?? []).map((line) => line.words.map((w) => ({ ...w })));
  for (let i = 0; i < lines.length - 1; i++) {
    const last = lines[i][lines[i].length - 1];
    const next = lines[i + 1][0];
    if (!last || !next || !TRAILING_HYPHEN.test(last.text.trim()) || !/^\p{L}/u.test(next.text.trim())) continue;
    last.text = last.text.trim().slice(0, -1) + next.text.trim();
    next.text = '';
  }
  return lines.flat();
}

/**
 * Build and download a searchable PDF of every page.
 *
 * @param {ExportPage[]} pages
 * @param {{filename?: string, title?: string}} [options]
 */
export async function exportSearchablePdf(pages, { filename = 'ocr.pdf', title = 'OCR' } = {}) {
  const pdfPages = [];

  for (const page of pages) {
    const jpeg = await encodeJpeg(page.image);
    const doc = pageDocument(page);
    const source = doc?.imageSize?.width ? doc.imageSize : { width: jpeg.width, height: jpeg.height };
    // The JPEG may have been re-encoded at a different size from the image the
    // boxes were measured on; scale the boxes onto it.
    const sx = jpeg.width / (source.width || jpeg.width);
    const sy = jpeg.height / (source.height || jpeg.height);

    const words = doc
      ? joinLineBreakHyphens(doc).filter((w) => hasGeometry(w.bbox)).map((w) => ({
        text: w.text,
        bbox: { x0: w.bbox.x0 * sx, y0: w.bbox.y0 * sy, x1: w.bbox.x1 * sx, y1: w.bbox.y1 * sy },
      }))
      : layoutPlainText(page.text, jpeg);

    pdfPages.push({ image: jpeg, words });
  }

  const bytes = buildSearchablePdf(pdfPages, { title });
  downloadBlob(bytes, filename, 'application/pdf');
  return { pages: pdfPages.length };
}

const squash = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/**
 * Structure (headings, paragraphs, tables) for one page.
 *
 * Geometry is used only while it still describes the user's text: once their
 * edits no longer line up with the recognised words (`alignText` then keeps
 * the old words), the structure would carry stale text, so the page falls back
 * to its own paragraphs — blank-line separated, lines within one joined.
 *
 * @param {ExportPage} page
 * @param {{direction?: 'rtl'|'ltr'}} [options]
 * @returns {import('../ocr/structure').StructureBlock[]}
 */
export function pageStructure(page, { direction = 'rtl' } = {}) {
  const doc = pageDocument(page);
  if (doc && squash(toText(doc)) === squash(page.text)) {
    const blocks = detectStructure(doc.lines, { direction, seekTables: page.result?.source !== 'line-reader' });
    if (blocks.length) return blocks;
  }
  return String(page.text ?? '')
    .split(/\n\s*\n/)
    .map((chunk) => chunk.split('\n').map((l) => l.trim()).filter(Boolean).join(' '))
    .filter(Boolean)
    .map((text) => ({ type: 'paragraph', text }));
}

/**
 * Build and download a Word document, one page of OCR per Word page.
 *
 * @param {ExportPage[]} pages
 * @param {{filename?: string, title?: string, direction?: 'rtl'|'ltr'}} [options]
 */
export function exportDocx(pages, { filename = 'ocr.docx', title = 'OCR', direction = 'rtl' } = {}) {
  const structured = pages.map((page) => pageStructure(page, { direction }));
  const bytes = buildDocx(structured, { title });
  downloadBlob(bytes, filename, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  return { pages: structured.length, tables: structured.flat().filter((b) => b.type === 'table').length };
}

/**
 * Build and download Markdown, pages separated by a horizontal rule.
 *
 * @param {ExportPage[]} pages
 * @param {{filename?: string, direction?: 'rtl'|'ltr'}} [options]
 */
export function exportMarkdown(pages, { filename = 'ocr.md', direction = 'rtl' } = {}) {
  const markdown = pages
    .map((page) => structureToMarkdown(pageStructure(page, { direction })))
    .join('\n\n---\n\n');
  downloadBlob(`${markdown}\n`, filename, 'text/markdown;charset=utf-8');
}

/**
 * Whether any page has the geometry a training export needs.
 * @param {ExportPage[]} pages
 */
export function canExportGroundTruth(pages) {
  const prepared = pages.map((page) => ({ doc: pageDocument(page), imageSize: page.result?.imageSize }));
  return planGroundTruth(prepared).length > 0;
}

/**
 * Build and download the tesstrain-format ZIP.
 *
 * @param {ExportPage[]} pages
 * @param {{filename?: string, language?: string}} [options]
 */
export async function exportGroundTruth(pages, { filename = 'ground-truth.zip', language = 'uig' } = {}) {
  const prepared = pages.map((page) => ({
    doc: pageDocument(page),
    imageSize: page.result?.imageSize,
  }));

  const images = new Map();
  const crop = async (pageIndex, box) => {
    if (!images.has(pageIndex)) images.set(pageIndex, await loadImage(pages[pageIndex].image));
    return cropPng(images.get(pageIndex), box);
  };

  const { zip, lines } = await buildGroundTruthZip(prepared, { crop, language });
  downloadBlob(zip, filename, 'application/zip');
  return { lines };
}

// ── Canvas helpers ──────────────────────────────────────────────────────────

/** Re-encode an image as JPEG, capped so a PDF of a long book stays sane. */
async function encodeJpeg(dataUrl, { maxEdge = 2600, quality = 0.85 } = {}) {
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  // JPEG has no alpha; a transparent PNG would otherwise turn black.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const { bytes } = dataUrlToBytes(canvas.toDataURL('image/jpeg', quality));
  return { bytes, width, height };
}

async function cropPng(img, box) {
  const width = Math.max(1, Math.round(box.x1 - box.x0));
  const height = Math.max(1, Math.round(box.y1 - box.y0));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, box.x0, box.y0, width, height, 0, 0, width, height);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the page image.'));
    img.src = src;
  });
}
