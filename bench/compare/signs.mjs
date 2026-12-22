#!/usr/bin/env node
/**
 * The real photos of the comparison: words on signs in Ürümqi and elsewhere,
 * the test part of https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST (MIT).
 *
 *   node bench/compare/signs.mjs DATASET_FOLDER [WORK] [--all]     # WORK: bench/compare/work
 *
 * copies the 100 that every tool read, with --all all 769, to
 * WORK/signs/sign-word-<n>.jpg, each with a .txt of its word.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Chosen by chance, before anything had read them. */
const COMPARED = new Set([
  0, 21, 24, 27, 39, 41, 45, 53, 56, 64, 93, 108, 109, 117, 123, 124, 127, 131, 167, 169, 175, 177, 204,
  209, 232, 240, 246, 247, 256, 258, 259, 264, 270, 281, 282, 293, 297, 310, 311, 322, 332, 337, 339,
  340, 347, 356, 357, 359, 368, 378, 381, 383, 384, 389, 395, 400, 401, 419, 427, 435, 446, 457, 466,
  485, 486, 490, 497, 499, 500, 502, 505, 508, 540, 546, 548, 551, 571, 573, 577, 578, 579, 585, 600,
  601, 615, 616, 629, 649, 655, 661, 681, 684, 692, 728, 732, 736, 742, 747, 751, 754,
]);

const all = process.argv.includes('--all');
const [dataset, work = join(dirname(fileURLToPath(import.meta.url)), 'work')] = process.argv.slice(2).filter((a) => a !== '--all');
if (!dataset) {
  console.error('Where is the unpacked dataset?  node bench/compare/signs.mjs DATASET_FOLDER [WORK] [--all]');
  process.exit(1);
}
const target = join(work, 'signs');
mkdirSync(target, { recursive: true });
const labels = readFileSync(join(dataset, 'test-real-label.txt'), 'utf8').split('\n').filter(Boolean)
  .map((label) => label.split('\t')).filter(([picture]) => all || COMPARED.has(Number(basename(picture, '.jpg'))));
for (const [picture, word] of labels) {
  const name = `sign-word-${basename(picture, '.jpg')}`;
  copyFileSync(join(dataset, picture), join(target, `${name}.jpg`));
  writeFileSync(join(target, `${name}.txt`), word.trim());
}
console.log(`${labels.length} photos are in ${target}.`);
