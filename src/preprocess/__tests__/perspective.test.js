import { describe, expect, it } from 'vitest';
import { createRaster } from '../raster';
import { resize } from '../ops';
import { findPage, homography, project, warpPerspective, polygonArea, pageAspect } from '../perspective';
import { LINE_READER_PRESET, runPipeline } from '../pipeline';

/**
 * A synthetic phone photo: a light page with dark text bars, seen as the
 * quadrilateral `quad` on a dark table.
 */
function photo({ width = 600, height = 800, quad, pageW = 420, pageH = 594, paper = 235, table = 70 }) {
  const img = createRaster(width, height);
  const toPage = homography(quad, [[0, 0], [pageW, 0], [pageW, pageH], [0, pageH]]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = project(toPage, x + 0.5, y + 0.5);
      let value = table;
      if (u >= 0 && u < pageW && v >= 0 && v < pageH) {
        // Text lines: 10 px bars every 30 px, inside a 40 px margin.
        const inText = u > 40 && u < pageW - 40 && v > 40 && v < pageH - 40 && (v - 40) % 30 < 10;
        value = inText ? 30 : paper;
      }
      const i = (y * width + x) * 4;
      img.data[i] = value; img.data[i + 1] = value; img.data[i + 2] = value;
    }
  }
  return img;
}

/**
 * Where an A4 page's corners land in a 600×800 photo taken by a camera
 * (focal length 900 px) tilted `pitch` and `yaw` degrees: a real perspective,
 * not just any quadrilateral.
 */
function cameraQuad({ pitch = 25, yaw = 15, roll = 4, distance = 1250, w = 420, h = 594 } = {}) {
  const r = (d) => (d * Math.PI) / 180;
  const [a, b, c] = [r(pitch), r(yaw), r(roll)];
  const rotate = ([x, y, z]) => {
    let [x1, y1, z1] = [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
    [x1, z1] = [x1 * Math.cos(b) + z1 * Math.sin(b), -x1 * Math.sin(b) + z1 * Math.cos(b)];
    [x1, y1] = [x1 * Math.cos(c) - y1 * Math.sin(c), x1 * Math.sin(c) + y1 * Math.cos(c)];
    return [x1, y1, z1];
  };
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => {
    const [X, Y, Z] = rotate([x, y, 0]);
    return [300 + (900 * X) / (Z + distance), 400 + (900 * Y) / (Z + distance)];
  });
}

const tilted = cameraQuad();

describe('homography', () => {
  it('maps each corner onto its target', () => {
    const to = [[0, 0], [100, 0], [100, 50], [0, 50]];
    const H = homography(tilted, to);
    tilted.forEach(([x, y], i) => {
      const [u, v] = project(H, x, y);
      expect(u).toBeCloseTo(to[i][0], 6);
      expect(v).toBeCloseTo(to[i][1], 6);
    });
  });
  it('refuses a degenerate quadrilateral', () => {
    expect(() => homography([[0, 0], [1, 1], [2, 2], [3, 3]], tilted)).toThrow();
  });
});

describe('findPage', () => {
  it('finds a page photographed at an angle, corners within 2% of the frame', () => {
    const found = findPage(photo({ quad: tilted }));
    expect(found).not.toBeNull();
    found.corners.forEach(([x, y], i) => {
      expect(Math.hypot(x - tilted[i][0], y - tilted[i][1])).toBeLessThan(0.02 * 800);
    });
  });

  it('leaves a page that already fills the frame alone', () => {
    const full = [[0, 0], [600, 0], [600, 800], [0, 800]];
    expect(findPage(photo({ quad: full }))).toBeNull();
  });

  it('finds nothing in a plain photo', () => {
    const img = createRaster(400, 300);
    img.data.fill(128);
    expect(findPage(img)).toBeNull();
  });

  it('does not mistake a round light blob for a page', () => {
    const img = createRaster(400, 400);
    for (let y = 0; y < 400; y++) {
      for (let x = 0; x < 400; x++) {
        const v = Math.hypot(x - 200, y - 200) < 150 ? 230 : 60;
        const i = (y * 400 + x) * 4;
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v;
      }
    }
    expect(findPage(img)).toBeNull();
  });

  it('leaves a light panel square to the frame alone (a screenshot of a dark app)', () => {
    const panel = [[80, 60], [520, 60], [520, 740], [80, 740]];
    expect(findPage(photo({ quad: panel, table: 30 }))).toBeNull();
  });

  /** A close-up: the page fills the whole photo, thin lines of text, part of it in shadow. */
  function closeUp(light, gap = () => false) {
    const img = createRaster(600, 800);
    for (let y = 0; y < 800; y++) {
      for (let x = 0; x < 600; x++) {
        const inText = x > 30 && x < 570 && y > 30 && y < 770 && y % 16 < 3 && !gap(x, y);
        const v = (inText ? 60 : 235) * light(x, y);
        const i = (y * 600 + x) * 4;
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v;
      }
    }
    return img;
  }

  it('does not mistake a soft shadow for the edge of the page (which cut the text off)', () => {
    // It falls between two columns, so that no text runs through its edge.
    const across = (x, y) => x - 330 - (y - 400) * 0.12;
    const img = closeUp((x, y) => 1 - 0.55 / (1 + Math.exp(-across(x, y) / 35)), (x, y) => Math.abs(across(x, y)) < 60);
    expect(findPage(img, { explain: true }).reason).toBe('soft edge: a shadow, not a page');
  });

  it('does not mistake a hard shadow for the edge of the page', () => {
    const img = closeUp((x, y) => (x > 330 + (y - 400) * 0.12 ? 0.45 : 1));
    expect(findPage(img, { explain: true }).reason).toBe('text up to the edge: a shadow, not a page');
  });

  it('does not take a strip for a page', () => {
    // The light upper part of a sign: cut to it, the word below would be gone.
    const strip = [[10, 20], [590, 60], [590, 230], [12, 200]];
    expect(findPage(photo({ quad: strip }), { explain: true }).reason).toBe('a strip, not a page');
  });

  it('ignores a page too small to trust', () => {
    const small = [[250, 330], [350, 340], [345, 470], [255, 460]];
    expect(findPage(photo({ quad: small }))).toBeNull();
  });
});

