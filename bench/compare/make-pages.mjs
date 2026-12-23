#!/usr/bin/env node
/**
 * The pages of the comparison in docs/ocr-comparison.md, undamaged.
 *
 *   node bench/compare/make-pages.mjs FONT_FOLDER [OUT [STORIES]] [--set=2]     # OUT: bench/compare/work
 *
 * writes OUT/clean/<layout>-<font>.png, OUT/large/clean-<layout>-<font>.png and
 * OUT/crops/crop-….png, each with a .txt of what it says. damage.py makes scans,
 * photos and old print of the first. The text is from articles no part of this
 * project has learned from; the fonts were never used in training either, and are
 * not in this repository (see README.md here).
 *
 * STORIES is ug_udt-ud-test.conllu of https://github.com/UniversalDependencies/UD_Uyghur-UDT
 * (CC BY-SA 4.0): stories and school reading. Everything else here is from
 * Wikipedia, and so are the lessons of our reader, though from other articles.
 * These pages show whether it can only read that.
 *
 * There are four sets, each with typefaces and sentences of its own. While our
 * reader was being built, its mistakes on the first set were looked at and rules
 * were mended because of them. The second was made to see whether it does as well
 * on pages nobody looked at. It did, but for one newspaper sheet; the rules for
 * columns were mended because of that one. The third was made after that. Its
 * mistakes showed that the reader could learn from a page how its typeface sets
 * words. The fourth was made last, and read once: typefaces for covers and
 * headlines, which are the hardest.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = dirname(fileURLToPath(import.meta.url));
const number = Number(process.argv.find((a) => a.startsWith('--set='))?.slice(6) ?? 1);
const [fontFolder, out = join(HERE, number === 1 ? 'work' : `work${number}`), storyFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!fontFolder) {
  console.error('Which folder has the fonts?  node bench/compare/make-pages.mjs FONT_FOLDER [OUT [STORIES]] [--set=2]');
  process.exit(1);
}

/**
 * What is different from set to set. `pages`, `large` and `cutOuts` are the
 * typefaces of the pages, the whole sheets and the pieces cut out (null: none of
 * those that were compared has it); `stories` is where its pages begin in every
 * 90 sentences.
 */
const SETS = {
  1: {
    sentences: 'ugwiki-heldout.txt',
    stories: 0,
    pages: [
      'ALKATIP_Gezit', 'ALKATIP_Tuz', 'ALKATIP_Esliye', 'ALKATIP_Elipbe', 'ALKATIP_Jornal',
      'ScheherazadeNew-Regular', 'Amiri-Regular', 'Harmattan-Regular',
    ],
    large: {
      dense: ['ALKATIP_Gezit', 'ALKATIP_Tuz'],
      letter: ['Amiri-Regular', 'ALKATIP_Esliye'],
      sheet: ['ALKATIP_Tuz', 'ScheherazadeNew-Regular'],
      half: ['ALKATIP_Gezit', 'ALKATIP_Elipbe'],
    },
    cutOuts: ['ALKATIP_Kitab', 'ALKATIP_Basma', 'ALKATIP_Tor', 'ALKATIP_Jurnal', 'ALKATIP_UI', 'ALKATIP_Asliya', 'UKIJEkran', null],
  },
  2: {
    sentences: 'ugwiki-heldout-2.txt',
    stories: 45,
    pages: ['ALKATIP', 'ALKATIP_Basma', 'ALKATIP_Kitab', 'ALKATIP_Tor', 'ALKATIP_UI', 'ALKATIP_Osmaniy', 'UKIJQara', 'UKIJEkran'],
    large: { dense: ['ALKATIP_Basma'], letter: ['ALKATIP_Osmaniy'], sheet: ['ALKATIP_Kitab', 'ALKATIP_UI'], half: ['UKIJEkran'] },
  },
  3: {
    sentences: 'ugwiki-heldout-3.txt',
    stories: 22,
    pages: ['ALKATIP_Basma_Bold', 'ALKATIP_Elipbe_Tom', 'ALKATIP_Talik', 'FreeSerif', 'DejaVuSans', 'Alp', 'Tuz', 'Layli'],
    large: {
      dense: ['Tuz'],
      letter: ['ALKATIP_Talik'],
      sheet: ['FreeSerif', 'Alp', 'ALKATIP_Basma_Bold'],
      half: ['DejaVuSans', 'ALKATIP_Elipbe_Tom'],
    },
    cutOuts: ['ALKATIP_Basma_Bold', 'FreeSerif', 'Alp', 'Tuz', 'DejaVuSans', 'ALKATIP_Talik', 'Layli', null],
  },
  4: {
    sentences: 'ugwiki-heldout-4.txt',
    stories: 67,
    pages: ['Muhabbat', 'Yalkun', 'Karton', 'Uzunqak', 'Romantik', 'Yulgun', 'Kismat', 'Palwan'],
    large: {},
  },
};
const set = SETS[number];
if (!set) {
  console.error(`There are sets ${Object.keys(SETS).join(', ')}.`);
  process.exit(1);
}

