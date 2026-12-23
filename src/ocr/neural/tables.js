/**
 * Tables: in which row and column stands what?
 *
 * For reading it is enough to know what comes after what (order.js, cells.js).
 * To give a table back as a table, in Word for example, its columns have to be
 * known: strips of white that run down between them, wherever a row is read
 * across. A row ends at the next printed border, or, where there are none, with
 * the line.
 *
 * Text must never be taken for a table: a table that comes out as lines of text can
 * still be read. So a few rows need wide strips between their columns, and many rows
 * narrow ones.
 *
 * Pure geometry, tested with drawn pages.
 *
 * @typedef {import('./level').LevelLine} LevelLine
 * @typedef {LevelLine & {from: number, to: number, rule: boolean, isLeader?: boolean}} Piece  see layOut;
 *   isLeader: dots that lead from one column to the next
 * @typedef {{from: number, to: number}} Edge  the white between two columns
 * @typedef {{lines: LevelLine[], isSure: boolean}} Row  isSure: borders tell that it belongs to the table
 *
 * @typedef {object} CellPart  a stretch of a box that stands in one cell
 * @property {number} from    in pixels, from the left end of the box
 * @property {number} to
 * @property {number} table   which table of the page, from 0
 * @property {number} row
 * @property {number} column  0 is the one read first
 */
import { bandsOf } from './cells';
import { followWhite, middleOf, overlap, passes, wordBefore } from './gutters';
import { median, rowsOf } from './level';

/** The white between two columns: through at least so many rows, and so wide (line heights). */
const STRIPS = [[12, 0.2], [9, 0.3], [6, 0.5], [5, 0.6], [4, 1.2], [3, 2]];

/** In a grid of printed borders no text is set to a full width, whose wide spaces stand above each other by chance. */
const GRID_STRIPS = [[12, 0.2], [9, 0.3], [6, 0.4], [4, 0.5], [3, 0.6], [2, 0.8]];

/** In a grid at least this share of the lines has a border above or below. */
const IN_GRID = 1 / 3;

/** Rows at its end where only one cell is filled show no white: in a grid they have no more lines than the
 * first, in a table with few borders there are no more of them than the second. */
const CLOSED_LINES = 3;
const LAST_ROWS = 2;

/** White is the same strip, or lies at an edge, if they share this much of the narrower one. */
const SAME = 0.5;

/** Parts of a table are no more than this many line heights apart, or have the same columns and one row between them: a heading across all of them. */
const INTERRUPTED = 3;
const HEADINGS = 1;

/** Text lies across the white between two columns in no more than this share of the rows. */
const CROSSED = 1 / 5;

/** Between two columns there is this many times as much white as between two words, which is so much where no cell has two (line heights). */
const WIDER = 1.5;
const WORD_SPACE = 0.27;

/** On a line of text all spaces are much alike: the widest is more than this share of the one that would be the white between columns. */
const LIKE_TEXT = 0.7;

/** Two columns, the first narrower than this (line heights) and the other longer than that: a list with numbers. */
const NUMBERS = 3;
const LIST_TEXT = 5.5;

/** So many rows have something in two columns or more, in a grid and elsewhere. */
const GRID_ROWS = 2;
const ROWS = 3;

const isAt = (edge, space) => overlap(edge, space) > SAME * (edge.to - edge.from);
const isSame = (a, b) => overlap(a, b) > SAME * Math.min(a.to - a.from, b.to - b.from);
const byHeight = (a, b) => a.y - b.y;

/**
 * @param {LevelLine[]} lines  what is read row by row, from top to bottom
 * @param {Piece[]} ink        the pieces of all lines
 * @param {number} [first]     number of the first table
 * @returns {Map<number, CellPart[]>}  for each box of a table, by its index
 */
