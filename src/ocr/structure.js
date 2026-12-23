/**
 * Document structure from OCR geometry: headings, paragraphs and tables.
 *
 * Tesseract returns lines with boxes but no notion of what they are. A Word
 * export, a Markdown preview or a search index all want more: which lines are
 * a heading, where a paragraph ends, and which run of lines is really a table
 * whose cells must stay apart. This module infers that from geometry alone,
 * conservatively — when a cue is weak it falls back to "paragraph", because a
 * paragraph wrongly split is a nuisance but prose wrongly turned into a table
 * is unreadable.
 *
 * Cues, all relative to the page's own median line height H:
 *   heading    line at least 1.3 × H tall, short, not inside a table
 *   paragraph  break on a vertical gap > leading + 0.5 H, after a line that
 *              ends well short of the column edge, before an indented line,
 *              or when the flow jumps (new column, back up the page)
 *   table      ≥ 2 consecutive lines whose words split at the same wide
 *              horizontal gaps (> 1.2 H and well above the line's word gap);
 *              justified prose stretches every gap evenly, so it does not
 *              qualify
 *
 * Input lines are in reading order and carry word boxes: OCR result lines or
 * the editor's document lines both work. Direction decides which edge a line
 * starts from and the cell order of tables.
 */

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const height = (b) => b.y1 - b.y0;
const usable = (b) => b && b.x1 > b.x0 && b.y1 > b.y0;

/** @typedef {{x0:number,y0:number,x1:number,y1:number}} Box */
/**
 * @typedef {{type: 'heading', level: 1|2, text: string}
 *   | {type: 'paragraph', text: string}
 *   | {type: 'table', rows: string[][]}} StructureBlock
 */

/** Text of a line: its words in their stored (reading) order. */
function lineText(line) {
  if (line.words?.length) return line.words.map((w) => w.text).filter(Boolean).join(' ').trim();
  return String(line.text ?? '').trim();
}

/** Horizontal gaps between neighbouring words of a line, left to right. */
function wordGaps(line) {
  const words = (line.words ?? []).filter((w) => usable(w.bbox) && w.text?.trim());
  const byX = [...words].sort((a, b) => a.bbox.x0 - b.bbox.x0);
  const gaps = [];
  for (let i = 1; i < byX.length; i++) {
    gaps.push({ from: byX[i - 1].bbox.x1, to: byX[i].bbox.x0, size: byX[i].bbox.x0 - byX[i - 1].bbox.x1 });
  }
  return gaps;
}

/**
 * Where a line splits into table cells, as x positions in image space, or
 * an empty array if it has no qualifying gaps.
 *
 * `typicalGap` is the page's ordinary space between words. It must come from
 * the page, not the line: a row of one-word cells has only wide gaps, so its
 * own median would hide every one of them.
 */
export function cellBoundaries(line, lineHeight, typicalGap = 0.3 * lineHeight) {
  const gaps = wordGaps(line);
  if (!gaps.length) return [];
  const minimum = Math.max(1.2 * lineHeight, 2.5 * typicalGap);
  return gaps.filter((g) => g.size > minimum).map((g) => (g.from + g.to) / 2);
}

/** Two rows belong to the same table if their boundaries line up one to one. */
function sameColumns(a, b, tolerance) {
  return a.length > 0 && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tolerance);
}

function splitCells(line, boundaries, direction) {
  const cells = Array.from({ length: boundaries.length + 1 }, () => []);
  for (const word of line.words ?? []) {
    if (!word.text?.trim()) continue;
    const mid = usable(word.bbox) ? (word.bbox.x0 + word.bbox.x1) / 2 : 0;
    let index = boundaries.findIndex((x) => mid < x);
    if (index === -1) index = boundaries.length;
    cells[index].push(word.text); // stored order within a cell is reading order
  }
  const texts = cells.map((c) => c.join(' ').trim());
  return direction === 'rtl' ? texts.reverse() : texts;
}

/**
 * Tesseract often returns one table row as several "lines" — a cell or two
 * at a time — that sit at the same height side by side. Consecutive lines
 * that overlap vertically by most of their height and not at all horizontally
 * are put back together, words ordered for the script direction, so the row
 * keeps all its cells.
 */