const HELD_OUT = readFileSync(resolve(HERE, '../corpus', set.sentences), 'utf8').split('\n');

/** The same numbers every time, 0 to 1. */
function numbers(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

/** Sentences in an order that is always the same. */
function sentences(seed) {
  const random = numbers(seed);
  const all = HELD_OUT.map((line) => line.trim()).filter((line) => line && !/[\ue000-\uf8ff_]/.test(line));
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  let at = 0;
  const take = (count) => Array.from({ length: count }, () => all[at++ % all.length]);
  return {
    take,
    heading: (words = 5) => take(1)[0].split(' ').slice(0, words).join(' ').replace(/[.،؛:!؟-]+$/, ''),
    paragraph: (count) => take(count).join(' '),
  };
}

const escaped = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const block = (kind, text) => ({ kind, text });

/**
 * Fonts in which Chromium 158 puts the extra space of some justified lines inside
 * the words rather than between them. No printer does that, so in these fonts
 * every word gets a box of its own. The others are drawn right without it.
 */
const WORD_BY_WORD = new Set(['ALKATIP_Tuz', 'ALKATIP_Elipbe', 'ALKATIP_Elipbe_Tom']);
const boxed = (text) => text.split(' ').map((word) => word.replace(/[^-]+-*|-+/g, '<b>$&</b>')).join(' ');
const html = (blocks, font) => blocks
  .map(({ kind, text }) => `<div class="${kind}">${WORD_BY_WORD.has(font) ? boxed(escaped(text)) : escaped(text)}</div>`).join('');

/** Pages of about 130 words: a book page, two newspaper columns, a page with a list. */
const PAGES = {
  book: {
    css: 'width:1000px;padding:90px 80px;font-size:30px;line-height:1.8;text-align:justify',
    make: ({ take, heading }) => [block('h', heading()), ...take(10).map((t) => block('p', t))],
  },
  news: {
    css: 'width:1300px;padding:60px;font-size:24px;line-height:1.65;text-align:justify',
    make: ({ take, heading }) => [block('big', heading()), ...take(14).map((t) => block('col', t))],
  },
  mixed: {
    css: 'width:1000px;padding:70px;font-size:26px;line-height:1.75',
    make: ({ take, heading }) => [
      block('big', heading()), ...take(4).map((t) => block('p', t)),
      ...take(4).map((t, i) => block('li', `${i + 1}. ${t}`)), ...take(2).map((t) => block('small', t)),
    ],
  },
};
/** One page of the stories: five paragraphs that follow each other. Every page is from another part of the file. */
function storyPages(file) {
  const all = readFileSync(file, 'utf8').split('\n').filter((line) => line.startsWith('# text = '))
    .map((line) => line.slice(9).trim()).filter((text) => !/[_a-z]/i.test(text));
  return (index) => {
    let at = index * 90 + set.stories;
    const take = (count) => all.slice(at, at += count);
    return [
      block('h', take(1)[0].split(' ').slice(0, 5).join(' ')),
      ...Array.from({ length: 5 }, () => block('p', take(3).join(' '))),
    ];
  };
}
const PAGE_STYLE = `
  .h{font-size:1.4em;text-align:center;margin-bottom:.6em}
  .big{font-size:2.1em;line-height:1.5;text-align:center;margin-bottom:.5em}
  .p,.col,.li{margin-bottom:.35em}
  .small{font-size:.72em;border:0;margin-top:.5em}
  .cols{column-count:2;column-gap:55px}`;

/** Whole sheets, as a scanner sees them: a full book page, a letter, a newspaper in five columns. */
const newspaper = ({ heading, paragraph }) => [6, 7, 5].map((words) => block('big', heading(words)))
  .flatMap((title, i) => [title, Array.from({ length: [13, 17, 13][i] }, () => block('p', paragraph(4)))]);
const LARGE = {
  dense: {
    css: 'width:1900px;height:2900px;padding:190px 170px;font-size:44px;line-height:1.52;text-align:justify',
    make: ({ paragraph }) => Array.from({ length: 9 }, () => block('p', paragraph(4))),
  },
  letter: {
    css: 'width:1980px;height:3000px;padding:250px;font-size:50px;line-height:1.55',
    make: ({ heading, paragraph }) => [block('h', heading()), ...Array.from({ length: 6 }, () => block('p', paragraph(3)))],
  },
  sheet: {
    css: 'width:2880px;padding:80px;font-size:30px;line-height:1.5;text-align:justify',
    make: newspaper,
  },
  half: {
    css: 'width:2880px;padding:80px;font-size:30px;line-height:1.5;text-align:justify;zoom:.5',
    make: newspaper,
  },
};
const LARGE_STYLE = `
  .p{text-indent:1.4em;margin-bottom:.1em}
  .h{font-size:1.5em;text-align:center;margin-bottom:.8em}
  .big{font-size:2.6em;line-height:1.4;text-align:center;margin:.3em 0 .3em}
  .cols{column-count:5;column-gap:46px;border-top:2px solid #333;padding-top:18px}`;

/**
 * What people cut out of a page or a screen: one to five lines, small to very large, in several colours.
 * The 30 of 160 that were compared: chosen by chance, before anything had read them.
 */
const CUT_OUTS = new Set([
  0, 21, 25, 36, 40, 41, 50, 60, 61, 65, 86, 105, 110, 115, 121, 131, 141, 145,       // one line
  19, 27, 53, 67, 77, 83, 92, 112, 123, 134, 138, 158,                                // several
]);
const COLOURS = [['#111', '#fff'], ['#111', '#fff'], ['#333', '#eee'], ['#fff', '#24508a'], ['#7a1f1f', '#f3e9d2']];

function* cutOuts(seed) {
  const random = numbers(seed);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const lines = HELD_OUT.filter(Boolean);
  for (let i = 0; i < 160; i++) {
    const count = [1, 1, 2, 3, 5][i % 5];
    const font = set.cutOuts[i % set.cutOuts.length];
    const size = pick([18, 22, 26, 30, 36, 44, 56, 72]);
    const margin = pick([0.25, 0.6, 1.2, 3]);
    const spacing = pick([1.4, 1.7, 2.1]);
    const length = 2 + Math.floor(random() * 7);
    const text = [];
    while (text.length < count) {
      const words = pick(lines).split(' ');
      const at = Math.floor(random() * Math.max(1, words.length - length));
      const part = words.slice(at, at + length).join(' ');
      if (part.length > 5 && part.length * size * 0.5 < 2300) text.push(part);
    }
    const [ink, paper] = pick(COLOURS);
    if (!CUT_OUTS.has(i)) continue;
    yield {
      name: `crop-${count === 1 ? '1line' : 'lines'}-${count}line_${String(i).padStart(3, '0')}_${font}_${size}px_m${margin}`,
      font, text,
      css: `display:inline-block;white-space:nowrap;font-size:${size}px;line-height:${spacing};padding:${margin}em;color:${ink};background:${paper}`,
    };
  }
}

/** Some of these fonts are handed round as .ttf, others as .TTF. */
function fontFile(name) {
  const file = readdirSync(fontFolder).find((f) => f.toLowerCase() === `${name}.ttf`.toLowerCase());
  if (!file) throw new Error(`${name}.ttf is not in ${fontFolder}.`);
  return join(fontFolder, file);
}

/** Draw one page and write down what it says. */
async function draw(browser, { file, font, css, style, body, text, viewport }) {
  const data = readFileSync(fontFile(font)).toString('base64');
  const page = await browser.newPage({ viewport });
  await page.setContent(`<style>
    @font-face{font-family:L;src:url(data:font/ttf;base64,${data})}
    body{margin:0;background:#fff}
    #p{direction:rtl;font-family:L;color:#111;background:#fff;${css}}
    b{display:inline-block;text-indent:0;font-weight:inherit}
    ${style}</style><div id="p">${body}</div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#p').screenshot({ path: `${file}.png` });
  writeFileSync(`${file}.txt`, text.join('\n'));
  await page.close();
}

for (const folder of ['clean', 'large', 'crops']) mkdirSync(join(out, folder), { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

const source = sentences(20261222);
for (const font of set.pages) {
  for (const [layout, { css, make }] of Object.entries(PAGES)) {
    const blocks = make(source);
    const columns = blocks.filter((b) => b.kind === 'col');
    const body = html(blocks.filter((b) => b.kind !== 'col'), font)
      + (columns.length ? `<div class="cols">${html(columns, font)}</div>` : '');
    await draw(browser, {
      file: join(out, 'clean', `${layout}-${font}`), font, css, style: PAGE_STYLE, body,
      text: blocks.map((b) => b.text), viewport: { width: 1500, height: 1200 },
    });
  }
}

if (storyFile) {
  const pageOf = storyPages(storyFile);
  for (const [i, font] of set.pages.entries()) {
    const blocks = pageOf(i);
    await draw(browser, {
      file: join(out, 'clean', `story-${font}`), font, css: PAGES.book.css, style: PAGE_STYLE, body: html(blocks, font),
      text: blocks.map((b) => b.text), viewport: { width: 1500, height: 1200 },
    });
  }
}

const more = sentences(777);
for (const [layout, { css, make }] of Object.entries(LARGE)) {
  for (const font of set.large[layout] ?? []) {
    const parts = make(more);
    const body = parts.map((part) => (Array.isArray(part) ? `<div class="cols">${html(part, font)}</div>` : html([part], font))).join('');
    await draw(browser, {
      file: join(out, 'large', `clean-${layout}-${font}`), font, css: `overflow:hidden;box-sizing:content-box;${css}`, style: LARGE_STYLE, body,
      text: parts.flat().map((b) => b.text), viewport: { width: 3100, height: 2000 },
    });
  }
}

for (const { name, font, css, text } of set.cutOuts ? cutOuts(7) : []) {
  await draw(browser, {
    file: join(out, 'crops', name), font, css, style: '', body: html(text.map((t) => block('', t))), text, viewport: { width: 2600, height: 1600 },
  });
}
await browser.close();
console.log(`Pages are in ${out}. Next: python3 bench/compare/damage.py ${out}`);
