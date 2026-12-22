/**
 * Straighten a photographed page: find the page in the photo and correct the
 * perspective, so a page shot at an angle becomes a flat, upright rectangle.
 *
 * A phone photo of a page usually shows the page as a quadrilateral, lighter
 * than the table or hand around it, wider at the near edge than the far one.
 * Tesseract reads such text badly: lines run at different slants across the
 * page and letters shrink toward the far edge. Deskew alone cannot fix that,
 * because no single rotation straightens every line.
 *
 * Pure pixel arithmetic, like the rest of the pipeline: Raster in, Raster out,
 * testable in Node.
 *
 * What it does not do: flatten a curved page (the bulge near a book's spine).
 */

/** Detection works on a small copy; corners are scaled back up. */
const DETECT_EDGE = 400;

/** The page must cover at least this share of the photo to be trusted. */
const MIN_PAGE_AREA = 0.12;

/** A page is at most this many times as long as it is wide. A strip is something else. */
const MAX_LENGTH = 3;

/** The light region must fill its quadrilateral this well (page-shaped). */
const MIN_FILL = 0.88;

/** Page and surroundings must differ at least this much in brightness (0–255). */
const MIN_CONTRAST = 25;

/** The brightness must drop at least this much right at the page's edges (0–255).
 * A shadow's edge is soft: across so narrow a strip it changes far less. */
const MIN_EDGE_STEP = 18;
/** ... and most of the drop must happen there, not further out. */
const MIN_EDGE_SHARPNESS = 0.6;

/** A page has margins. More ink than this right at the outline's edge, relative
 * to the page as a whole, means a shadow's edge running through the text. */
const MAX_INK_AT_EDGE = 0.5;

/** Corners this close to the photo's own corners mean there is nothing to fix. */
const NEAR_FRAME = 0.02;

/**
 * Luminance of a Raster, downscaled by area averaging so the longest edge is
 * at most `maxEdge`.
 */
function smallGray(img, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const sum = new Float64Array(w * h);
  const count = new Uint32Array(w * h);
  const { data, width } = img;
  for (let y = 0; y < img.height; y++) {
    const sy = Math.min(h - 1, Math.floor(y * scale));
    for (let x = 0; x < img.width; x++) {
      const sx = Math.min(w - 1, Math.floor(x * scale));
      const i = (y * width + x) * 4;
      sum[sy * w + sx] += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      count[sy * w + sx] += 1;
    }
  }
  const gray = new Float64Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = count[i] ? sum[i] / count[i] : 0;
  return { gray, w, h, scale };
}

/** Box blur, radius r, separable. */
function blur(gray, w, h, r) {
  const tmp = new Float64Array(w * h);
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k;
        if (xx >= 0 && xx < w) { s += gray[y * w + xx]; n++; }
      }
      tmp[y * w + x] = s / n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k;
        if (yy >= 0 && yy < h) { s += tmp[yy * w + x]; n++; }
      }
      out[y * w + x] = s / n;
    }
  }
  return out;
}

/** Otsu's threshold over 0–255 values. */
function otsu(values) {
  const hist = new Float64Array(256);
  for (const v of values) hist[Math.max(0, Math.min(255, Math.round(v)))] += 1;
  const total = values.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; threshold = t; }
  }
  return threshold;
}

/** Label of the largest 4-connected component of `mask`, and its pixel list. */
function largestComponent(mask, w, h) {
  const label = new Int32Array(w * h).fill(-1);
  let best = { size: 0, pixels: null };
  const stack = new Int32Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (!mask[start] || label[start] !== -1) continue;
    let top = 0;
    stack[top++] = start;
    label[start] = start;
    const pixels = [];
    while (top) {
      const p = stack[--top];
      pixels.push(p);
      const x = p % w;
      const y = (p - x) / w;
      const neighbours = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of neighbours) {
        if (q >= 0 && mask[q] && label[q] === -1) { label[q] = start; stack[top++] = q; }
      }
    }
    if (pixels.length > best.size) best = { size: pixels.length, pixels };
  }
  return best;
}