describe('warpPerspective', () => {
  it('turns the tilted page back into an upright rectangle with level text lines', () => {
    const img = photo({ quad: tilted });
    const { corners } = findPage(img);
    const flat = warpPerspective(img, corners);
    // The page's true shape (A4, 1:1.414), recovered within 5%.
    expect(flat.height / flat.width).toBeGreaterThan(1.414 * 0.95);
    expect(flat.height / flat.width).toBeLessThan(1.414 * 1.05);
    // Text lines are level: along a row through a bar, the left and right
    // halves are equally dark.
    const rowDarkness = (y, x0, x1) => {
      let s = 0;
      for (let x = x0; x < x1; x++) s += 255 - flat.data[(y * flat.width + x) * 4];
      return s / (x1 - x0);
    };
    let level = 0;
    let rows = 0;
    for (let y = Math.round(flat.height * 0.15); y < flat.height * 0.85; y++) {
      const left = rowDarkness(y, Math.round(flat.width * 0.15), Math.round(flat.width * 0.45));
      const right = rowDarkness(y, Math.round(flat.width * 0.55), Math.round(flat.width * 0.85));
      if (left > 60 || right > 60) { rows++; if (Math.abs(left - right) < 60) level++; }
    }
    expect(rows).toBeGreaterThan(20);
    expect(level / rows).toBeGreaterThan(0.85);
  });

  it('caps the output size', () => {
    const img = photo({ quad: tilted });
    const flat = warpPerspective(img, findPage(img).corners, { maxEdge: 200 });
    expect(Math.max(flat.width, flat.height)).toBeLessThanOrEqual(200);
  });
});

describe('runPipeline with a photo', () => {
  it('straightens the page, but does not look for one in a small picture', () => {
    const large = photo({ quad: cameraQuad() });
    const small = resize(large, 300, 400);
    expect(findPage(small)).not.toBeNull();
    expect(runPipeline(large, { preset: LINE_READER_PRESET }).straightened).not.toBeNull();
    const { image, straightened } = runPipeline(small, { preset: LINE_READER_PRESET });
    expect(straightened).toBeNull();
    expect([image.width, image.height]).toEqual([300, 400]);
  });
});

describe('pageAspect', () => {
  it('recovers the true proportions of pages photographed at different angles', () => {
    for (const view of [{ pitch: 20, yaw: 25, roll: -6 }, { pitch: -15, yaw: 10, roll: 8 }]) {
      const aspect = pageAspect(cameraQuad(view), 600, 800);
      expect(Math.abs(aspect - 420 / 594) / (420 / 594)).toBeLessThan(0.02);
    }
  });
  it('handles the phone tilted straight down at the page (a symmetric trapezoid) within 5%', () => {
    // Here the focal length cannot be read from the corners, so a typical one
    // is assumed (0.85 × diagonal = 850 px); the camera used 900 px.
    for (const pitch of [20, 30, 40, -25]) {
      const aspect = pageAspect(cameraQuad({ pitch, yaw: 0, roll: 0 }), 600, 800);
      expect(Math.abs(aspect - 420 / 594) / (420 / 594)).toBeLessThan(0.05);
    }
  });
  it('falls back to edge lengths for a straight-on photo', () => {
    const square = [[100, 100], [500, 100], [500, 700], [100, 700]];
    expect(pageAspect(square, 600, 800)).toBeCloseTo(400 / 600, 6);
  });
});

describe('polygonArea', () => {
  it('measures a rectangle', () => {
    expect(polygonArea([[0, 0], [4, 0], [4, 3], [0, 3]])).toBe(12);
  });
});
