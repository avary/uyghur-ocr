#!/usr/bin/env node
/**
 * Uyghur OCR accuracy benchmark.
 *
 *   npm run bench                         # 10 synthetic pages, clean + degraded
 *   npm run bench -- --pages 30 --lexicon wiki
 *   npm run bench -- --conditions shadow,faded,table   # poor photos and scans
 *   npm run bench -- --gt-dir path/to/export   # real line images from the app's
 *                                              # "ground truth" ZIP export
 *
 * Synthetic mode renders held-out Wikipedia sentences (bench/corpus/, never
 * counted into the lexicon) with the app's bundled Uyghur font in Chromium,
 * optionally degrades them, cleans each page as the app does (src/preprocess/;
 * --no-prepare to skip), and reads it with the model the app uses.
 *
 * Reports CER/WER of the raw OCR text, and how well the correction engine does
 * on it: how many wrong words it flags (recall), how many of its flags are real
 * errors (precision), and how often the true word is its first / top-5
 * suggestion. Each lexicon is scored on the same OCR output, so the comparison
 * isolates the lexicon.
 *
 * Results are written to bench/results/<timestamp>.json as well as printed.
 */

import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright';
import { createWorker, PSM } from 'tesseract.js';

import { analyze, loadLexicon, resetLexicon, getLexicon } from '../src/correction';
import { parseLexiconTsv } from '@uyghurcommunity/spell';
import { MODEL_FOLDER, modelsFor } from '../src/ocr/models';
import { runPipeline } from '../src/preprocess/pipeline';
import { attachPunctuation, fixUyghurComma } from '../src/ocr/engine';
import { recoverMissedLines } from '../src/ocr/recovery';
import { cer, wer, scoreSuggestions, sumStats } from './metrics';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};

const PAGES = Number(opt('pages', 10));
const LINES_PER_PAGE = Number(opt('lines', 8));
const CONDITIONS = opt('conditions', 'clean,degraded').split(',');
const LEXICONS = opt('lexicon', 'seed,wiki').split(',');
const GT_DIR = opt('gt-dir', null);
// Re-read skipped lines (src/ocr/recovery.js), as the app does. --no-recover to disable.
const RECOVER = !args.includes('--no-recover') && !GT_DIR;
// Clean the page first, as the app does. Real line images from the app are already clean.
const PREPARE = !args.includes('--no-prepare') && !GT_DIR;
const FONT = opt('font', join(ROOT, 'public/fonts/ALKATIP Gezit.ttf'));

const CONDITION_STYLE = {
  clean: { css: '', jpeg: null },
  degraded: { css: 'filter: blur(0.7px) contrast(0.85); transform: rotate(0.6deg);', jpeg: 55 },
  // A page half in shadow, text and all.
  shadow: { css: 'position: relative;', after: 'background: linear-gradient(105deg, transparent 35%, rgba(0,0,0,.6) 60%);', jpeg: 70 },
  // Pale ink on grey paper.
  faded: { css: 'background: #d2d2d2; color: #979797;', jpeg: 70 },
  // Photographed at an angle, on a dark table.
  table: { css: 'transform: perspective(2400px) rotateY(9deg) rotate(2deg);', frame: true, jpeg: 70 },
};

