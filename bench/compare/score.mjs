#!/usr/bin/env node
/**
 * Compare tools on the same pictures.
 *
 *   npx vite-node bench/compare/score.mjs -- WORK "Name=FOLDER" ["Name=FOLDER" ...]
 *
 * WORK has the pictures' texts in WORK/pages, WORK/large, WORK/crops, WORK/book
 * and WORK/signs (<picture>.txt); a tool's FOLDER has what it read, under the same
 * names. Prints a Markdown table: words wrong, letters wrong in brackets, both
 * in percent of the words and letters there are. Over 100% means that more was
 * made up than there is. A picture a tool gave no file for is left out for that
 * tool and counted in square brackets.
 *
 * Words in the wrong order are wrong words. The row "order of words not counted" shows
 * how many were not read at all, for tools that mix up the columns of a newspaper.
 * The last row does the same for the figures alone: one wrong digit makes a price or
 * a telephone number useless.
 *
 * What counts as the same is in comparedWords (bench/metrics.js).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { comparedWords, levenshtein } from '../metrics';

const story = (n) => /^[a-z]+-story-/.test(n);
const paper = (n) => /^[a-z]+-paper-/.test(n);
const page = (kind) => (n, folder) => folder === 'pages' && n.startsWith(`${kind}-`) && !story(n);
const KINDS = [
  ['Clean page', page('clean')],
  ['Office scan', page('scan')],
  ['Phone photo', page('photo')],
  ['Old, worn print', page('old')],
  ['One line, cut out', (n) => n.startsWith('crop-1line')],
  ['A few lines, cut out', (n) => n.startsWith('crop-lines')],
  ['**All of the above**', (n, folder) => (folder === 'pages' && !story(n)) || folder === 'crops'],
  ['Stories, in the same four ways', story],
  ['Full book page, letter', (n) => /^clean-(dense|letter)-/.test(n)],
  ['Newspaper sheet, five columns', (n) => /^clean-(sheet|half)-/.test(n)],
  ['The same sheets, order of words not counted', (n) => /^clean-(sheet|half)-/.test(n), 'lost'],
  ['Photos of an open book', (_, folder) => folder === 'book'],
  ['Real photos: a word on a sign', (_, folder) => folder === 'signs'],
  ['The numbers on everyday papers, order not counted', paper, 'numbers'],
];

/** How far what a tool read is from what is there. */
function mistakes(truth, read) {
  const [a, b] = [comparedWords(truth), comparedWords(read)];
  const [x, y] = [[...a.join('')], [...b.join('')]];
  const numbers = a.filter((word) => /[0-9]/.test(word));
  return {
    words: levenshtein(a, b), ofWords: a.length, letters: levenshtein(x, y), ofLetters: x.length,
    lost: notIn(a, b), numbers: notIn(numbers, b), ofNumbers: numbers.length,
  };
}

/** Words of `a` that `b` does not have, wherever they stand. */
function notIn(a, b) {
  const left = new Map();
  for (const word of b) left.set(word, (left.get(word) ?? 0) + 1);
  return a.filter((word) => {
    const n = left.get(word) ?? 0;
    left.set(word, n - 1);
    return n <= 0;
  }).length;
}

function main([work, ...tools]) {
  const pictures = ['pages', 'large', 'crops', 'book', 'signs'].filter((folder) => existsSync(join(work, folder)))
    .flatMap((folder) => readdirSync(join(work, folder)).filter((f) => f.endsWith('.txt'))
      .map((f) => ({ folder, name: f.slice(0, -4), text: readFileSync(join(work, folder, f), 'utf8') })));
  const columns = tools.map((tool) => {
    const [name, folder] = tool.split('=');
    const scores = new Map();
    for (const picture of pictures) {
      const file = join(folder, `${picture.name}.txt`);
      if (existsSync(file)) scores.set(picture.name, mistakes(picture.text, readFileSync(file, 'utf8')));
    }
    return { name, scores };
  });

  console.log(`| Pictures | Words | ${columns.map((c) => c.name).join(' | ')} |`);
  console.log(`|---|---|${'---|'.repeat(columns.length)}`);
  for (const [kind, belongs, missed] of KINDS) {
    const chosen = pictures.filter((p) => belongs(p.name, p.folder));
    if (!chosen.length) continue;
    const all = missed === 'numbers' ? 'ofNumbers' : 'ofWords';
    const words = chosen.reduce((sum, p) => sum + mistakes(p.text, '')[all], 0);
    const cells = columns.map(({ scores }) => {
      const read = chosen.map((p) => scores.get(p.name)).filter(Boolean);
      const sum = (key) => read.reduce((total, score) => total + score[key], 0);
      if (!read.length) return '–';
      const missing = chosen.length - read.length;
      const percent = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
      const figures = missed ? percent(sum(missed), sum(all)) : `${percent(sum('words'), sum('ofWords'))} (${percent(sum('letters'), sum('ofLetters'))})`;
      return `${figures}${missing ? ` [${missing} missing]` : ''}`;
    });
    console.log(`| ${kind} (${chosen.length}) | ${words.toLocaleString('en')} | ${cells.join(' | ')} |`);
  }
}

main(process.argv.slice(2).filter((a) => a !== '--'));
