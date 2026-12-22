/**
 * The sides of table cells: upright lines printed between lines of text.
 *
 * Two short cells are easily found as one line, and the side itself is read as a
 * bracket or an ا. So lines of text are cut there. But not every upright line is a
 * side. A speck of dust on the glass of a scanner draws a thin line down the whole
 * page, through words and all. What tells them apart: in a line of text over two cells
 * there is white beside the side, while such a streak touches a letter in most lines.
 *
 * Pure functions, tested with drawn pages.
 *
 * @typedef {import('./boxes').TiltedBox} TiltedBox
 *
 * @typedef {object} Side  an upright line, as seen in one line of text
 * @property {TiltedBox} box
 * @property {number} from  distances from the left end of the box; less than 0 is outside
 * @property {number} to
 * @property {number} x     its middle, on the page
 * @property {number} y
 */
import { glance, uprightLines } from './crop';
import { median } from './level';

/** It is no side if it runs through a line of text and touches a letter there in more than this share of
 * the places where it was seen. In practice tables it was one in eight at most, with streaks a third to all. */
const TOUCHED = 0.2;

/** From one line of text to the next it may shift by this much (line heights), and by this share of the way. */
const SHIFT = 0.3;
const LEAN = 0.03;

/** A letter touches it if there is ink so far from its edge on, in at least this many rows of pixels, no
 * further from the middle of the text than this (all in line heights). */
const REACH = 0.04;
const STROKE = 0.045;
const LETTERS = 0.3;

/** Ink is what has at least this share of the darkness of the line, or half of that of the letters
 * beside it, if they are paler. Less than this darker than the paper (0 to 255) is dirt. */
const PALE = 0.25;
const DIRT = 24;

/**
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image  RGBA
 * @param {TiltedBox[]} boxes  the lines of text
 * @param {number} margin      looked at beyond their ends, in line heights
 * @returns {Side[]}
 */
export function sidesOf(image, boxes, margin) {
  const seen = boxes.flatMap((box) => uprightLines(image, box, -margin * box.height, box.width + margin * box.height).map(({ from, to }) => {
    const along = (from + to - box.width) / 2;
    return { box, from, to, x: box.cx + along * Math.cos(box.angle), y: box.cy + along * Math.sin(box.angle) };
  }));
  // At the end of a line of text the letters of a narrow cell may well reach its side.
  const isStreakHere = (side) => side.from >= 0 && side.to <= side.box.width && isTouched(image, side);
  return runsOf(seen).filter((run) => run.filter(isStreakHere).length <= TOUCHED * run.length).flat();
}

/** The same line, seen in one row after the other. */
function runsOf(seen) {
  const runs = [];
  for (const side of seen.sort((a, b) => a.y - b.y)) {
    const run = runs.find((others) => {
      const last = others[others.length - 1];
      return Math.abs(side.x - last.x) < SHIFT * side.box.height + LEAN * (side.y - last.y);
    });
    if (run) run.push(side);
    else runs.push([side]);
  }
  return runs;
}

/** Is there ink right beside it? */
function isTouched(image, { box, from, to, x, y }) {
  const reach = Math.max(1, Math.round(REACH * box.height));
  const width = 2 * (Math.ceil((to - from) / 2) + reach) + 1;
  const rows = Math.max(1, Math.round(2 * LETTERS * box.height));
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const grid = glance(image, {
    width, height: rows, x: x - (width / 2) * cos + (rows / 2) * sin, y: y - (width / 2) * sin - (rows / 2) * cos, ux: cos, uy: sin, vx: -sin, vy: cos,
  });
  const paper = median([...grid]);
  const ink = Array.from({ length: rows }, (_, row) => Array.from(grid.subarray(row * width, (row + 1) * width), (value) => Math.abs(value - paper)));

  // Where exactly the line is: the darkest place, and what belongs to it.
  const usual = Array.from({ length: width }, (_, i) => median(ink.map((row) => row[i])));
  let middle = reach;
  for (let i = reach; i < width - reach; i++) if (usual[i] > usual[middle]) middle = i;
  let [left, right] = [middle, middle];
  while (left > reach && usual[left - 1] > PALE * usual[middle]) left--;
  while (right < width - reach - 1 && usual[right + 1] > PALE * usual[middle]) right++;

  const beside = ink.flatMap((row) => [...row.slice(0, left - 1), ...row.slice(right + 2)]).sort((a, b) => b - a);
  const least = Math.max(DIRT, Math.min(PALE * usual[middle], beside[Math.floor(0.05 * beside.length)] / 2));
  const isInk = (values) => values.every((value) => value > least);
  const touching = ink.filter((row) => isInk(row.slice(left - reach, left)) || isInk(row.slice(right + 1, right + 1 + reach)));
  return touching.length >= Math.max(1, Math.round(STROKE * box.height));
}