/** Build the samples: {id, condition, image (Buffer), reference}. */
async function syntheticSamples() {
  const sentences = readFileSync(join(ROOT, 'bench/corpus/ugwiki-heldout.txt'), 'utf8')
    .split('\n')
    .filter(Boolean);
  const fontData = readFileSync(FONT).toString('base64');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
  const samples = [];

  for (let p = 0; p < PAGES; p++) {
    const lines = sentences.slice(p * LINES_PER_PAGE, (p + 1) * LINES_PER_PAGE);
    if (!lines.length) break;
    for (const condition of CONDITIONS) {
      const style = CONDITION_STYLE[condition];
      await page.setContent(`<!doctype html><meta charset="utf-8">
        <style>
          @font-face { font-family: Bench; src: url(data:font/ttf;base64,${fontData}); }
          body { margin: 0; background: #fff; }
          #page { width: 1200px; padding: 60px; background: #fff; color: #111;
                  font: 30px/1.8 Bench; direction: rtl; ${style.css} }
          #page::after { content: ''; position: absolute; inset: 0; ${style.after ?? 'display: none;'} }
          #frame { ${style.frame ? 'display: inline-block; padding: 110px; background: #4a4038;' : ''} }
          p { margin: 0 0 6px; }
        </style>
        <div id="frame"><div id="page">${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}</div></div>`);
      await page.evaluate(() => document.fonts.ready);
      const image = await page.locator(style.frame ? '#frame' : '#page').screenshot(
        style.jpeg ? { type: 'jpeg', quality: style.jpeg } : { type: 'png' },
      );
      samples.push({ id: `p${p + 1}`, condition, image: PREPARE ? await prepare(page, image) : image, reference: lines.join('\n') });
    }
  }
  await browser.close();
  return samples;
}

/** Clean a page as the app does. The browser decodes it; the result is a PGM image. */
async function prepare(page, image) {
  const { width, height, gray } = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let text = '';
    for (let i = 0; i < data.length; i += 4) text += String.fromCharCode(Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]));
    return { width: bitmap.width, height: bitmap.height, gray: btoa(text) };
  }, image.toString('base64'));
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  Buffer.from(gray, 'base64').forEach((v, i) => { data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; });
  const { image: out } = runPipeline({ width, height, data }, { preset: 'auto' });
  const pixels = Buffer.alloc(out.width * out.height);
  for (let i = 0; i < pixels.length; i++) pixels[i] = out.data[i * 4];
  return Buffer.concat([Buffer.from(`P5\n${out.width} ${out.height}\n255\n`), pixels]);
}

/** Real samples from a tesstrain-style directory: name.png + name.gt.txt. */
function groundTruthSamples(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.gt.txt'))
    .map((f) => {
      const base = f.slice(0, -'.gt.txt'.length);
      const image = ['.png', '.jpg', '.tif'].map((e) => join(dir, base + e)).find(existsSync);
      return image && { id: base, condition: 'real', image: readFileSync(image), reference: readFileSync(join(dir, f), 'utf8') };
    })
    .filter(Boolean);
}

function escapeHtml(s) {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
}

function useLexicon(name) {
  resetLexicon();
  if (name === 'seed') return getLexicon();
  const tsv = readFileSync(join(ROOT, `public/lexicon/ug-${name}.tsv`), 'utf8');
  const { words, frequencies } = parseLexiconTsv(tsv);
  return loadLexicon(words, { name, frequencies });
}

// Score what the app shows: it puts › back to ، and writes no space before a
// comma or full stop, where Wikipedia (the reference) often has one.
const tidy = (text) => attachPunctuation(fixUyghurComma({ text, lines: [] }, 'uig'), 'uig').text;

const pct = (x) => `${(100 * x).toFixed(1)}%`;
const ratio = (a, b) => (b ? a / b : 0);

const samples = GT_DIR ? groundTruthSamples(resolve(GT_DIR)) : await syntheticSamples();
console.log(`\n${samples.length} samples (${GT_DIR ? `ground truth from ${GT_DIR}` : `${PAGES} synthetic pages × ${CONDITIONS.join('/')}`})`);

// Reads with the app's model. --model FILE reads with that traineddata
// file alone and --stock with Tesseract's own, to compare.
const MODEL = opt('model', null);
const cachePath = MODEL ? mkdtempSync(join(tmpdir(), 'uig-model-')) : join(ROOT, 'bench/.cache');
mkdirSync(cachePath, { recursive: true });
if (MODEL) copyFileSync(MODEL, join(cachePath, 'uig.traineddata'));
const ALONE = MODEL || args.includes('--stock');
const worker = ALONE
  ? await createWorker('uig', 1, { cachePath })
  : await createWorker(modelsFor('uig').models, 1, { langPath: join(ROOT, 'public', MODEL_FOLDER), cacheMethod: 'none' });