/**
 * Sharpen rough corners: fit a straight line to the region's boundary along
 * each edge of the rough quadrilateral (leaving out the stretch near the
 * corners), and intersect neighbouring edges. Many boundary points average
 * out the pixel grid, where a single extreme point can slide along an edge.
 * Returns the rough corners when a fit fails.
 */
function refineCorners(quad, pixels, w, h) {
  const inRegion = new Uint8Array(w * h);
  for (const p of pixels) inRegion[p] = 1;
  const edges = [[], [], [], []];
  for (const p of pixels) {
    const x = p % w;
    const y = (p - x) / w;
    const boundary = x === 0 || y === 0 || x === w - 1 || y === h - 1
      || !inRegion[p - 1] || !inRegion[p + 1] || !inRegion[p - w] || !inRegion[p + w];
    if (!boundary) continue;
    const px = x + 0.5;
    const py = y + 0.5;
    // The edge this point lies along, unless it is near a corner.
    let best = -1;
    let bestDist = Infinity;
    for (let e = 0; e < 4; e++) {
      const [ax, ay] = quad[e];
      const [bx, by] = quad[(e + 1) % 4];
      const len = Math.hypot(bx - ax, by - ay);
      const t = ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / (len * len);
      if (t < 0.12 || t > 0.88) continue;
      const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (d < bestDist) { bestDist = d; best = e; }
    }
    if (best >= 0 && bestDist < 0.06 * Math.max(w, h)) edges[best].push([px, py]);
  }
  // Total least squares line through each edge's points: point + direction.
  const lines = edges.map((points) => {
    if (points.length < 10) return null;
    let mx = 0; let my = 0;
    for (const [x, y] of points) { mx += x; my += y; }
    mx /= points.length; my /= points.length;
    let sxx = 0; let syy = 0; let sxy = 0;
    for (const [x, y] of points) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
    const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { x: mx, y: my, dx: Math.cos(angle), dy: Math.sin(angle) };
  });
  if (lines.some((l) => !l)) return quad;
  const refined = [];
  for (let i = 0; i < 4; i++) {
    // Corner i joins edge i-1 (ending there) and edge i (starting there).
    const a = lines[(i + 3) % 4];
    const b = lines[i];
    const det = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(det) < 1e-6) return quad;
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / det;
    const corner = [a.x + t * a.dx, a.y + t * a.dy];
    // A refined corner far from the rough one means the fit went wrong.
    if (Math.hypot(corner[0] - quad[i][0], corner[1] - quad[i][1]) > 0.08 * Math.max(w, h)) return quad;
    refined.push(corner);
  }
  return refined;
}

/** Area of a polygon given as [[x, y], …] (shoelace). */
export function polygonArea(points) {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

function isConvex(quad) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i];
    const [bx, by] = quad[(i + 1) % 4];
    const [cx, cy] = quad[(i + 2) % 4];
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/** The brightest value within r pixels: the paper, without the thin letters on it. */
function brightest(gray, w, h, r) {
  const rows = new Float64Array(w * h);
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) m = Math.max(m, gray[y * w + xx]);
      rows[y * w + x] = m;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) m = Math.max(m, rows[yy * w + x]);
      out[y * w + x] = m;
    }
  }
  return out;
}

/**
 * Is the outline a real edge? For each side: the median drop in brightness
 * between two points a few pixels either side of it, and between two points
 * four times as far apart. At the edge of a page both are the same; a shadow
 * goes on getting darker. Sides along the photo's own border have no outside
 * and do not count.
 */
