/**
 * Searchable PDF writer.
 *
 * Produces the standard "image with an invisible text layer" PDF that scanners
 * and archives use: each page shows the scan, and every recognised word is
 * drawn over its own position in text render mode 3 (neither filled nor
 * stroked). The page looks exactly like the image, but it can be searched,
 * selected and copied — which is what makes a scanned Uyghur book usable in a
 * library catalogue or a reference manager.
 *
 * Written by hand rather than with a PDF library because the job is small and
 * specific, and because the one hard part — text in a script the viewer may
 * have no font for — is best solved the way Tesseract solves it:
 *
 *   - A Type0 font with Identity-H encoding, so each character is written as
 *     its UTF-16 code unit and no font subset or glyph table is needed.
 *   - A ToUnicode CMap mapping every code straight back to itself, which is
 *     what viewers use for search and copy.
 *   - No embedded glyphs. The text is invisible, so what it would look like is
 *     irrelevant; the viewer only needs the widths, which `/DW` supplies.
 *
 * Right-to-left words are written in visual order (reversed, but for the
 * numbers and Latin letters in them), because PDF text extraction reads glyphs
 * by position and re-applies the bidi algorithm to get back to logical order.
 */

import { ascii, concat } from './bytes';

/**
 * @typedef {object} PdfWord
 * @property {string} text
 * @property {{x0: number, y0: number, x1: number, y1: number}} bbox  in image pixels
 *
 * @typedef {object} PdfPage
 * @property {{bytes: Uint8Array, width: number, height: number}} image  JPEG bytes
 * @property {PdfWord[]} words  boxes in the coordinate space of `image`
 */

/** Glyph advance in text space units (1/1000 em) declared for every code. */
const GLYPH_WIDTH = 500;

/** Characters from a right-to-left script. */
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/** Marks for the direction of text. A page has no picture of them. */
const DIRECTION_MARK = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g;

/** What a right-to-left word is made of: Latin words and numbers, which keep their direction, and single characters. */
const PARTS = /[0-9A-Za-z]*[A-Za-z][0-9A-Za-z]*(?:[-._@/:&+]+[0-9A-Za-z]+)*|[0-9]+(?:[.,:/][0-9]+)*|./gsu;

/** A word as it stands on the page, from left to right, and the space that keeps it from the next one. */
const onPage = (word) => (RTL_CHAR.test(word) ? ` ${word.match(PARTS).reverse().join('')}` : `${word} `);

/**
 * Resolution assumed for a page image, chosen so that the page comes out at
 * roughly A4 whatever the pixel count. A 2480px-tall scan is 212 DPI here and
 * a 1200px phone photo 103 DPI; both produce a sensibly sized page.
 */
function pointsPerPixel(image) {
  const longestEdgeInches = 11.69;
  const dpi = Math.max(72, Math.max(image.width, image.height) / longestEdgeInches);
  return 72 / dpi;
}

/**
 * Build a searchable PDF.
 *
 * @param {PdfPage[]} pages
 * @param {{title?: string, producer?: string}} [meta]
 * @returns {Uint8Array}
 */