function rejoinSplitRows(items, direction) {
  const out = [];
  for (const item of items) {
    const prev = out[out.length - 1];
    if (prev) {
      const a = prev.box;
      const b = item.box;
      const vertical = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      const horizontal = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      if (vertical >= 0.6 * Math.min(height(a), height(b)) && horizontal <= 0) {
        const words = [...(prev.line.words ?? []), ...(item.line.words ?? [])]
          .sort((p, q) => (direction === 'rtl' ? q.bbox.x1 - p.bbox.x1 : p.bbox.x0 - q.bbox.x0));
        const box = {
          x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
        };
        const line = { bbox: box, words };
        out[out.length - 1] = { line, text: lineText(line) || `${prev.text} ${item.text}`, box };
        continue;
      }
    }
    out.push(item);
  }
  return out;
}

/**
 * Infer structure from lines in reading order.
 *
 * @param {Array<{bbox: Box, words?: Array<{text: string, bbox: Box, cell?: import('./types').OcrCell}>, text?: string}>} lines
 * @param {{direction?: 'rtl'|'ltr', seekTables?: boolean}} [options]  seekTables: look for
 *   tables. The line reader has done that better: it saw the printed borders. Its words
 *   say in which cell they stand
 * @returns {StructureBlock[]}
 */
export function detectStructure(lines, { direction = 'rtl', seekTables = true } = {}) {
  const parts = [];
  for (const line of lines ?? []) {
    const table = line.words?.find((word) => word.cell)?.cell.table;
    const last = parts[parts.length - 1];
    if (last && last.table === table) last.lines.push(line);
    else parts.push({ table, lines: [line] });
  }
  return parts.flatMap((part) => (part.table === undefined ? structureOf(part.lines, direction, seekTables) : fromCells(part.lines)));
}

const LEADER = /^[.…]+$/;

/** The table made of words that say in which cell they stand. Something else may stand between two parts of it: then each begins with its own rows. */
function fromCells(lines) {
  const rows = [];
  for (const { words } of lines) {
    let at = words.find((word) => word.cell).cell;
    for (const { text, cell } of words) {
      at = cell ?? at;
      // What stands in no cell stays with the word before it, but for the dots that lead from one column to the next.
      if (!text?.trim() || (!cell && LEADER.test(text))) continue;
      rows[at.row] ??= [];
      (rows[at.row][at.column] ??= []).push(text);
    }
  }
  const filled = rows.filter(Boolean);
  const columns = Math.max(0, ...filled.map((row) => row.length));
  return columns ? [{ type: 'table', rows: filled.map((row) => Array.from({ length: columns }, (_, i) => (row[i] ?? []).join(' '))) }] : [];
}

