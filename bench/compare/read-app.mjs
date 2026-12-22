#!/usr/bin/env node
/**
 * Read pictures in the app itself, as a visitor does: choose the file, press
 * "Extract text", take what comes out. Works with any address the app runs at.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   BASE=http://localhost:4173 node bench/compare/read-app.mjs OUT PICTURES...
 *
 * writes OUT/<picture>.txt, and the times to OUT/times.json. Pictures that have
 * been read before are left alone, so it can be stopped and started again.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';
import { chromium } from 'playwright';

const [out, ...pictures] = process.argv.slice(2);
const base = process.env.BASE ?? 'http://localhost:4173';
if (!out || !pictures.length) {
  console.error('node bench/compare/read-app.mjs OUT PICTURES...');
  process.exit(1);
}
mkdirSync(out, { recursive: true });
const timesFile = join(out, 'times.json');
const times = existsSync(timesFile) ? JSON.parse(readFileSync(timesFile, 'utf8')) : {};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
await context.addInitScript(() => localStorage.setItem('ui.lang', 'en'));
const page = await context.newPage();

for (const picture of pictures) {
  const { name } = parse(picture);
  if (existsSync(join(out, `${name}.txt`))) continue;
  await page.goto(`${base}/ocr`, { waitUntil: 'load' });
  await page.locator('input[type=file]').first().setInputFiles(picture);
  const start = page.getByRole('button', { name: /Extract text/ }).last();
  await start.waitFor({ timeout: 20000 });
  const before = Date.now();
  await start.click();
  // Done when the progress box is gone again, and there is a result or the
  // button is back because there was nothing to read.
  await page.waitForFunction(() => {
    if (document.querySelector('[data-testid=processing-status]')) {
      window.wasBusy = true;
      return false;
    }
    if (document.querySelector('[data-testid=workspace]')) return true;
    const button = [...document.querySelectorAll('button')].find((b) => /Extract text/.test(b.textContent));
    return window.wasBusy && button && !button.disabled;
  }, null, { timeout: 300000, polling: 50 });
  times[name] = Date.now() - before;
  const result = page.locator('#result-text');
  writeFileSync(join(out, `${name}.txt`), (await result.count()) ? await result.inputValue() : '');
  writeFileSync(timesFile, JSON.stringify(times));
}
await browser.close();
const all = Object.values(times);
console.log(`${all.length} pictures, ${(all.reduce((a, b) => a + b, 0) / all.length / 1000).toFixed(1)} seconds each.`);
