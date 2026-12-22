#!/usr/bin/env node
/**
 * Compare tools on the same pictures.
 *
 *   npx vite-node bench/compare/score.mjs -- WORK "Name=FOLDER" ["Name=FOLDER" ...]
 *
 * WORK has the pictures' texts in WORK/pages, WORK/large, WORK/crops and
 * WORK/signs (<picture>.txt); a tool's FOLDER has what it read, under the same
 * names. Prints a Markdown table: words wrong, letters wrong in brackets, both
 * in percent of the words and letters there are. Over 100% means that more was
 * made up than there is. A picture a tool gave no file for is left out for that
 * tool and counted in square brackets.
 *
 * What counts as the same is in comparedWords (bench/metrics.js).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { comparedWords, levenshtein } from '../metrics';

const story = (n) => /^[a-z]+-story-/.test(n);
const page = (kind) => (n, folder) => folder === 'pages' && n.startsWith(`${kind}-`) && !story(n);
const KINDS = [
  ['Clean page', page('clean')],
  ['Flatbed scan', page('scan')],
  ['Phone photo', page('photo')],
  ['Old print, imitated', page('old')],
  ['One line, cut out', (n) => n.startsWith('crop-1line')],
  ['A few lines, cut out', (n) => n.startsWith('crop-lines')],
  ['**All of these**', (n, folder) => (folder === 'pages' && !story(n)) || folder === 'crops'],
  ['Stories instead of Wikipedia, all four ways', story],
  ['Full book page, letter', (n) => /^clean-(dense|letter)-/.test(n)],
  ['Newspaper sheet, 5 columns', (n) => /^clean-(sheet|half)-/.test(n)],
  ['Real photos: a word on a sign', (_, folder) => folder === 'signs'],
];

/** How far what a tool read is from what is there. */
function mistakes(truth, read) {
  const [a, b] = [comparedWords(truth), comparedWords(read)];
  const [x, y] = [[...a.join('')], [...b.join('')]];
  return { words: levenshtein(a, b), ofWords: a.length, letters: levenshtein(x, y), ofLetters: x.length };
}

function main([work, ...tools]) {
  const pictures = ['pages', 'large', 'crops', 'signs'].filter((folder) => existsSync(join(work, folder)))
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
  for (const [kind, belongs] of KINDS) {
    const chosen = pictures.filter((p) => belongs(p.name, p.folder));
    if (!chosen.length) continue;
    const words = chosen.reduce((sum, p) => sum + comparedWords(p.text).length, 0);
    const cells = columns.map(({ scores }) => {
      const read = chosen.map((p) => scores.get(p.name)).filter(Boolean);
      const sum = (key) => read.reduce((total, score) => total + score[key], 0);
      if (!read.length) return '–';
      const missing = chosen.length - read.length;
      const percent = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
      return `${percent(sum('words'), sum('ofWords'))} (${percent(sum('letters'), sum('ofLetters'))})${missing ? ` [${missing} missing]` : ''}`;
    });
    console.log(`| ${kind} (${chosen.length}) | ${words.toLocaleString('en')} | ${cells.join(' | ')} |`);
  }
}

main(process.argv.slice(2).filter((a) => a !== '--'));
