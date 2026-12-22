#!/usr/bin/env node
/**
 * Build the open Uyghur OCR test set: line images with their exact text, in
 * the tesstrain layout (name.png + name.gt.txt), as one ZIP.
 *
 *   npm run dataset                 # every held-out sentence, clean + degraded
 *   npm run dataset -- --limit 20   # a quick sample
 *
 * The lines are the held-out Wikipedia sentences of bench/corpus/, rendered in
 * Chromium with the app's font. They are SYNTHETIC, and they are the text the
 * benchmark uses, so the set is for measuring an OCR engine, not for training
 * one. Real scanned pages are collected separately: docs/real-scan-benchmark.md.
 *
 * Output (git-ignored): data/dataset/<name>.zip and the same files unzipped,
 * which `npm run bench -- --gt-dir data/dataset/<name>/ground-truth` reads.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createZip } from '../src/export/zip.js';

const VERSION = '0.1.0';
const NAME = `uyghur-ocr-testset-${VERSION}`;
/** Fixed, so that the ZIP's file dates do not depend on when it is built. */
const DATE = new Date(2026, 11, 21);

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const limitArg = process.argv.indexOf('--limit');
const limit = limitArg === -1 ? Infinity : Number(process.argv[limitArg + 1]);
if (Number.isNaN(limit) || limit < 1) throw new Error('--limit needs a number of 1 or more');

const CONDITIONS = {
  clean: '',
  degraded: 'filter: blur(0.7px) contrast(0.85); transform: rotate(0.3deg);',
};

const sentences = readFileSync(join(ROOT, 'bench/corpus/ugwiki-heldout.txt'), 'utf8')
  .split('\n').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, limit);
const font = readFileSync(join(ROOT, 'public/fonts/ALKATIP Gezit.ttf')).toString('base64');
const escapeHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

const files = [];
const manifest = ['file\tcondition\tsentence\ttext'];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

await Promise.all(Object.entries(CONDITIONS).map(async ([condition, css]) => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: Line; src: url(data:font/ttf;base64,${font}); }
    body { margin: 0; background: #fff; }
    .line { width: max-content; padding: 14px 30px; background: #fff; overflow: hidden; }
    .line span { display: block; white-space: nowrap; direction: rtl; color: #111; font: 30px/1.8 Line; ${css} }
    </style>${sentences.map((s) => `<div class="line"><span>${escapeHtml(s)}</span></div>`).join('')}`);
  await page.evaluate(() => document.fonts.ready);
  const lines = await page.locator('.line').all();
  for (const [i, line] of lines.entries()) {
    const name = `${condition}_${String(i + 1).padStart(4, '0')}`;
    files.push({ name: `ground-truth/${name}.png`, data: new Uint8Array(await line.screenshot({ type: 'png' })) });
    files.push({ name: `ground-truth/${name}.gt.txt`, data: `${sentences[i]}\n` });
    manifest.push(`${name}\t${condition}\t${i + 1}\t${sentences[i]}`);
  }
}));
await browser.close();

files.sort((a, b) => (a.name < b.name ? -1 : 1));
files.push({ name: 'manifest.tsv', data: `${[manifest[0], ...manifest.slice(1).sort()].join('\n')}\n` });
files.push({
  name: 'README.txt',
  data: `Uyghur OCR test set ${VERSION}
${'='.repeat(`Uyghur OCR test set ${VERSION}`.length)}

${sentences.length} Uyghur sentences (Arabic script), each as a clean and a degraded line image:
${sentences.length * Object.keys(CONDITIONS).length} images. ground-truth/NAME.png is the image, NAME.gt.txt its exact text.

SYNTHETIC: the images are rendered in one font (ALKATIP Gezit), not scanned.
Results on real books will be worse. Use it to compare OCR engines and to catch
regressions. Do not train on it: that would make the comparison meaningless.

The sentences are quoted from Uyghur Wikipedia and contain its typos; they have
not been reviewed by a native speaker.

Source and tools: https://github.com/WarisWorks/uyghur-ocr
Licence: CC BY-SA 4.0. Text by the contributors of https://ug.wikipedia.org
https://creativecommons.org/licenses/by-sa/4.0/
`,
});

const outRoot = join(ROOT, 'data/dataset');
const dir = join(outRoot, NAME);
if (existsSync(dir)) rmSync(dir, { recursive: true });
mkdirSync(join(dir, 'ground-truth'), { recursive: true });
for (const f of files) writeFileSync(join(dir, f.name), f.data);
const zip = createZip(files, { date: DATE });
writeFileSync(join(outRoot, `${NAME}.zip`), zip);
console.log(`${sentences.length} sentences, ${sentences.length * Object.keys(CONDITIONS).length} images, ${(zip.length / 1e6).toFixed(1)} MB -> data/dataset/${NAME}.zip`);
