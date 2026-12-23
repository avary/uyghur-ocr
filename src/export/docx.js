/**
 * Word (.docx) export of structured OCR text.
 *
 * Written directly as Office Open XML into the existing ZIP writer — no
 * dependency, and the output is small and predictable. The input is the block
 * list from `ocr/structure.js` (headings, paragraphs, tables), one list per
 * page, with a page break between pages.
 *
 * Right-to-left paragraphs get `w:bidi` and their runs `w:rtl`, and RTL
 * tables `w:bidiVisual`, so Word lays them out from the right instead of
 * flipping punctuation to the wrong end of the line. Direction is decided per
 * paragraph from its text, so a mixed Uyghur/English document comes out right.
 * The XML parts mirror the aiocr app's Markdown → DOCX writer.
 */

import { createZip } from './zip';

/** Strong right-to-left characters: Arabic script blocks and Hebrew. */
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHAR = /[A-Za-z\u00C0-\u024F\u0400-\u04FF]/;

/** First strong character decides, as in the Unicode bidi algorithm. */
export function isRtl(text) {
  for (const ch of String(text ?? '')) {
    if (RTL_CHAR.test(ch)) return true;
    if (LTR_CHAR.test(ch)) return false;
  }
  return false;
}

/**
 * @param {Array<Array<import('../ocr/structure').StructureBlock>>} pages
 * @param {{title?: string, date?: Date}} [options]
 * @returns {Uint8Array}
 */
export function buildDocx(pages, { title = 'OCR', date = new Date() } = {}) {
  const body = (pages ?? [])
    .map((blocks, index) => (index > 0 ? PAGE_BREAK : '') + (blocks ?? []).map(renderBlock).join(''))
    .join('');

  const document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + `<w:body>${body || '<w:p/>'}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>`
    + '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>'
    + '</w:sectPr></w:body></w:document>';

  return createZip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'docProps/core.xml', data: coreProps(title, date) },
    { name: 'word/document.xml', data: document },
    { name: 'word/styles.xml', data: STYLES },
    { name: 'word/_rels/document.xml.rels', data: DOCUMENT_RELS },
  ], { date });
}

const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

function renderBlock(block) {
  if (block.type === 'heading') return paragraph(block.text, `Heading${block.level === 1 ? 1 : 2}`);
  if (block.type === 'table') return table(block.rows);
  return paragraph(block.text);
}

/** A right-to-left paragraph begins on the right by itself. `w:jc` "right" would mean the end of its lines there: the left side. */
function paragraph(text, style) {
  const rtl = isRtl(text);
  const pPr = `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${rtl ? '<w:bidi/>' : ''}</w:pPr>`;
  return `<w:p>${pPr}${textRun(text, '', rtl)}</w:p>`;
}

function textRun(text, props, rtl) {
  const rPr = props || rtl ? `<w:rPr>${props}${rtl ? '<w:rtl/>' : ''}</w:rPr>` : '';
  return `<w:r>${rPr}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
}

/** Widths in twentieths of a point: between the margins of an A4 page, and about those of a joined letter, of a digit or capital, and of the room beside the text in a cell. */
const TEXT_WIDTH = 11906 - 2 * 1440;
const LETTER = 110;
const DIGIT = 150;
const CELL_ROOM = 260;

/** A cell longer than this may run over several lines, so that the other columns get their share. */
const LONG_CELL = 45 * LETTER;

/** About how wide a text is on one line. */
const textWidth = (text) => [...text].reduce((sum, ch) => sum + (/[\p{Nd}\p{Lu}%№]/u.test(ch) ? DIGIT : LETTER), 0);

/** Each column is at least as wide as its longest word, and the rest is shared out by how long the cells are. */
function columnWidths(rows) {
  const columns = Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => rows.map((r) => String(r[i] ?? '')));
  const widest = (texts) => CELL_ROOM + Math.max(...texts.map(textWidth));
  const least = columns.map((texts) => widest(texts.flatMap((text) => text.split(/\s+/))));
  const most = columns.map((texts, i) => Math.max(least[i], Math.min(LONG_CELL, widest(texts))));
  const [needed, wanted] = [least, most].map((widths) => widths.reduce((a, b) => a + b, 0));
  const share = (TEXT_WIDTH - needed) / (wanted - needed);
  if (needed >= TEXT_WIDTH || wanted <= TEXT_WIDTH) {
    const [widths, sum] = needed >= TEXT_WIDTH ? [least, needed] : [most, wanted];
    return widths.map((width) => Math.floor((width * TEXT_WIDTH) / sum));
  }
  return least.map((width, i) => Math.floor(width + share * (most[i] - width)));
}

function table(rows) {
  if (!rows?.length) return '';
  const widths = columnWidths(rows);
  const rtl = isRtl(rows.flat().join(' '));
  const cell = (text, width, bold) => {
    const cellRtl = isRtl(text) || (rtl && !LTR_CHAR.test(text));
    return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr>`
      + `<w:p><w:pPr>${cellRtl ? '<w:bidi/>' : ''}</w:pPr>${textRun(text, bold ? '<w:b/><w:bCs/>' : '', cellRtl)}</w:p></w:tc>`;
  };
  const row = (cells, bold) => `<w:tr>${widths.map((width, i) => cell(cells[i] ?? '', width, bold)).join('')}</w:tr>`;
  const border = (side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`;
  return `<w:tbl><w:tblPr>${rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="5000" w:type="pct"/><w:tblBorders>`
    + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')
    + '</w:tblBorders></w:tblPr>'
    + `<w:tblGrid>${widths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>`
    + rows.map((r, i) => row(r, i === 0)).join('')
    + '</w:tbl><w:p/>';
}

/** XML 1.0 forbids most control characters; OCR text can carry them. */
function xml(text) {
  let out = '';
  for (const ch of String(text ?? '')) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) continue;
    out += ch;
  }
  return out.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function coreProps(title, date) {
  const when = date.toISOString().replace(/\.\d+Z$/, 'Z');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"'
    + ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"'
    + ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
    + `<dc:title>${xml(title)}</dc:title><dc:creator>Uyghur OCR</dc:creator>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${when}</dcterms:created>`
    + '</cp:coreProperties>';
}

const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
  + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
  + '<Default Extension="xml" ContentType="application/xml"/>'
  + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
  + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
  + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
  + '</Types>';

const ROOT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
  + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
  + '</Relationships>';

const DOCUMENT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
  + '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
  + '</Relationships>';

const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
  + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="ALKATIP Basma"/>'
  + '<w:sz w:val="22"/><w:szCs w:val="26"/></w:rPr></w:rPrDefault>'
  + '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
  + [1, 2].map((level) => `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/>`
    + '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
    + `<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${level - 1}"/></w:pPr>`
    + `<w:rPr><w:b/><w:bCs/><w:sz w:val="${36 - level * 4}"/><w:szCs w:val="${40 - level * 4}"/></w:rPr></w:style>`).join('')
  + '</w:styles>';
