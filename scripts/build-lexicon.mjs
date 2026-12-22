#!/usr/bin/env node
/**
 * Build the Uyghur word-frequency lexicon and the held-out benchmark corpus
 * from a Uyghur Wikipedia articles dump.
 *
 * Usage:
 *   curl -LO https://dumps.wikimedia.org/ugwiki/latest/ugwiki-latest-pages-articles.xml.bz2
 *   npx vite-node scripts/build-lexicon.mjs -- ugwiki-latest-pages-articles.xml.bz2
 *
 * Options (after the dump path):
 *   --min-count N     drop words seen fewer than N times (default 3)
 *   --max-words N     keep at most N most frequent words (default 60000)
 *   --holdout N       hold out every Nth article for the benchmark (default 20)
 *   --bench-lines N   benchmark sentences to keep (default 400)
 *
 * Writes:
 *   public/lexicon/ug-wiki.tsv     "word<TAB>count", most frequent first
 *   bench/corpus/ugwiki-heldout.txt one sentence per line, never seen by the lexicon
 *
 * Why a held-out split: the benchmark measures how much the lexicon helps
 * correction. If benchmark sentences were also counted into the lexicon, every
 * word in them would be "known" and the result would be flattering nonsense.
 * Articles are split by page id, so the split is stable across rebuilds.
 *
 * The text is Wikipedia's, licensed CC BY-SA 4.0. A frequency list is a fact
 * about the corpus rather than a copy of it, but the attribution file written
 * beside each output says where it came from regardless.
 */

import { spawn } from 'node:child_process';
import { isExcluded, mentionsExcluded } from './excluded-words.mjs';
import { dropRareVowelVariants } from './lexicon-variants.mjs';
import { createInterface } from 'node:readline';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalize } from '@uyghurcommunity/spell';
import { words as tokenWords } from '@uyghurcommunity/spell';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2).filter((a) => a !== '--');
const dumpPath = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : Number(args[i + 1]);
};
const MIN_COUNT = option('min-count', 3);
const MAX_WORDS = option('max-words', 60000);
const HOLDOUT = option('holdout', 20);
const BENCH_LINES = option('bench-lines', 400);

if (!dumpPath) {
  console.error('usage: vite-node scripts/build-lexicon.mjs -- <ugwiki-pages-articles.xml.bz2>');
  process.exit(1);
}

/** The 32 letters of the Uyghur Arabic alphabet plus the hamza carrier ئ. */
const UYGHUR_WORD = /^[ابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيەئ]+$/;

/**
 * Strip wiki markup down to running prose. Deliberately crude: it only needs
 * to be good enough that the surviving tokens are words someone wrote, and a
 * word that leaks through from a template name is filtered by the count floor.
 */
export function stripWikitext(text) {
  let out = text;
  // Nested templates and tables: remove innermost first, repeatedly.
  for (let i = 0; i < 8; i++) {
    const before = out;
    out = out.replace(/\{\{[^{}]*\}\}/g, ' ').replace(/\{\|[^{}]*?\|\}/gs, ' ');
    if (out === before) break;
  }
  return out
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<ref[^>]*\/>/g, ' ')
    .replace(/<ref[\s\S]*?<\/ref>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[\[(?:[^\]|]*:)[^\]]*\]\]/g, ' ') // files, categories, interwiki
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') // [[target|label]] → label
    .replace(/\[https?:[^\s\]]+\s?([^\]]*)\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/^[=*#:;|!].*$/gm, (line) => (line.startsWith('=') ? '' : line.replace(/^[*#:;|!]+/, '')))
    .replace(/&[a-z]+;/g, ' ');
}

