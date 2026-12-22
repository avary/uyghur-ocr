#!/usr/bin/env node
/**
 * Add corrected pages to the real-page dataset in dataset/real/.
 *
 *   npm run add:pages -- book.zip --id hikaye-1985 --title "…" --year 1985 \
 *     --capture scanner --rights "public domain" --split test
 *
 * book.zip is the app's Download → Training data (.zip). The lines are checked
 * (scripts/real-pages.js), named after --id and copied to dataset/real/<split>/,
 * and the book gets a row in dataset/real/sources.tsv.
 *
 * --split is test or train, for the whole book: a model tested on lines of a
 * book it was trained on would look better than it is. --author and --by (who
 * corrected it) are optional. --dry-run checks and writes nothing.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLines, linesOf, readZip } from './real-pages.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? '' : (args[i + 1] ?? '').replace(/\s+/g, ' ').trim(); };
const stop = (message) => { console.error(message); process.exit(1); };

const OUT = resolve(ROOT, opt('out') || 'dataset/real');
const COLUMNS = ['id', 'split', 'lines', 'pages', 'title', 'author', 'year', 'capture', 'rights', 'by', 'added'];
const zipPath = args[0];
const id = opt('id');
const split = opt('split');

if (!zipPath || zipPath.startsWith('--')) stop('Name the ZIP first: npm run add:pages -- book.zip --id … (see the top of scripts/add-real-pages.mjs)');
if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) stop('--id is a short name in a-z, 0-9 and -, for example hikaye-1985');
if (!['test', 'train'].includes(split)) stop('--split is test or train');
for (const name of ['title', 'year', 'capture', 'rights']) if (!opt(name)) stop(`--${name} is missing: every book needs it`);

const sources = join(OUT, 'sources.tsv');
const known = existsSync(sources) ? readFileSync(sources, 'utf8').split('\n').slice(1).map((row) => row.split('\t')[0]) : [];
if (known.includes(id)) stop(`${id} is already in ${sources}`);

const lines = linesOf(readZip(readFileSync(zipPath)));
if (!lines.length) stop('No line images with text in this ZIP. Is it the app\'s "Training data (.zip)"?');
const problems = checkLines(lines);
for (const p of problems) console.log(`${p.level === 'error' ? 'LEFT OUT' : 'CHECK   '} ${p.name}: ${p.message}`);

const bad = new Set(problems.filter((p) => p.level === 'error').map((p) => p.name));
const good = lines.filter((l) => !bad.has(l.name));
const pages = new Set(good.map((l) => l.name.split('_')[0])).size;
console.log(`\n${good.length} lines from ${pages} pages, ${bad.size} left out, ${new Set(problems.filter((p) => p.level === 'check').map((p) => p.name)).size} to look at again`);
if (args.includes('--dry-run')) { console.log('Dry run: nothing written.'); process.exit(0); }
if (!good.length) stop('Nothing to add.');

const folder = join(OUT, split);
mkdirSync(folder, { recursive: true });
for (const line of good) {
  writeFileSync(join(folder, `${id}-${line.name}.png`), line.image);
  writeFileSync(join(folder, `${id}-${line.name}.gt.txt`), `${line.text}\n`);
}
if (!existsSync(sources)) writeFileSync(sources, `${COLUMNS.join('\t')}\n`);
const row = { id, split, lines: good.length, pages, added: new Date().toISOString().slice(0, 10) };
appendFileSync(sources, `${COLUMNS.map((c) => row[c] ?? opt(c)).join('\t')}\n`);
console.log(`Added to ${folder}`);
if (split === 'test') console.log(`Measure: npm run bench -- --gt-dir ${folder}`);
