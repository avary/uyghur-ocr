// 3. Draw every line of work/plan.json: node render.mjs FONT_FOLDER
import { chromium } from 'playwright';
import fs from 'node:fs';

const rows = JSON.parse(fs.readFileSync('work/plan.json', 'utf8'));
fs.mkdirSync('work/img', { recursive: true });
const byFont = new Map();
for (const r of rows) byFont.set(r.font, [...(byFont.get(r.font) ?? []), r]);
const queue = [...byFont];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function work() {
  while (queue.length) {
    const [font, list] = queue.pop();
    const data = fs.readFileSync(`${process.argv[2]}/${font}.ttf`).toString('base64');
    const page = await browser.newPage({ viewport: { width: 3600, height: 900 } });
    const style = `@font-face{font-family:L;src:url(data:font/ttf;base64,${data})} body{margin:0;background:#fff}
      div{font-family:L;line-height:1.75;direction:rtl;padding:2px 12px;width:max-content;white-space:nowrap}`;
    await page.setContent(`<style>${style}</style><main></main>`);
    await page.evaluate((items) => {
      for (const { text, size } of items) {
        const div = document.createElement('div');
        div.textContent = text;
        div.style.fontSize = `${size}px`;
        document.querySelector('main').append(div);
      }
    }, list);
    await page.evaluate(() => document.fonts.ready);
    const divs = await page.$$('div');
    for (let i = 0; i < divs.length; i += 1) await divs[i].screenshot({ path: `work/img/${list[i].id}.png` });
    await page.close();
  }
}
await Promise.all([work(), work(), work(), work()]);
await browser.close();
console.log('rendered', rows.length);
