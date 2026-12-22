import { describe, expect, it } from 'vitest';
import { convexHull, corners, findBoxes, outerBox, smallestBox } from '../boxes';

/** A map with filled, possibly tilted, bars of the given value. */
function drawMap(width, height, bars) {
  const data = new Float32Array(width * height);
  for (const { cx, cy, w, h, angle = 0, value = 0.9 } of bars) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = (x - cx) * Math.cos(angle) + (y - cy) * Math.sin(angle);
        const v = (y - cy) * Math.cos(angle) - (x - cx) * Math.sin(angle);
        if (Math.abs(u) <= w / 2 && Math.abs(v) <= h / 2) data[y * width + x] = value;
      }
    }
  }
  return { data, width, height };
}

describe('convexHull', () => {
  it('keeps only the outline', () => {
    const hull = convexHull([[0, 0], [4, 0], [4, 4], [0, 4], [2, 2], [2, 0]]);
    expect(hull).toHaveLength(4);
    expect(hull).not.toContainEqual([2, 2]);
  });

  it('copes with points on one line and with a single point', () => {
    expect(convexHull([[0, 0], [1, 0], [2, 0], [5, 0]])).toHaveLength(2);
    expect(convexHull([[3, 3]])).toEqual([[3, 3]]);
  });
});

describe('smallestBox', () => {
  it('follows the tilt of the points', () => {
    const angle = 0.2;
    const points = [[-50, -5], [50, -5], [50, 5], [-50, 5]].map(([x, y]) => [
      100 + x * Math.cos(angle) - y * Math.sin(angle),
      80 + x * Math.sin(angle) + y * Math.cos(angle),
    ]);
    const box = smallestBox(points);
    expect(box.cx).toBeCloseTo(100);
    expect(box.cy).toBeCloseTo(80);
    expect(box.width).toBeCloseTo(100);
    expect(box.height).toBeCloseTo(10);
    expect(box.angle).toBeCloseTo(angle);
  });

  it('keeps the angle within 45 degrees of level', () => {
    const box = smallestBox([[0, 0], [10, 0], [10, 60], [0, 60]]);
    expect(Math.abs(box.angle)).toBeLessThanOrEqual(Math.PI / 4 + 1e-9);
    expect(box.width).toBeCloseTo(10);
    expect(box.height).toBeCloseTo(60);
  });
});

describe('findBoxes', () => {
  it('finds each line, from top to bottom, and grows the core back to the letters', () => {
    const boxes = findBoxes(drawMap(200, 100, [{ cx: 100, cy: 70, w: 120, h: 8 }, { cx: 110, cy: 30, w: 100, h: 8 }]));
    expect(boxes).toHaveLength(2);
    expect(boxes[0].cy).toBeLessThan(boxes[1].cy);
    // Core 100 x 8: grows by 100*8*1.5 / (2*108), about 5.6 on every side.
    expect(boxes[0].height).toBeGreaterThan(17);
    expect(boxes[0].height).toBeLessThan(21);
    expect(boxes[0].width).toBeGreaterThan(109);
    expect(boxes[0].score).toBeCloseTo(0.9);
  });

  it('gives a tilted line a tilted box', () => {
    const [box] = findBoxes(drawMap(300, 200, [{ cx: 150, cy: 100, w: 220, h: 10, angle: -0.15 }]));
    expect(box.angle).toBeCloseTo(-0.15, 1);
    expect(box.height).toBeLessThan(35);
  });

  it('drops specks and blobs it is not sure of', () => {
    expect(findBoxes(drawMap(100, 60, [{ cx: 50, cy: 30, w: 2, h: 2 }]))).toEqual([]);
    expect(findBoxes(drawMap(100, 60, [{ cx: 50, cy: 30, w: 60, h: 8, value: 0.4 }]))).toEqual([]);
  });

  it('answers in picture coordinates', () => {
    const [box] = findBoxes(drawMap(200, 100, [{ cx: 100, cy: 50, w: 100, h: 8 }]), { scaleX: 3, scaleY: 2 });
    expect(box.cx).toBeCloseTo(301.5, 0);
    expect(box.cy).toBeCloseTo(101, 0);
    expect(box.width).toBeGreaterThan(320);
  });
});

describe('corners and outerBox', () => {
  it('describe the same rectangle', () => {
    const box = { cx: 50, cy: 40, width: 60, height: 20, angle: 0 };
    expect(corners(box)).toEqual([[20, 30], [80, 30], [80, 50], [20, 50]]);
    expect(outerBox(box)).toEqual({ x0: 20, y0: 30, x1: 80, y1: 50 });
  });
});
