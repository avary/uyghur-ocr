#!/usr/bin/env node
/**
 * The real photos of the comparison: words on signs in Ürümqi and elsewhere,
 * the test part of https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST (MIT).
 *
 *   node bench/compare/signs.mjs DATASET_FOLDER [WORK]     # WORK: bench/compare/work
 *
 * copies them to WORK/signs/sign-word-<n>.jpg, each with a .txt of its word.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [dataset, work = join(dirname(fileURLToPath(import.meta.url)), 'work')] = process.argv.slice(2);
if (!dataset) {
  console.error('Where is the unpacked dataset?  node bench/compare/signs.mjs DATASET_FOLDER [WORK]');
  process.exit(1);
}
const target = join(work, 'signs');
mkdirSync(target, { recursive: true });
const labels = readFileSync(join(dataset, 'test-real-label.txt'), 'utf8').split('\n').filter(Boolean);
for (const label of labels) {
  const [picture, word] = label.split('\t');
  const name = `sign-word-${basename(picture, '.jpg')}`;
  copyFileSync(join(dataset, picture), join(target, `${name}.jpg`));
  writeFileSync(join(target, `${name}.txt`), word.trim());
}
console.log(`${labels.length} photos are in ${target}.`);