export function tablesOf(lines, ink, first = 0) {
  const boxes = new Set(lines.map((line) => line.index));
  const words = ink.filter((piece) => !piece.rule && !piece.isLeader && boxes.has(piece.index));
  const height = median(lines.map((line) => line.height));
  const { borders, bands } = bandsOf(lines);
  const found = new Map();
  let table = first;
  // Borders tell most: grids come first.
  for (const isGrid of borders.length ? [true, false] : [false]) {
    const isLeft = ({ index }) => !found.has(index);
    const left = words.filter(isLeft);
    const strips = isGrid ? stripsOf(left, GRID_STRIPS) : withoutText(stripsOf(left, STRIPS), left);
    for (const part of together(strips, rowsOf(lines), height)) {
      const rows = rowsIn(part, borders, bands.map((band) => ({ ...band, lines: band.lines.filter(isLeft) })), isGrid);
      const cells = cellsIn(rows, edgesOf(part.strips), words, height, isGrid);
      for (const { index, ...cell } of cells) found.set(index, [...(found.get(index) ?? []), { ...cell, table }]);
      if (cells.length) table += 1;
    }
  }
  return found;
}

/** All strips of white between these words that are high and wide enough. */
function stripsOf(words, kinds) {
  const usual = median(words.map((word) => word.height));
  const strips = [];
  for (const [rows, width] of kinds) {
    words.forEach((word, i) => {
      const before = wordBefore(words, i);
      const least = width * Math.max(word.height, usual);
      if (!before || word.x0 - before.x1 < least) return;
      const space = { from: before.x1, to: word.x0 };
      if (strips.some((s) => overlap(s.strip, space) > 0 && passes(s, word))) return;
      const strip = followWhite(words, i, space, least);
      if (strip.rows >= rows) strips.push(strip);
    });
  }
  return strips;
}

/**
 * A strip may run on into the text above or below, where a space between two words
 * stands in its way by chance: but there it is no wider than the others on the line.
 */
function withoutText(strips, words) {
  const usual = median(words.map((word) => word.height));
  const texts = textsOf(words);
  const isSpaceOf = ({ strip }) => (space) => isAt(strip, space);
  return strips.map((one) => {
    const here = texts.filter((text) => passes(one, text[0]));
    const isClear = (text) => {
      const spaces = spacesIn(text);
      const own = spaces.find(isSpaceOf(one));
      const others = spaces.filter((space) => !strips.some((other) => isSpaceOf(other)(space)));
      return own && Math.max(0, ...others.map(widthOf)) <= LIKE_TEXT * widthOf(own);
    };
    const rows = here.slice(...span(here, isClear));
    if (!rows.length) return { ...one, rows: 0 };
    // Without those lines it is wider.
    const { from, to } = one.strip;
    const [left, right] = [(word) => middleOf(word) < from, (word) => middleOf(word) > to].map((isThere) => rows.flat().filter(isThere));
    return {
      strip: { from: Math.max(...left.map((word) => Math.min(word.x1, from))), to: Math.min(...right.map((word) => Math.max(word.x0, to))) },
      rows: rows.filter((text) => spacesIn(text).some(isSpaceOf(one))).length,
      top: rows[0][0].y,
      bottom: rows[rows.length - 1][0].y,
    };
  }).filter(({ strip, rows }) => STRIPS.some(([least, width]) => rows >= least && widthOf(strip) >= width * usual));
}

/** The lines of text these words make, from top to bottom, each from left to right. */
const textsOf = (words) => rowsOf([...words].sort(byHeight)).map((text) => text.sort((a, b) => a.x0 - b.x0));

/** Strips that stand side by side, or go on below each other, belong to one table. */
function together(strips, rows, height) {
  const parts = [];
  for (const { top, bottom, ...rest } of [...strips].sort((a, b) => a.top - b.top)) {
    const goesOn = (part) => {
      if (top - part.bottom < INTERRUPTED * height) return true;
      const between = rows.filter(([{ y }]) => y > part.bottom && y < top).length;
      return between <= HEADINGS && part.strips.some(({ strip }) => isSame(strip, rest.strip));
    };
    const part = parts.find(goesOn);
    if (part) {
      part.bottom = Math.max(part.bottom, bottom);
      part.strips.push(rest);
    } else parts.push({ top, bottom, strips: [rest] });
  }
  return parts;
}