export function buildSearchablePdf(pages, { title = 'OCR', producer = 'Uyghur OCR' } = {}) {
  if (!pages?.length) throw new Error('buildSearchablePdf: no pages');

  /** @type {Array<Uint8Array>} object bodies, 1-indexed by position + 1 */
  const objects = [];
  const reserve = () => {
    objects.push(null);
    return objects.length;
  };
  const set = (id, body) => { objects[id - 1] = body; };

  const catalogId = reserve();
  const pagesId = reserve();
  const fontId = reserve();
  const cidFontId = reserve();
  const toUnicodeId = reserve();
  const descriptorId = reserve();
  const infoId = reserve();

  set(fontId, ascii(
    `<< /Type /Font /Subtype /Type0 /BaseFont /GlyphLessFont /Encoding /Identity-H`
    + ` /DescendantFonts [${cidFontId} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`,
  ));
  set(cidFontId, ascii(
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /GlyphLessFont`
    + ` /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>`
    + ` /FontDescriptor ${descriptorId} 0 R /DW ${GLYPH_WIDTH} /CIDToGIDMap /Identity >>`,
  ));
  set(toUnicodeId, stream(ascii(TO_UNICODE_CMAP)));
  set(descriptorId, ascii(
    `<< /Type /FontDescriptor /FontName /GlyphLessFont /Flags 5 /FontBBox [0 0 ${GLYPH_WIDTH} 1000]`
    + ` /ItalicAngle 0 /Ascent 1000 /Descent 0 /CapHeight 1000 /StemV 80 >>`,
  ));
  set(infoId, ascii(
    `<< /Title ${pdfTextString(title)} /Producer ${pdfTextString(producer)}`
    + ` /CreationDate (D:${pdfDate(new Date())}) >>`,
  ));

  const pageIds = [];
  for (const page of pages) {
    const pageId = reserve();
    const contentId = reserve();
    const imageId = reserve();
    pageIds.push(pageId);

    const { image } = page;
    const scale = pointsPerPixel(image);
    const width = round(image.width * scale);
    const height = round(image.height * scale);

    set(imageId, stream(image.bytes,
      `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height}`
      + ` /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`));

    const content = [
      `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`,
      textLayer(page.words ?? [], { scale, pageHeight: height }),
    ].join('\n');
    set(contentId, stream(ascii(content)));

    set(pageId, ascii(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${width} ${height}]`
      + ` /Resources << /Font << /F0 ${fontId} 0 R >> /XObject << /Im0 ${imageId} 0 R >> >>`
      + ` /Contents ${contentId} 0 R >>`,
    ));
  }

  set(pagesId, ascii(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
  ));
  set(catalogId, ascii(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`));

  return serialize(objects, { rootId: catalogId, infoId });
}

/**
 * The invisible text for one page.
 *
 * Each word is scaled horizontally (Tz) to exactly fill its box, so a search
 * hit highlights the word on the image rather than some approximation of it.
 */
export function textLayer(words, { scale, pageHeight }) {
  const ops = ['BT', '3 Tr'];

  for (const word of words) {
    const text = (word.text ?? '').replace(DIRECTION_MARK, '').trim();
    if (!text) continue;

    const box = normalize(word.bbox);
    const boxWidth = (box.x1 - box.x0) * scale;
    const boxHeight = (box.y1 - box.y0) * scale;
    if (boxWidth <= 0 || boxHeight <= 0) continue;

    // A trailing space keeps words apart when the text is copied out.
    const units = utf16Units(onPage(text));
    const fontSize = boxHeight;
    const naturalWidth = (units.length * GLYPH_WIDTH * fontSize) / 1000;
    const horizontalScale = (boxWidth / naturalWidth) * 100;

    ops.push(
      `/F0 ${round(fontSize)} Tf`,
      `${round(horizontalScale)} Tz`,
      `1 0 0 1 ${round(box.x0 * scale)} ${round(pageHeight - box.y1 * scale)} Tm`,
      `<${units.map((u) => u.toString(16).padStart(4, '0')).join('')}> Tj`,
    );
  }

  ops.push('ET');
  return ops.join('\n');
}

const TO_UNICODE_CMAP = [
  '/CIDInit /ProcSet findresource begin',
  '12 dict begin',
  'begincmap',
  '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
  '/CMapName /Adobe-Identity-UCS def',
  '/CMapType 2 def',
  '1 begincodespacerange',
  '<0000> <FFFF>',
  'endcodespacerange',
  '1 beginbfrange',
  '<0000> <FFFF> <0000>',
  'endbfrange',
  'endcmap',
  'CMapName currentdict /CMap defineresource pop',
  'end',
  'end',
].join('\n');

function stream(bytes, dict = '') {
  return concat([
    ascii(`<< ${dict ? `${dict} ` : ''}/Length ${bytes.length} >>\nstream\n`),
    bytes,
    ascii('\nendstream'),
  ]);
}

function serialize(objects, { rootId, infoId }) {
  // The binary comment on line two tells transfer tools this is not text.
  const chunks = [ascii('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
  let offset = chunks[0].length;
  const offsets = [];

  objects.forEach((body, index) => {
    offsets.push(offset);
    const chunk = concat([ascii(`${index + 1} 0 obj\n`), body, ascii('\nendobj\n')]);
    chunks.push(chunk);
    offset += chunk.length;
  });

  const xref = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root ${rootId} 0 R /Info ${infoId} 0 R >>`,
    'startxref',
    String(offset),
    '%%EOF',
  ].join('\n');
  chunks.push(ascii(`${xref}\n`));

  return concat(chunks);
}

/** UTF-16BE hex string with BOM, for PDF text outside content streams. */
function pdfTextString(text) {
  const units = utf16Units(String(text));
  return `<FEFF${units.map((u) => u.toString(16).padStart(4, '0')).join('').toUpperCase()}>`;
}

function utf16Units(text) {
  const units = [];
  for (let i = 0; i < text.length; i++) units.push(text.charCodeAt(i));
  return units;
}

function pdfDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`
    + `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function normalize(box) {
  return {
    x0: Math.min(box.x0, box.x1),
    y0: Math.min(box.y0, box.y1),
    x1: Math.max(box.x0, box.x1),
    y1: Math.max(box.y0, box.y1),
  };
}

function round(value) {
  return Math.round(value * 100) / 100;
}