/** The structure of lines in which no table is known. */
function structureOf(lines, direction, seekTables) {
  const items = rejoinSplitRows(
    lines
      .map((line) => ({ line, text: lineText(line), box: line.bbox }))
      .filter((item) => item.text && usable(item.box)),
    direction,
  );
  if (!items.length) return [];

  const H = median(items.map((i) => height(i.box)));
  const leading = Math.max(0, median(
    items.slice(1).map((it, k) => it.box.y0 - items[k].box.y1).filter((g) => g >= 0),
  ));

  // ── Tables: runs of rows sharing the same wide gaps. ─────────────────────
  const pageGap = median(items.flatMap((i) => wordGaps(i.line).map((g) => g.size)).filter((g) => g > 0));
  // Capped at half a line height: ordinary word spacing never exceeds that, and
  // on a page that is mostly table the median would otherwise be a cell gap.
  const typicalGap = Math.min(pageGap || 0.3 * H, 0.5 * H);
  const boundaries = items.map((i) => (seekTables ? cellBoundaries(i.line, H, typicalGap) : []));
  const tableOf = new Array(items.length).fill(-1);
  const tables = [];
  for (let i = 0; i < items.length;) {
    let j = i + 1;
    while (j < items.length && sameColumns(boundaries[i], boundaries[j], 1.5 * H)) j++;
    if (j - i >= 2) {
      // Average the boundaries over the run so every row splits the same way.
      const cols = boundaries[i].map((_, c) => median(boundaries.slice(i, j).map((b) => b[c])));
      const rows = items.slice(i, j).map((it) => splitCells(it.line, cols, direction));
      tables.push({ type: 'table', rows });
      for (let k = i; k < j; k++) tableOf[k] = tables.length - 1;
      i = j;
    } else {
      i++;
    }
  }

  // ── Flow regions: columns found from where each line sits. ───────────────
  // A region is a run of lines that keep moving down and overlap horizontally.
  const region = new Array(items.length).fill(0);
  for (let k = 1; k < items.length; k++) {
    const a = items[k - 1].box;
    const b = items[k].box;
    const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const jumped = b.y0 < a.y0 - 0.5 * H || overlap < 0.3 * Math.min(a.x1 - a.x0, b.x1 - b.x0);
    region[k] = region[k - 1] + (jumped ? 1 : 0);
  }
  const extent = new Map();
  items.forEach((it, k) => {
    const e = extent.get(region[k]) ?? { left: Infinity, right: -Infinity };
    e.left = Math.min(e.left, it.box.x0);
    e.right = Math.max(e.right, it.box.x1);
    extent.set(region[k], e);
  });

  /** How far a line falls short of the edge where lines end / start. */
  const shortfall = (k) => {
    const { left, right } = extent.get(region[k]);
    const box = items[k].box;
    return direction === 'rtl' ? box.x0 - left : right - box.x1;
  };
  const indent = (k) => {
    const { left, right } = extent.get(region[k]);
    const box = items[k].box;
    return direction === 'rtl' ? right - box.x1 : box.x0 - left;
  };
  const width = (k) => {
    const { left, right } = extent.get(region[k]);
    return right - left;
  };

  // Word height as well as line height: a line box inflates when one glyph or
  // mark is boxed generously, but the median word in a real heading is tall too.
  const wordHeight = (k) => {
    const hs = (items[k].line.words ?? []).filter((w) => usable(w.bbox)).map((w) => height(w.bbox));
    return hs.length ? median(hs) : height(items[k].box);
  };
  const typicalWordHeight = median(items.map((_, k) => wordHeight(k)));
  const isHeading = (k) => tableOf[k] === -1
    && height(items[k].box) >= 1.3 * H
    && wordHeight(k) >= 1.25 * typicalWordHeight
    && items[k].text.split(/\s+/).length <= 12;

  // ── Walk the lines, emitting blocks. ─────────────────────────────────────
  const blocks = [];
  let paragraph = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
    paragraph = [];
  };

  for (let k = 0; k < items.length; k++) {
    if (tableOf[k] !== -1) {
      flush();
      if (k === 0 || tableOf[k - 1] !== tableOf[k]) blocks.push(tables[tableOf[k]]);
      continue;
    }

    if (isHeading(k)) {
      flush();
      const level = height(items[k].box) >= 1.6 * H ? 1 : 2;
      const previous = blocks[blocks.length - 1];
      // Consecutive heading lines of one size are one wrapped heading.
      if (k > 0 && isHeading(k - 1) && previous?.type === 'heading' && previous.level === level
          && region[k] === region[k - 1]) {
        previous.text += ` ${items[k].text}`;
      } else {
        blocks.push({ type: 'heading', level, text: items[k].text });
      }
      continue;
    }

    if (paragraph.length) {
      const prev = items[k - 1].box;
      const gap = items[k].box.y0 - prev.y1;
      const breakHere = region[k] !== region[k - 1]
        || gap > leading + 0.5 * H
        || shortfall(k - 1) > 0.15 * width(k - 1)
        || indent(k) > Math.max(1.5 * H, 0.04 * width(k));
      if (breakHere) flush();
    }
    paragraph.push(items[k].text);
  }
  flush();
  return blocks;
}

const escapeCell = (text) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/**
 * Render blocks as Markdown. Tables use the first row as the header row,
 * which GitHub-flavoured Markdown requires.
 *
 * @param {StructureBlock[]} blocks
 * @returns {string}
 */
export function structureToMarkdown(blocks) {
  return (blocks ?? [])
    .map((block) => {
      if (block.type === 'heading') return `${'#'.repeat(block.level)} ${block.text}`;
      if (block.type === 'table') {
        const columns = Math.max(...block.rows.map((r) => r.length));
        const row = (cells) => `| ${Array.from({ length: columns }, (_, i) => escapeCell(cells[i] ?? '')).join(' | ')} |`;
        const [header, ...rest] = block.rows;
        return [row(header), `|${' --- |'.repeat(columns)}`, ...rest.map(row)].join('\n');
      }
      return block.text;
    })
    .join('\n\n');
}

/**
 * Plain text with paragraph breaks as blank lines — what a .txt export or a
 * search index wants.
 *
 * @param {StructureBlock[]} blocks
 */
export function structureToText(blocks) {
  return (blocks ?? [])
    .map((block) => (block.type === 'table' ? block.rows.map((r) => r.join('\t')).join('\n') : block.text))
    .join('\n\n');
}