function hasSharpEdges(quad, paper, w, h) {
  const cx = quad.reduce((s, p) => s + p[0], 0) / 4;
  const cy = quad.reduce((s, p) => s + p[1], 0) / 4;
  for (let e = 0; e < 4; e++) {
    const [ax, ay] = quad[e];
    const [bx, by] = quad[(e + 1) % 4];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let nx = -(by - ay) / len;
    let ny = (bx - ax) / len;
    if ((cx - ax) * nx + (cy - ay) * ny > 0) { nx = -nx; ny = -ny; } // point outwards
    const drop = (reach) => {
      const drops = [];
      for (let t = 0.1; t <= 0.9; t += 0.02) {
        const x = ax + t * (bx - ax);
        const y = ay + t * (by - ay);
        const outX = Math.round(x + nx * reach);
        const outY = Math.round(y + ny * reach);
        const inX = Math.round(x - nx * reach);
        const inY = Math.round(y - ny * reach);
        if ([outX, inX].some((v) => v < 0 || v >= w) || [outY, inY].some((v) => v < 0 || v >= h)) continue;
        drops.push(paper[inY * w + inX] - paper[outY * w + outX]);
      }
      drops.sort((a, b) => a - b);
      return drops.length < 8 ? null : drops[drops.length >> 1];
    };
    const near = drop(7);
    if (near === null) continue;
    const far = drop(28);
    if (near < MIN_EDGE_STEP || (far !== null && near < far * MIN_EDGE_SHARPNESS)) return false;
  }
  return true;
}

/**
 * How much ink lies right inside the outline, compared with the whole region.
 * A page has blank margins; a shadow's edge runs straight through the text.
 * Of the four edges the inkiest counts.
 */
function inkAtEdge(quad, raw, w, h) {
  const paper = brightest(raw, w, h, 6);
  const strip = [0, 0, 0, 0].map(() => ({ ink: 0, area: 0 }));
  const all = { ink: 0, area: 0 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let nearest = Infinity;
      let edge = 0;
      for (let e = 0; e < 4; e++) {
        const [ax, ay] = quad[e];
        const [bx, by] = quad[(e + 1) % 4];
        const d = ((bx - ax) * (y + 0.5 - ay) - (by - ay) * (x + 0.5 - ax)) / (Math.hypot(bx - ax, by - ay) || 1);
        if (d < nearest) { nearest = d; edge = e; }
      }
      if (nearest < 3) continue; // outside, or the edge itself
      const ink = raw[y * w + x] < paper[y * w + x] * 0.85 ? 1 : 0;
      all.ink += ink;
      all.area += 1;
      // Not along the photo's own border: a page may run out of the photo there.
      const border = Math.min(x, y, w - 1 - x, h - 1 - y) < 10;
      if (nearest < 9 && !border) { strip[edge].ink += ink; strip[edge].area += 1; }
    }
  }
  if (!all.ink) return 0;
  const density = all.ink / all.area;
  return Math.max(...strip.map((s) => (s.area < 60 ? 0 : s.ink / s.area / density)));
}

/**
 * Find the page in a photo.
 *
 * @param {import('./raster').Raster} img
 * @returns {null | {corners: number[][], coverage: number}}
 *   corners in the photo's pixels, clockwise from top-left; null when no
 *   trustworthy page outline is found, or the page already fills the frame.
 */
