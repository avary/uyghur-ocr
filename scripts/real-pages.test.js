import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createZip } from '../src/export/zip';
import { checkLines, linesOf, readZip } from './real-pages';

/** The first 24 bytes of a PNG, which is all that is read. */
function png(width, height) {
  const b = Buffer.alloc(24);
  b.write('\x89PNG\r\n\x1a\n', 'latin1');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}
const zipOf = (texts) => Buffer.from(createZip(texts.flatMap((text, i) => [
  { name: `ground-truth/p001_l000${i}.png`, data: new Uint8Array(png(400, 40)) },
  { name: `ground-truth/p001_l000${i}.gt.txt`, data: `${text}\n` },
])));
const good = 'بۇ بىر قۇر تېكىست';

describe('real pages', () => {
  it('reads the lines of the app\'s ZIP', () => {
    const lines = linesOf(readZip(zipOf([good, '  ئىككىنچى   قۇر '])));
    expect(lines.map((l) => [l.name, l.text, l.width, l.height])).toEqual([
      ['p001_l0000', good, 400, 40], ['p001_l0001', 'ئىككىنچى قۇر', 400, 40],
    ]);
    expect(checkLines(lines)).toEqual([]);
  });

  it('finds empty lines and letters from other keyboards', () => {
    const problems = checkLines(linesOf(readZip(zipOf(['', 'کىتاب', 'hello', '1985']))));
    expect(problems.map((p) => [p.name, p.level])).toEqual([
      ['p001_l0000', 'error'], ['p001_l0001', 'check'], ['p001_l0002', 'check'],
    ]);
    expect(problems[1].message).toContain('ك');
  });

  it('finds a text that does not fit its image', () => {
    const line = (name, text) => ({ name, text, width: 400, height: 40 });
    const lines = Array.from({ length: 12 }, (_, i) => line(`l${i}`, good));
    const problems = checkLines([...lines, line('odd', `${good} ${good} ${good}`)]);
    expect(problems.map((p) => p.name)).toEqual(['odd']);
  });

  it('adds a book once, with its source, and refuses one without rights', () => {
    const dir = mkdtempSync(join(tmpdir(), 'real-'));
    writeFileSync(join(dir, 'a.zip'), zipOf([good, '']));
    const run = (...more) => execFileSync('node', ['scripts/add-real-pages.mjs', join(dir, 'a.zip'), '--out', dir, '--id', 'kitab-1985',
      '--title', 'كىتاب', '--year', '1985', '--capture', 'scanner', '--split', 'test', ...more], { encoding: 'utf8', stdio: 'pipe' });
    expect(() => run()).toThrow(/rights/);
    expect(existsSync(join(dir, 'test'))).toBe(false);
    run('--rights', 'public domain');
    expect(readdirSync(join(dir, 'test'))).toEqual(['kitab-1985-p001_l0000.gt.txt', 'kitab-1985-p001_l0000.png']);
    expect(readFileSync(join(dir, 'sources.tsv'), 'utf8')).toMatch(/kitab-1985\ttest\t1\t1\tكىتاب\t\t1985\tscanner\tpublic domain/);
    expect(() => run('--rights', 'public domain')).toThrow(/already/);
  });
});
