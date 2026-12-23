#!/usr/bin/env node
/**
 * The everyday papers of the comparison in docs/ocr-comparison.md: an advert, an
 * invoice, a timetable, a page of a school book, a notice, a leaflet, a list of
 * references, a manual. They are full of what the other pages have little of:
 * telephone numbers, prices, sums, tables, addresses and Latin names.
 *
 *   node bench/compare/make-papers.mjs FONT_FOLDER [OUT]        # OUT: bench/compare/work5
 *
 * draws each text of bench/compare/papers/ in two typefaces our reader was never
 * taught, and writes OUT/clean/<paper>-<font>.png with a .txt of what it says.
 * damage.py makes scans, photos and old print of them, as of the other pages.
 *
 * Browsers and Word turn the two halves of "0991-5550142" round behind a Uyghur
 * word, as Unicode's rules want it. Many printers set it the way it is typed. So
 * the first typeface has every paper in the one way, the second in the other.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = dirname(fileURLToPath(import.meta.url));
const TEXTS = process.env.TEXTS ?? join(HERE, 'papers');
const [fontFolder, out = join(HERE, 'work5')] = process.argv.slice(2);
if (!fontFolder) {
  console.error('Which folder has the fonts?  node bench/compare/make-papers.mjs FONT_FOLDER [OUT]');
  process.exit(1);
}

/** For the first paper, the second, ... */
const TYPEFACES = [
  ['ALKATIP_Tor', 'Tuz'],
  ['ALKATIP_Basma', 'ALKATIP_UI'],
  ['UKIJEkran', 'Layli'],
  ['ALKATIP_Kitab', 'Harmattan-Regular'],
  ['ALKATIP_Gezit', 'ALKATIP_Osmaniy'],
  ['Amiri-Regular', 'Alp'],
  ['ScheherazadeNew-Regular', 'FreeSerif'],
  ['DejaVuSans', 'ALKATIP_Esliye'],
];

const STYLE = `
  body{margin:0;background:#fff}
  #p{direction:rtl;font-family:L;color:#111;background:#fff;box-sizing:border-box;width:1000px}
  #p.a{padding:80px;font-size:28px;line-height:1.75} #p.b{padding:65px;font-size:25px;line-height:1.7}
  .title{font-size:1.5em;text-align:center;margin-bottom:.5em} .b .title{text-align:start}
  .heading{font-size:1.2em;margin-top:.4em} .p,.item{margin-bottom:.2em} .item{padding-inline-start:1em}
  table{font:inherit;width:100%;border-collapse:collapse;margin:.5em 0} td{padding:.15em .5em;text-align:start}
  .a td{border:2px solid #444} .b tr:first-child td{border-bottom:2px solid #444}
  span{unicode-bidi:isolate}`;

/** Figures and Latin letters, with the signs between them. */
const FIGURES = 'A-Za-z\u00c0-\u024f0-9';
const TOGETHER = new RegExp(`[+(]*[${FIGURES}](?:[${FIGURES} .,:/\\\\_@#%°²³()+×÷*=~<>–—-]*[${FIGURES}%°²³)])?`, 'g');
const escaped = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/**
 * Figures from left to right. A bracket whose partner stands behind a Uyghur word belongs
 * to that word, and in "(13%): 754.00" one number only follows the other.
 */
function asTyped(figures) {
  const open = [];
  const lone = /[A-Za-z]/.test(figures) ? [] : [...figures.matchAll(/[,:] /g)].map(({ index }) => index);
  for (let i = 0; i < figures.length; i++) {
    if (figures[i] === '(') open.push(i);
    else if (figures[i] === ')' && open.pop() === undefined) lone.push(i);
  }
  const cuts = [-1, ...[...lone, ...open].sort((a, b) => a - b), figures.length];
  return cuts.slice(1).map((end, i) => figures.slice(cuts[i] + 1, end)
    .replace(/\S(?:.*\S)?/, (run) => `<span dir="ltr">${escaped(run)}</span>`) + (figures[end] ?? '')).join('');
}

/** Text as HTML. `straight`: with the figures the way they are typed. */
function html(text, straight) {
  if (!straight) return escaped(text);
  // The number of an item, "2. 72 km/h", is none of the figures behind it.
  const [item] = /^\d+\. /.exec(text) ?? [''];
  const rest = text.slice(item.length);
  let at = 0;
  let written = escaped(item);
  for (const { 0: figures, index } of rest.matchAll(TOGETHER)) {
    written += escaped(rest.slice(at, index)) + asTyped(figures);
    at = index + figures.length;
  }
  return written + escaped(rest.slice(at));
}

/** "# title", "## heading", "- item", "| cell | cell |", and paragraphs. */
function parts(source) {
  const found = [];
  for (const line of source.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const [, mark, text] = /^(##?|-) (.*)$/.exec(line) ?? [null, '', line];
    if (line.startsWith('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
      if (found.at(-1)?.rows) found.at(-1).rows.push(cells);
      else found.push({ rows: [cells] });
    } else found.push({ kind: { '#': 'title', '##': 'heading', '-': 'item', '': 'p' }[mark], text: mark === '-' ? `• ${text}` : text });
  }
  return found;
}
const drawn = (part, straight) => (part.rows
  ? `<table>${part.rows.map((row) => `<tr>${row.map((cell) => `<td>${html(cell, straight)}</td>`).join('')}</tr>`).join('')}</table>`
  : `<div class="${part.kind}">${html(part.text, straight)}</div>`);
const said = (part) => (part.rows ? part.rows.map((row) => row.join('\t')).join('\n') : part.text);

/** Some of these fonts are handed round as .ttf, others as .TTF. */
function fontFile(name) {
  const file = readdirSync(fontFolder).find((f) => f.toLowerCase() === `${name}.ttf`.toLowerCase());
  if (!file) throw new Error(`${name}.ttf is not in ${fontFolder}.`);
  return join(fontFolder, file);
}

mkdirSync(join(out, 'clean'), { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
for (const [i, file] of readdirSync(TEXTS).filter((f) => /^\d-.*\.txt$/.test(f)).sort().entries()) {
  const paper = parts(readFileSync(join(TEXTS, file), 'utf8'));
  for (const [k, font] of TYPEFACES[i].entries()) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 1200 } });
    const data = readFileSync(fontFile(font)).toString('base64');
    await page.setContent(`<style>@font-face{font-family:L;src:url(data:font/ttf;base64,${data})}${STYLE}</style>
      <div id="p" class="${'ab'[k]}">${paper.map((part) => drawn(part, k === 1)).join('')}</div>`);
    await page.evaluate(() => document.fonts.ready);
    const target = join(out, 'clean', `paper-${file.slice(2, -4)}-${font}`);
    await page.locator('#p').screenshot({ path: `${target}.png` });
    writeFileSync(`${target}.txt`, paper.map(said).join('\n'));
    await page.close();
  }
}
await browser.close();
console.log(`Papers are in ${out}. Next: python3 bench/compare/damage.py ${out}`);