export function findPage(img, { explain = false } = {}) {
  // With `explain`, a rejection returns {reason} instead of null (for tests
  // and debugging).
  const no = (reason) => (explain ? { reason } : null);
  if (img.width < 32 || img.height < 32) return no('too small');
  const { gray: raw, w, h, scale } = smallGray(img, DETECT_EDGE);
  // Blur away the text so the page reads as one light region.
  const gray = blur(raw, w, h, Math.max(2, Math.round(Math.max(w, h) / 80)));
  const t = otsu(gray);
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = gray[i] > t ? 1 : 0;

  const { size, pixels } = largestComponent(mask, w, h);
  if (!pixels || size < MIN_PAGE_AREA * w * h) return no('no large light region');

  // The page's corners: the extreme points along the two diagonals.
  let tl = null; let tr = null; let br = null; let bl = null;
  let minSum = Infinity; let maxSum = -Infinity; let minDiff = Infinity; let maxDiff = -Infinity;
  let inside = 0;
  for (const p of pixels) {
    const x = p % w;
    const y = (p - x) / w;
    inside += gray[p];
    const s = x + y;
    const d = x - y;
    if (s < minSum) { minSum = s; tl = [x, y]; }
    if (s > maxSum) { maxSum = s; br = [x + 1, y + 1]; }
    if (d > maxDiff) { maxDiff = d; tr = [x + 1, y]; }
    if (d < minDiff) { minDiff = d; bl = [x, y + 1]; }
  }
  const quad = refineCorners([tl, tr, br, bl], pixels, w, h);
  if (!isConvex(quad)) return no('not convex');
  const quadArea = polygonArea(quad);
  if (quadArea < MIN_PAGE_AREA * w * h) return no('outline too small');
  const [top, right, bottom, left] = quad.map((corner, i) => dist(corner, quad[(i + 1) % 4]));
  const [across, down] = [top + bottom, right + left];
  if (Math.max(across, down) > MAX_LENGTH * Math.min(across, down)) return no('a strip, not a page');
  // A page-shaped region fills its four-cornered outline, and stays inside
  // it; a blob (a round shape, a hand) does neither.
  const fill = size / quadArea;
  if (fill < MIN_FILL || fill > 1 / MIN_FILL) return no('not page-shaped');

  // The page must stand out from what is around it.
  let outside = 0;
  for (let i = 0; i < gray.length; i++) outside += gray[i];
  const outsideCount = w * h - size;
  if (outsideCount < 0.03 * w * h) return no('fills the frame'); // fills the frame: nothing to straighten
  const contrast = inside / size - (outside - inside) / outsideCount;
  if (contrast < MIN_CONTRAST) return no('too little contrast');

  // A shadow across a close-up of a page also leaves a light four-sided region.
  // Cropping to it would throw text away, which is far worse than leaving a
  // real page at its angle: when in doubt, do not crop.
  const paper = brightest(raw, w, h, 3);
  if (!hasSharpEdges(quad, paper, w, h)) return no('soft edge: a shadow, not a page');
  if (inkAtEdge(quad, raw, w, h) > MAX_INK_AT_EDGE) return no('text up to the edge: a shadow, not a page');

  // Square to the frame (edges within 1° of level and upright): this is a
  // screenshot's panel or a page shot straight on, not a page at an angle.
  // Cropping there gains little and could cut away text beside a light
  // panel, so leave it to deskew.
  const squareOn = quad.every((a, i) => {
    const b = quad[(i + 1) % 4];
    const angle = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) % 90;
    return Math.min(angle, 90 - angle) < 1;
  });
  if (squareOn) return no('square to the frame');

  // Already the whole photo, square on: nothing to do.
  const frame = [[0, 0], [w, 0], [w, h], [0, h]];
  const near = quad.every(([x, y], i) => Math.hypot(x - frame[i][0], y - frame[i][1]) < NEAR_FRAME * Math.max(w, h));
  if (near) return no('already the whole photo');

  const corners = quad.map(([x, y]) => [
    Math.min(img.width, Math.max(0, x / scale)),
    Math.min(img.height, Math.max(0, y / scale)),
  ]);
  return { corners, coverage: quadArea / (w * h) };
}

/**
 * The 3×3 homography (as 8 numbers, h33 = 1) that maps each `from` point onto
 * the matching `to` point.
 */
export function homography(from, to) {
  // Solve A·h = b for the 8 unknowns.
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i];
    const [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Gaussian elimination with partial pivoting.
  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    if (Math.abs(A[pivot][col]) < 1e-12) throw new Error('degenerate quadrilateral');
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  return b.map((value, i) => value / A[i][i]);
}

/** Apply a homography to a point. */
export function project(H, x, y) {
  const d = H[6] * x + H[7] * y + 1;
  return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d];
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The page's true width-to-height ratio, recovered from its four corners in
 * the photo (Zhang & He, "Whiteboard scanning and image enhancement", 2007),
 * assuming the camera's optical centre is the middle of the photo. Edge
 * lengths alone squash the page: the far edge looks shorter than it is.
 * When the focal length cannot be recovered it assumes a typical phone
 * camera's; for a straight-on photo every focal length gives the same answer,
 * the edge lengths.
 *
 * @param {number[][]} corners  clockwise from top-left
 * @param {number} width   photo width
 * @param {number} height  photo height
 */
