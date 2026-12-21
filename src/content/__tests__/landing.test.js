import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openProject, why } from '../landing';

const ARABIC = /[\u0600-\u06FF]/;

describe('landing page', () => {
  it('shows an example image that exists', () => {
    expect(existsSync(`public${why.example.image}`)).toBe(true);
  });

  it('has the open-project section in both languages, with secure links', () => {
    for (const item of openProject.items) {
      for (const pair of [item.title, item.text, item.link]) {
        expect(pair.ug).toMatch(ARABIC);
        expect(pair.en).not.toMatch(ARABIC);
      }
      expect(item.href).toMatch(/^https:\/\//);
    }
  });

  it('claims no ratings: the app does not collect any', () => {
    for (const page of ['index.html', 'ocr/index.html']) {
      const html = readFileSync(page, 'utf8');
      expect(html).not.toContain('aggregateRating');
      for (const [, json] of html.matchAll(/ld\+json">([\s\S]*?)<\/script>/g)) {
        if (!json.includes('{{')) expect(() => JSON.parse(json)).not.toThrow();
      }
    }
  });

  it('serves the same funding proof as the repository', () => {
    const file = '.well-known/funding-manifest-urls';
    expect(readFileSync(`public/${file}`, 'utf8')).toBe(readFileSync(file, 'utf8'));
  });
});