/** Where columns may meet: the white that is left by all strips in the same place. */
function edgesOf(strips) {
  const edges = [];
  for (const { strip } of [...strips].sort((a, b) => b.rows - a.rows)) {
    const same = edges.find((edge) => isSame(edge, strip));
    if (same) Object.assign(same, { from: Math.max(same.from, strip.from), to: Math.min(same.to, strip.to) });
    else edges.push({ ...strip });
  }
  return edges;
}

/**
 * The rows of a table, from top to bottom.
 * @returns {Row[]}
 */
function rowsIn(part, borders, bands, isGrid) {
  const isHere = (row) => row.some((line) => passes(part, line));
  const open = ({ lines }) => rowsOf(lines).filter(isHere).map((row) => ({ lines: row, isSure: false }));
  if (!borders.length) return open(bands[0]);

  const inner = bands.slice(1, -1);
  let from = 0;
  let to = inner.length;
  while (from < to && borders[from + 1] < part.top) from += 1;
  while (to > from && borders[to - 1] > part.bottom) to -= 1;
  const isClosed = ({ lines }) => lines.length > 0 && rowsOf(lines).length <= CLOSED_LINES
    && [-1, 1].every((way) => lines.some((line) => line.borders.some((y) => (y - line.y) * way > 0)));
  while (isGrid && from > 0 && isClosed(inner[from - 1])) from -= 1;
  while (isGrid && to < inner.length && isClosed(inner[to])) to += 1;

  const here = inner.slice(from, to);
  const lines = here.flatMap((band) => band.lines);
  if (isGrid && lines.filter((line) => line.borders.length).length < IN_GRID * lines.length) return [];
  // Where cells hold several lines, all between two borders is one row.
  let rows = here.some((band) => band.cells.length) ? here.map((band) => band.lines).filter((row) => row.length) : rowsOf(lines);
  if (!isGrid) {
    const [top, bottom] = span(rows, isHere);
    rows = rows.slice(top > LAST_ROWS ? top : 0, rows.length - bottom > LAST_ROWS ? bottom : rows.length);
  }
  return [
    ...(from ? [] : open(bands[0])), ...rows.map((row) => ({ lines: row, isSure: true })), ...(to < inner.length ? [] : open(bands[bands.length - 1])),
  ];
}

/**
 * Cut the lines of each row where the columns meet.
 * @param {Row[]} rows
 * @param {Edge[]} maybe    where they may
 * @param {Piece[]} words
 * @returns {Array<CellPart & {index: number}>}  nothing, if this is no table
 */
