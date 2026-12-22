#!/usr/bin/env node
/**
 * Does automatic post-OCR correction help? Before/after on real pages.
 *
 *   npm run build
 *   npm run eval:autocorrect                       # data/uyghur/testset
 *   npm run eval:autocorrect -- --set path/to/set  # another folder
 *   npm run eval:autocorrect -- --demo 12          # 12 synthetic degraded pages
 *                                                   # from bench/corpus (a demo,
 *                                                   # not a real measurement)
 *
 * A test set is a folder of pairs: 001.jpg (or .png, .jpeg, .webp) and 001.txt,
 * the page's exact text, typed or corrected by hand.
 *
 * Each image is read by the app itself in headless Chromium (the same
 * preprocessing and engine users get), with correction off. The same corrector
 * the app runs (src/autocorrect, with the word list in public/lexicon) is then
 * applied to that text. Both are scored against the .txt:
 *   CER  character edits per reference character
 *   WER  word edits per reference word
 * and every word the correction changed is sorted into fixed, made worse
 * (the OCR word was right) or still wrong. The report is written to
 * data/uyghur/eval/report.md and report.json (or --out).
 *
 * Options: --base URL (an app already running; else `vite preview` of dist/
 * is started), --limit N, --out DIR. CHROMIUM_PATH picks the browser.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { Lexicon, parseLexiconTsv } from '@uyghurcommunity/spell';
import { Corrector, RULES } from '../src/autocorrect/corrector.js';
import { normalize } from '../src/autocorrect/normalize.js';
import { tokenize } from '../src/autocorrect/tokenize.js';
import { levenshtein, alignWords } from '../bench/metrics.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const demo = Number(opt('demo', 0));
const setDir = resolve(ROOT, opt('set', demo ? 'data/uyghur/eval/demo-set' : 'data/uyghur/testset'));
const outDir = resolve(ROOT, opt('out', 'data/uyghur/eval'));
const limit = Number(opt('limit', 0)) || Infinity;
const IMAGE = /\.(jpe?g|png|webp)$/i;

// ── Text measures (on normalized text, whitespace collapsed) ──────────────
const canon = (text) => normalize(text ?? '').replace(/\s+/g, ' ').trim();
const words = (text) => tokenize(canon(text)).filter((t) => t.type === 'word').map((t) => t.text);
const charEdits = (ref, hyp) => levenshtein([...canon(ref)], [...canon(hyp)]);
const wordEdits = (ref, hyp) => levenshtein(words(ref), words(hyp));

// ── The corrector, built as the app's worker builds it ─────────────────────
function buildCorrector() {
  const { words: list, frequencies } = parseLexiconTsv(readFileSync(join(ROOT, 'public/lexicon/ug-wiki.tsv'), 'utf8'));
  const lexicon = new Lexicon(list, { frequencies });
  return new Corrector({ words: list, frequencies, isKnown: (w) => lexicon.analyze(w).known });
}

// ── The app, in a browser ───────────────────────────────────────────────────
async function startPreview() {
  if (!existsSync(join(ROOT, 'dist/index.html'))) throw new Error('No dist/: run `npm run build` first, or pass --base.');
  const port = 4180 + Math.floor(Math.random() * 100);
  const child = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(base)).ok) return { base, stop: () => child.kill() }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  throw new Error('vite preview did not start');
}

async function readWithApp(page, base, imagePath) {
  await page.goto(`${base}/ocr`, { waitUntil: 'networkidle' });
  await page.locator('input[type=file]').first().setInputFiles(imagePath);
  await page.getByRole('button', { name: /Extract text/ }).last().click();
  await page.getByTestId('workspace').waitFor({ timeout: 300000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid=processing-status]'), null, { timeout: 300000 });
  return page.locator('#result-text').inputValue();
}

// ── A demo set: held-out sentences, rendered and degraded like poor scans ──
async function makeDemoSet(page, base, count) {
  mkdirSync(setDir, { recursive: true });
  const sentences = readFileSync(join(ROOT, 'bench/corpus/ugwiki-heldout.txt'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
  await page.goto(`${base}/ocr`, { waitUntil: 'networkidle' });
  for (let n = 0; n < count; n++) {
    const lines = sentences.slice(n * 6, n * 6 + 6);
    // Three kinds of page, in turn: small print, blurred, noisy and tilted.
    const style = ['small', 'blur', 'noise'][n % 3];
    const dataUrl = await page.evaluate(async ({ lines, style }) => {
      const size = style === 'small' ? 19 : 25;
      await document.fonts.load(`${size}px Alkatip`);
      const width = size * 34;
      const c = document.createElement('canvas');
      // Room for every wrapped line (a character is under one em wide); the page
      // is cut to its real height at the end.
      const rows = lines.reduce((sum, l) => sum + 1 + Math.ceil((l.length * size) / (width - 40)), 0);
      c.width = width; c.height = Math.ceil(60 + rows * size * 1.7);
      const g = c.getContext('2d');
      g.fillStyle = '#fbfaf7'; g.fillRect(0, 0, c.width, c.height);
      if (style === 'noise') { g.translate(c.width / 2, c.height / 2); g.rotate(0.006); g.translate(-c.width / 2, -c.height / 2); }
      g.fillStyle = '#1a1a1a'; g.font = `${size}px Alkatip`; g.direction = 'rtl'; g.textAlign = 'right';
      if (style === 'blur') g.filter = 'blur(0.6px)';
      // Wrap each sentence to the page width.
      let y = 20 + size * 1.6;
      const out = [];
      for (const sentence of lines) {
        let line = '';
        for (const word of sentence.split(' ')) {
          const next = line ? `${line} ${word}` : word;
          if (g.measureText(next).width > width - 40 && line) { g.fillText(line, width - 20, y); out.push(line); y += size * 1.7; line = word; } else line = next;
        }
        if (line) { g.fillText(line, width - 20, y); out.push(line); y += size * 1.7; }
      }
      if (style === 'noise') {
        g.setTransform(1, 0, 0, 1, 0, 0);
        const img = g.getImageData(0, 0, c.width, c.height);
        let seed = 11;
        for (let i = 0; i < img.data.length; i += 4) {
          seed = (seed * 16807) % 2147483647;
          const v = (seed / 2147483647 - 0.5) * 45;
          img.data[i] += v; img.data[i + 1] += v; img.data[i + 2] += v;
        }
        g.putImageData(img, 0, 0);
      }
      const final = document.createElement('canvas');
      final.width = c.width; final.height = Math.ceil(y + 20);
      final.getContext('2d').drawImage(c, 0, 0);
      return { url: final.toDataURL('image/jpeg', 0.8), text: out.join('\n') };
    }, { lines, style });
    const id = String(n + 1).padStart(3, '0');
    writeFileSync(join(setDir, `${id}.jpg`), Buffer.from(dataUrl.url.split(',')[1], 'base64'));
    writeFileSync(join(setDir, `${id}.txt`), `${dataUrl.text}\n`);
  }
}

// ── Main ────────────────────────────────────────────────────────────────────
const preview = opt('base', null) ? { base: opt('base'), stop: () => {} } : await startPreview();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await context.addInitScript(() => {
  localStorage.setItem('ui.lang', 'en');
  localStorage.setItem('ocr.autocorrect', '0');
});
const page = await context.newPage();

try {
  if (demo) await makeDemoSet(page, preview.base, demo);
  if (!existsSync(setDir)) throw new Error(`No test set at ${setDir}`);
  const images = readdirSync(setDir).filter((f) => IMAGE.test(f)).sort()
    .filter((f) => existsSync(join(setDir, `${basename(f, extname(f))}.txt`))).slice(0, limit);
  if (!images.length) throw new Error(`No image + .txt pairs in ${setDir}`);

  console.log(`Building the corrector (${RULES.minCount}+ counts, look-alike edits only)…`);
  const corrector = buildCorrector();
  const pages = [];
  const outcomes = { fixed: [], worse: [], stillWrong: [] };
  let uncertainCount = 0;
  let uncertainFirstRight = 0;

  for (const [i, file] of images.entries()) {
    const id = basename(file, extname(file));
    const reference = readFileSync(join(setDir, `${id}.txt`), 'utf8');
    process.stdout.write(`  ${i + 1}/${images.length} ${file} … `);
    const raw = await readWithApp(page, preview.base, join(setDir, file));
    const result = corrector.correctText(raw);
    const corrected = result.text;

    const refLen = [...canon(reference)].length;
    const refWords = words(reference).length;
    const row = {
      id, refChars: refLen, refWords,
      charEdits: { before: charEdits(reference, raw), after: charEdits(reference, corrected) },
      wordEdits: { before: wordEdits(reference, raw), after: wordEdits(reference, corrected) },
      corrections: result.changes.filter((c) => c.kind === 'corrected').length,
    };
    pages.push(row);
    console.log(`CER ${(100 * row.charEdits.before / refLen).toFixed(1)}% → ${(100 * row.charEdits.after / refLen).toFixed(1)}%`);

    // Each changed word against the reference word it stands for.
    const rawWords = words(raw);
    const fixedWords = words(corrected);
    const refAt = new Map();
    for (const op of alignWords(words(reference), rawWords)) if (op.hypIndex !== undefined && op.op !== 'ins') refAt.set(op.hypIndex, op.ref);
    for (let j = 0; j < rawWords.length; j++) {
      if (rawWords[j] === fixedWords[j]) continue;
      const truth = refAt.get(j) ?? null;
      const item = { page: id, ocr: rawWords[j], corrected: fixedWords[j], truth, context: rawWords.slice(Math.max(0, j - 3), j + 4).join(' ') };
      if (truth === rawWords[j]) outcomes.worse.push(item);
      else if (truth === fixedWords[j]) outcomes.fixed.push(item);
      else outcomes.stillWrong.push(item);
    }
    for (const ch of result.changes.filter((c) => c.kind === 'uncertain')) {
      uncertainCount++;
      const j = words(corrected.slice(0, ch.start)).length;
      if (ch.suggestions[0] && refAt.get(j) === ch.suggestions[0]) uncertainFirstRight++;
    }
  }

  const sum = (key, when) => pages.reduce((s, p) => s + p[key][when], 0);
  const chars = pages.reduce((s, p) => s + p.refChars, 0);
  const wordsTotal = pages.reduce((s, p) => s + p.refWords, 0);
  const pct = (x) => `${(100 * x).toFixed(2)}%`;
  const summary = {
    set: setDir.replace(`${ROOT}/`, ''), demo: Boolean(demo), pages: pages.length, referenceChars: chars, referenceWords: wordsTotal,
    cer: { before: sum('charEdits', 'before') / chars, after: sum('charEdits', 'after') / chars },
    wer: { before: sum('wordEdits', 'before') / wordsTotal, after: sum('wordEdits', 'after') / wordsTotal },
    changedWords: outcomes.fixed.length + outcomes.worse.length + outcomes.stillWrong.length,
    fixed: outcomes.fixed.length, madeWorse: outcomes.worse.length, stillWrong: outcomes.stillWrong.length,
    uncertainWords: uncertainCount, uncertainFirstSuggestionRight: uncertainFirstRight,
    rules: corrector.rules,
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'report.json'), JSON.stringify({ summary, pages, outcomes }, null, 1));
  const examples = (list, n) => list.slice(0, n).map((o) => `| ${o.page} | ${o.ocr} | ${o.corrected} | ${o.truth ?? '—'} | ${o.context} |`).join('\n');
  const md = `# Post-OCR correction: before and after

${summary.demo ? '> **Demo set**: synthetic degraded pages from held-out Wikipedia sentences. Not a measurement of real scans.\n' : ''}
Test set: \`${summary.set}\`, ${summary.pages} pages, ${chars} characters, ${wordsTotal} words.

| | Without correction | With correction |
| --- | --- | --- |
| CER (character error rate) | ${pct(summary.cer.before)} | ${pct(summary.cer.after)} |
| WER (word error rate) | ${pct(summary.wer.before)} | ${pct(summary.wer.after)} |

Words changed: ${summary.changedWords} · fixed **${summary.fixed}** · made worse **${summary.madeWorse}** · changed but still wrong ${summary.stillWrong}.
Left as "uncertain" with suggestions: ${uncertainCount} (first suggestion right for ${uncertainFirstRight}).

## Words the correction made worse

${outcomes.worse.length ? `| Page | OCR (right) | Changed to | Truth | Context |\n| --- | --- | --- | --- | --- |\n${examples(outcomes.worse, 100)}` : 'None.'}

## Examples of fixed words

| Page | OCR | Corrected | Truth | Context |
| --- | --- | --- | --- | --- |
${examples(outcomes.fixed, 10)}

## Changed but still wrong

${outcomes.stillWrong.length ? `| Page | OCR | Changed to | Truth | Context |\n| --- | --- | --- | --- | --- |\n${examples(outcomes.stillWrong, 30)}` : 'None.'}

## Per page

| Page | CER before | CER after | WER before | WER after | Corrections |
| --- | --- | --- | --- | --- | --- |
${pages.map((p) => `| ${p.id} | ${pct(p.charEdits.before / p.refChars)} | ${pct(p.charEdits.after / p.refChars)} | ${pct(p.wordEdits.before / p.refWords)} | ${pct(p.wordEdits.after / p.refWords)} | ${p.corrections} |`).join('\n')}
`;
  writeFileSync(join(outDir, 'report.md'), md);
  console.log(`\nCER ${pct(summary.cer.before)} → ${pct(summary.cer.after)} · WER ${pct(summary.wer.before)} → ${pct(summary.wer.after)}`);
  console.log(`changed ${summary.changedWords}: fixed ${summary.fixed}, made worse ${summary.madeWorse}, still wrong ${summary.stillWrong}; uncertain ${uncertainCount} (first suggestion right ${uncertainFirstRight})`);
  console.log(`Report: ${join(outDir, 'report.md').replace(`${ROOT}/`, '')}`);
} finally {
  await browser.close();
  preview.stop();
}