/** Split prose into sentences on Uyghur and Latin terminal punctuation. */
function sentences(text) {
  return text
    .split(/(?<=[.!؟?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** A benchmark sentence must be clean Uyghur prose of a renderable length. */
function isBenchmarkSentence(sentence) {
  if (sentence.length < 40 || sentence.length > 160) return false;
  if (/[A-Za-z0-9()[\]{}|=<>/\\]/.test(sentence)) return false;
  const ws = tokenWords(sentence).map((t) => t.text);
  return ws.length >= 5 && ws.every((w) => UYGHUR_WORD.test(w));
}

async function* pages(path) {
  const child = spawn('bzcat', [path], { stdio: ['ignore', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let id = null;
  let ns = null;
  let inText = false;
  let buffer = [];

  for await (const line of lines) {
    if (line.includes('<page>')) {
      id = null;
      ns = null;
    }
    if (id === null) {
      const m = line.match(/^\s*<id>(\d+)<\/id>/);
      if (m) id = Number(m[1]);
    }
    const nsMatch = line.match(/<ns>(\d+)<\/ns>/);
    if (nsMatch) ns = Number(nsMatch[1]);

    if (!inText) {
      const start = line.indexOf('<text');
      if (start === -1) continue;
      const open = line.indexOf('>', start);
      if (line.slice(start, open).endsWith('/')) continue; // <text ... />
      inText = true;
      buffer = [line.slice(open + 1)];
    } else {
      buffer.push(line);
    }

    const last = buffer[buffer.length - 1];
    const close = last.indexOf('</text>');
    if (close !== -1) {
      buffer[buffer.length - 1] = last.slice(0, close);
      inText = false;
      const body = decodeXml(buffer.join('\n'));
      if (ns === 0 && !/^#(REDIRECT|قايتا)/i.test(body.trim())) yield { id, body };
    }
  }
}

function decodeXml(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&');
}

const counts = new Map();
const bench = [];
let articles = 0;
let held = 0;

for await (const { id, body } of pages(dumpPath)) {
  articles++;
  const prose = normalize(stripWikitext(body), { collapseWhitespace: false });

  if (id % HOLDOUT === 0) {
    held++;
    for (const s of sentences(prose)) if (isBenchmarkSentence(s)) bench.push(s);
    continue;
  }

  for (const token of tokenWords(prose)) {
    const w = token.text;
    if (w.length < 2 || !UYGHUR_WORD.test(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
}

// Drop rare rounded-vowel misspellings (مۈمكىن beside مۇمكىن) so OCR making the
// same slip is not accepted as a real word. See scripts/lexicon-variants.mjs.
const { kept, dropped } = dropRareVowelVariants(counts);
console.error(`dropped ${dropped.length} rare vowel-swap variants`);

const ranked = [...kept]
  .filter(([w, n]) => n >= MIN_COUNT && !isExcluded(w))
  .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  .slice(0, MAX_WORDS);

// Deterministic sample of the held-out sentences, spread across the corpus
// rather than the first N, and deduplicated.
const uniqueBench = [...new Set(bench)].filter((line) => !mentionsExcluded(line));
const step = Math.max(1, Math.floor(uniqueBench.length / BENCH_LINES));
const benchSample = uniqueBench.filter((_, i) => i % step === 0).slice(0, BENCH_LINES);

const attribution = (what) =>
  `${what} derived from the Uyghur Wikipedia articles dump (${new Date().toISOString().slice(0, 10)}).\n` +
  'Source text: https://ug.wikipedia.org — licensed CC BY-SA 4.0 by Wikipedia contributors.\n' +
  'Regenerate with scripts/build-lexicon.mjs. Not reviewed by a native speaker: Wikipedia\n' +
  'contains typos, so the count floor filters rare forms but cannot guarantee correctness.\n';

const lexDir = resolve(ROOT, 'public/lexicon');
mkdirSync(lexDir, { recursive: true });
writeFileSync(resolve(lexDir, 'ug-wiki.tsv'), ranked.map(([w, n]) => `${w}\t${n}`).join('\n') + '\n');
writeFileSync(resolve(lexDir, 'ATTRIBUTION.txt'), attribution('ug-wiki.tsv is a word-frequency list'));

const benchDir = resolve(ROOT, 'bench/corpus');
mkdirSync(benchDir, { recursive: true });
writeFileSync(resolve(benchDir, 'ugwiki-heldout.txt'), benchSample.join('\n') + '\n');
writeFileSync(resolve(benchDir, 'ATTRIBUTION.txt'), attribution('ugwiki-heldout.txt, ugwiki-heldout-2.txt and ugwiki-heldout-3.txt hold sentences quoted verbatim')
  + 'ugwiki-heldout-2.txt and ugwiki-heldout-3.txt were chosen once, from the same kept-out articles,\n'
  + 'for the second and the third set of pages in bench/compare/; the script leaves them alone.\n');

const tokens = [...counts.values()].reduce((a, b) => a + b, 0);
const covered = ranked.reduce((a, [, n]) => a + n, 0);
console.log(`articles ${articles} (held out ${held}), tokens ${tokens}, distinct ${counts.size}`);
console.log(`lexicon ${ranked.length} words (min count ${MIN_COUNT}), token coverage ${(100 * covered / tokens).toFixed(1)}%`);
console.log(`benchmark ${benchSample.length} sentences from ${uniqueBench.length} candidates`);