function cellsIn(rows, maybe, words, height, isGrid) {
  // The lines of text in each row, each as its words from left to right.
  const texts = rows.map(({ lines }) => {
    const own = new Set(lines.map((line) => line.index));
    return textsOf(words.filter((word) => own.has(word.index)));
  });
  // Text above and below the borders has no say about the columns.
  const hasSure = rows.some((row) => row.isSure);
  const sure = texts.filter((_, i) => rows[i].isSure === hasSure).flat();
  const wordSpace = median(sure.flatMap(spacesIn).filter((space) => !maybe.some((edge) => isAt(edge, space))).map(widthOf)) || WORD_SPACE * height;
  const edges = sureEdges(maybe, sure, wordSpace);
  const isCut = (space) => edges.some((edge) => isAt(edge, space));
  const isWide = (space) => widthOf(space) > WIDER * wordSpace;

  const isRow = (_, i) => {
    if (rows[i].isSure) return true;
    const cuts = texts[i].flatMap(spacesIn).filter(isCut);
    return cuts.length > 0 && (hasSure ? cuts.every(isWide) && !edges.some((edge) => texts[i].some((text) => isAcross(text, edge))) : cuts.some(isWide));
  };
  const [from, to] = span(rows, isRow);
  if (!edges.length || from === to) return [];

  const cells = texts.slice(from, to).flatMap((row, at) => {
    const parts = [];
    for (const word of row.flatMap((text) => [...text].reverse())) {
      const last = parts[parts.length - 1];
      if (last && last.index === word.index && !isCut({ from: word.x1, to: last.x0 })) {
        Object.assign(last, { from: Math.min(last.from, word.from), to: Math.max(last.to, word.to), x0: word.x0 });
      } else parts.push({ index: word.index, from: word.from, to: word.to, x0: word.x0, x1: word.x1 });
    }
    // What lies across several columns stands in the first of them.
    return parts.map((part) => ({ ...part, row: at, column: edges.filter((edge) => (edge.from + edge.to) / 2 > part.x1 - height / 4).length }));
  });

  const columnsIn = (row) => new Set(cells.filter((cell) => cell.row === row).map((cell) => cell.column)).size;
  if (texts.slice(from, to).filter((_, row) => columnsIn(row) > 1).length < (isGrid ? GRID_ROWS : ROWS)) return [];
  const lengthOf = (column) => median(cells.filter((cell) => cell.column === column).map((cell) => cell.x1 - cell.x0)) / height;
  if (!isGrid && edges.length === 1 && lengthOf(0) < NUMBERS && lengthOf(1) > LIST_TEXT) return [];
  return cells.map(({ index, from: start, to: end, row, column }) => ({ index, from: start, to: end, row, column }));
}

/** Where the first of them stands for which this holds, and where the last one ends: nowhere, if there is none. */
function span(items, holds) {
  const held = items.map((item, i) => Boolean(holds(item, i)));
  return held.includes(true) ? [held.indexOf(true), held.lastIndexOf(true) + 1] : [0, 0];
}

/** The white between the words of a line of text. */
const spacesIn = (text) => text.slice(1).map((word, i) => ({ from: text[i].x1, to: word.x0 }));
const widthOf = ({ from, to }) => to - from;

/** Does one of the words of this line of text lie across an edge? */
const isAcross = (text, edge) => ![
  { from: -Infinity, to: text[0].x0 }, ...spacesIn(text), { from: text[text.length - 1].x1, to: Infinity },
].some((space) => isAt(edge, space));

/**
 * Where columns do meet.
 * @param {Edge[]} maybe
 * @param {Piece[][]} texts  the lines of text in the table
 * @param {number} wordSpace  the usual white between two words
 * @returns {Edge[]}  from the column read first to the last
 */
function sureEdges(maybe, texts, wordSpace) {
  const crossed = new Map(maybe.map((edge) => [edge, texts.filter((text) => isAcross(text, edge)).length]));
  let edges = maybe.filter((edge) => crossed.get(edge) <= Math.max(1, CROSSED * texts.length))
    .sort((a, b) => crossed.get(a) - crossed.get(b) || widthOf(b) - widthOf(a))
    // Two with nothing between them are one.
    .filter((edge, i, all) => !all.slice(0, i).some((other) => {
      const between = { from: Math.min(edge.to, other.to), to: Math.max(edge.from, other.from) };
      return !texts.flat().some((word) => middleOf(word) > between.from && middleOf(word) < between.to);
    }));
  // Where one cell is longer than the others, a space between its words may stand in the white by chance.
  for (let before = 0; before !== edges.length;) {
    before = edges.length;
    const spaces = texts.flatMap(spacesIn).map((space) => ({ width: widthOf(space), at: edges.filter((edge) => isAt(edge, space)) }));
    edges = edges.filter((edge) => median(spaces.filter(({ at }) => at.length === 1 && at[0] === edge).map(({ width }) => width)) > WIDER * wordSpace);
  }
  return edges.sort((a, b) => b.from - a.from);
}