export function pageAspect(corners, width, height) {
  const [tl, tr, br, bl] = corners;
  const u0 = width / 2;
  const v0 = height / 2;
  const fallback = Math.max(dist(tl, tr), dist(bl, br)) / Math.max(dist(tl, bl), dist(tr, br));
  const m1 = [tl[0], tl[1], 1];
  const m2 = [tr[0], tr[1], 1];
  const m3 = [bl[0], bl[1], 1];
  const m4 = [br[0], br[1], 1];
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3);
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
  const n2 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 * m2[2] - m1[2]];
  const n3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 * m3[2] - m1[2]];
  // The camera's focal length, from the corners. It cannot be recovered when
  // a pair of edges is parallel in the photo — the commonest phone shot,
  // tilted straight down at the page, gives a symmetric trapezoid — or when
  // the result is implausible; then assume a typical phone camera's, about
  // 0.85 of the photo's diagonal (a 26 mm-equivalent lens is ~0.6–1.0).
  const diagonal = Math.hypot(width, height);
  let f = 0.85 * diagonal;
  if (Math.abs(n2[2] * n3[2]) > 1e-12) {
    const f2 = -(
      (n2[0] * n3[0] - (n2[0] * n3[2] + n2[2] * n3[0]) * u0 + n2[2] * n3[2] * u0 * u0)
      + (n2[1] * n3[1] - (n2[1] * n3[2] + n2[2] * n3[1]) * v0 + n2[2] * n3[2] * v0 * v0)
    ) / (n2[2] * n3[2]);
    const recovered = f2 > 0 ? Math.sqrt(f2) : NaN;
    if (Number.isFinite(recovered) && recovered > 0.3 * diagonal && recovered < 4 * diagonal) f = recovered;
  }
  // n^T (A A^T)^-1 n, with A the camera matrix [[f,0,u0],[0,f,v0],[0,0,1]].
  const q = (n) => {
    const x = (n[0] - u0 * n[2]) / f;
    const y = (n[1] - v0 * n[2]) / f;
    return x * x + y * y + n[2] * n[2];
  };
  const aspect = Math.sqrt(q(n2) / q(n3));
  // Implausible results (a sliver) mean the corners were not a real page.
  return Number.isFinite(aspect) && aspect > 0.2 && aspect < 5 ? aspect : fallback;
}

/**
 * The page cut out of the photo and flattened into a rectangle with the page's
 * true proportions (pageAspect), as large as its longer edge in the photo
 * (capped at `maxEdge`), sampled with bilinear interpolation.
 *
 * @param {import('./raster').Raster} img
 * @param {number[][]} corners  clockwise from top-left, in the photo's pixels
 * @param {{maxEdge?: number}} [options]
 * @returns {import('./raster').Raster}
 */
export function warpPerspective(img, corners, { maxEdge = 3000 } = {}) {
  const [tl, tr, br, bl] = corners;
  // Keep the longer side's resolution; give the page its true proportions.
  const aspect = pageAspect(corners, img.width, img.height);
  const edgeW = Math.max(dist(tl, tr), dist(bl, br));
  const edgeH = Math.max(dist(tl, bl), dist(tr, br));
  let outW = edgeW >= edgeH ? edgeW : edgeH * aspect;
  let outH = edgeW >= edgeH ? edgeW / aspect : edgeH;
  const shrink = Math.min(1, maxEdge / Math.max(outW, outH));
  outW = Math.max(1, Math.round(outW * shrink));
  outH = Math.max(1, Math.round(outH * shrink));
  // Map each output pixel back into the photo.
  const H = homography([[0, 0], [outW, 0], [outW, outH], [0, outH]], corners);
  const out = new Uint8ClampedArray(outW * outH * 4);
  const { data, width, height } = img;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const [sx, sy] = project(H, x + 0.5, y + 0.5);
      const fx = Math.min(width - 1.001, Math.max(0, sx - 0.5));
      const fy = Math.min(height - 1.001, Math.max(0, sy - 0.5));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const ax = fx - x0;
      const ay = fy - y0;
      const i00 = (y0 * width + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + width * 4;
      const i11 = i01 + 4;
      const o = (y * outW + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = data[i00 + c] * (1 - ax) + data[i10 + c] * ax;
        const bottom = data[i01 + c] * (1 - ax) + data[i11 + c] * ax;
        out[o + c] = top * (1 - ay) + bottom * ay;
      }
    }
  }
  return { width: outW, height: outH, data: out };
}