const PAGE_PSM = GT_DIR ? PSM.SINGLE_LINE : PSM.AUTO;
await worker.setParameters({ tessedit_pageseg_mode: PAGE_PSM });

const ocr = [];
for (const s of samples) {
  const t0 = performance.now();
  const { data: raw } = await worker.recognize(s.image, {}, { text: true, blocks: true });
  const data = RECOVER ? await recoverMissedLines(worker, s.image, raw, { restorePsm: PAGE_PSM }) : raw;
  ocr.push({
    ...s,
    reference: tidy(s.reference),
    hypothesis: tidy(data.text),
    rawHypothesis: tidy(raw.text),
    recoveredLines: data.recoveredLines ?? 0,
    ocrMs: performance.now() - t0,
    confidence: raw.confidence,
  });
  process.stdout.write('.');
}
await worker.terminate();
console.log('\n');

const report = {
  date: new Date().toISOString(),
  samples: samples.length,
  gtDir: GT_DIR,
  conditions: {},
  // Per-sample text, so a surprising number can be traced to actual output.
  outputs: ocr.map(({ id, condition, reference, hypothesis, confidence }) => ({
    id, condition, confidence, cer: cer(reference, hypothesis), reference, hypothesis,
  })),
};

for (const condition of [...new Set(ocr.map((o) => o.condition))]) {
  const rows = ocr.filter((o) => o.condition === condition);
  const refChars = rows.reduce((a, r) => a + r.reference.length, 0);
  const weighted = (fn) => rows.reduce((a, r) => a + fn(r.reference, r.hypothesis) * r.reference.length, 0) / refChars;
  const entry = {
    cer: weighted(cer),
    cerWithoutRecovery: rows.reduce((a, r) => a + cer(r.reference, r.rawHypothesis) * r.reference.length, 0) / refChars,
    recoveredLines: rows.reduce((a, r) => a + r.recoveredLines, 0),
    wer: weighted(wer),
    meanConfidence: rows.reduce((a, r) => a + r.confidence, 0) / rows.length,
    msPerSample: rows.reduce((a, r) => a + r.ocrMs, 0) / rows.length,
    lexicons: {},
  };

  for (const name of LEXICONS) {
    const lexicon = useLexicon(name);
    const t0 = performance.now();
    const stats = sumStats(rows.map((r) => {
      const issues = analyze(r.hypothesis, { lexicon }).issues.filter((i) => i.type === 'unknown-word');
      return scoreSuggestions(r.reference, r.hypothesis, issues);
    }));
    entry.lexicons[name] = {
      size: lexicon.size,
      ...stats,
      recall: ratio(stats.caught, stats.errors),
      precision: ratio(stats.flagged - stats.falseAlarms, stats.flagged),
      top1: ratio(stats.top1, stats.errors),
      top5: ratio(stats.top5, stats.errors),
      msPerSample: (performance.now() - t0) / rows.length,
    };
  }
  report.conditions[condition] = entry;

  console.log(`── ${condition}: CER ${pct(entry.cer)}  WER ${pct(entry.wer)}  (without line recovery: CER ${pct(entry.cerWithoutRecovery)}, ${entry.recoveredLines} lines recovered)`);
  console.log(`   (confidence ${entry.meanConfidence.toFixed(0)}, ${entry.msPerSample.toFixed(0)} ms/OCR)`);
  console.log('   lexicon      words   err-words  recall  precision  top-1  top-5  analyse ms');
  for (const [name, l] of Object.entries(entry.lexicons)) {
    console.log(
      `   ${name.padEnd(10)} ${String(l.size).padStart(7)} ${String(l.errors).padStart(10)}  ${pct(l.recall).padStart(6)}  ${pct(l.precision).padStart(9)}  ${pct(l.top1).padStart(5)}  ${pct(l.top5).padStart(5)}  ${l.msPerSample.toFixed(0).padStart(9)}`,
    );
  }
}

const outDir = join(ROOT, 'bench/results');
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `${report.date.replace(/[:.]/g, '-')}.json`);
writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(`\nwritten ${outFile}`);
