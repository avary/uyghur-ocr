import { describe, expect, it } from 'vitest';
import { LINE_HEIGHT, lineInput, pageInput } from '../crop';

function picture(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set([...paint(x, y), 255], (y * width + x) * 4);
  }
  return { data, width, height };
}

describe('pageInput', () => {
  it('shrinks to the finder size, in multiples of 32', () => {
    const input = pageInput(picture(400, 200, () => [255, 255, 255]), 128);
    expect([input.width, input.height]).toEqual([128, 64]);
    expect(input.data).toHaveLength(3 * 128 * 64);
    expect(input.scaleX).toBeCloseTo(3.125);
    expect(input.data[0]).toBeCloseTo((1 - 0.485) / 0.229, 4);
  });

  it('never enlarges, and never goes below one step', () => {
    const input = pageInput(picture(70, 10, () => [0, 0, 0]));
    expect([input.width, input.height]).toEqual([64, 32]);
  });

  it('puts blue first', () => {
    const input = pageInput(picture(32, 32, () => [255, 0, 0]));
    const size = 32 * 32;
    expect(input.data[0]).toBeLessThan(0);
    expect(input.data[2 * size]).toBeGreaterThan(0);
  });
});

describe('lineInput', () => {
  it('brings a line to the reader height, draws it wider and pads a short one with grey', () => {
    const image = picture(200, 100, () => [0, 0, 0]);
    const line = lineInput(image, { cx: 100, cy: 50, width: 50, height: 40, angle: 0 });
    expect(line.height).toBe(LINE_HEIGHT);
    expect(line.width).toBe(128);
    // 50 x 40 is 60 x 48 at this height, and 84 wide after stretching.
    expect(line.data[0]).toBeCloseTo(-1);
    expect(line.data[83]).toBeCloseTo(-1);
    expect(line.data[84]).toBe(0);
    expect(line.scale).toBeCloseTo(50 / 84);
  });

  it('squeezes a line that is far too long', () => {
    const image = picture(3000, 20, () => [0, 0, 0]);
    const line = lineInput(image, { cx: 1500, cy: 10, width: 3000, height: 20, angle: 0 });
    expect(line.width).toBe(3200);
    expect(line.scale).toBeCloseTo(3000 / 3200);
  });

  it('averages when shrinking, so that thin strokes and dots are kept', () => {
    // Every fourth row is black: a quarter of the light goes everywhere.
    const image = picture(480, 192, (_x, y) => (y % 4 === 0 ? [0, 0, 0] : [255, 255, 255]));
    const line = lineInput(image, { cx: 240, cy: 96, width: 480, height: 192, angle: 0 });
    const values = [...line.data.slice(0, 100)];
    expect(Math.max(...values)).toBeLessThan(0.65);
    expect(Math.min(...values)).toBeGreaterThan(0.35);
  });

  it('cuts along the tilt', () => {
    const angle = 0.2;
    // A black band along the tilt, 20 pixels high, on white.
    const image = picture(300, 200, (x, y) => {
      const v = (y - 100) * Math.cos(angle) - (x - 150) * Math.sin(angle);
      return Math.abs(v) < 10 ? [0, 0, 0] : [255, 255, 255];
    });
    const line = lineInput(image, { cx: 150, cy: 100, width: 200, height: 40, angle });
    const row = (y) => [...line.data.slice(y * line.width, y * line.width + 200)];
    expect(Math.max(...row(24))).toBeLessThan(-0.9);
    expect(Math.min(...row(3))).toBeGreaterThan(0.9);
    expect(Math.min(...row(44))).toBeGreaterThan(0.9);
  });

  it('goes on with the edge pixel outside the picture', () => {
    const image = picture(50, 20, () => [200, 200, 200]);
    const line = lineInput(image, { cx: 25, cy: 10, width: 80, height: 30, angle: 0 });
    expect(line.data[0]).toBeCloseTo(200 / 127.5 - 1, 4);
  });
});
