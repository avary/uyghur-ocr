"""Photos of an open book from the clean pages: taken by hand, at an angle, of a page that bends into the spine.

    pip install opencv-python-headless
    python3 bench/compare/camera.py [WORK]            # WORK: bench/compare/work

reads WORK/clean/story-*.png and writes WORK/book/book-<typeface>.jpg and .txt.

The book is a bent sheet in space. For every point of the photo, a ray goes from
the camera to the first place where it meets the paper, so lines bend, lean and
grow smaller as they do in a real photo. The same pages come out every time.
"""
import random
import shutil
import sys
import zlib
from pathlib import Path

import cv2
import numpy as np

SIZE = 1800, 2400                       # of the photo, in pixels
TILT = 11                               # the camera is held up to this many degrees off, both ways
TURN = 3                                # ... and turned by up to this many
BEND = 30, 55                           # how steeply the paper comes out of the spine, in degrees
OTHER = .10                             # this much of the other page is in the photo


class Book:
    """Lengths are in page widths. x: from the spine outwards, y: down the page, z: up."""

    def __init__(self, r, ratio):
        self.ratio = ratio
        self.along = np.linspace(0, 1, 2001)                    # on the paper, from the spine
        top = r.uniform(.15, .27)                               # here the page is highest; then it runs out flat
        self.top = top * np.sin(np.radians(r.uniform(*BEND))) / np.e
        self.height = self.top * self.along / top * np.exp(1 - self.along / top)
        self.slope = np.gradient(self.height, self.along)
        self.x = np.concatenate([[0], np.cumsum(np.sqrt(1 - self.slope[1:] ** 2) * np.diff(self.along))])

    def above(self, x):
        return np.interp(np.abs(x), self.x, self.height)

    def met(self, start, ray):
        """Where the rays meet the paper first: x and y."""
        low, high = (start[2] - self.top) / -ray[..., 2], start[2] / -ray[..., 2]
        found = np.full(low.shape, np.nan)
        steps = np.linspace(0, 1, 60)
        for a, b in zip(steps, steps[1:]):                      # from the highest place downwards
            far = low + (high - low) * b
            open_ = np.isnan(found) & (start[2] + far * ray[..., 2] <= self.above(start[0] + far * ray[..., 0]) + 1e-9)
            found[open_] = (low + (high - low) * a)[open_]
        found = np.where(np.isnan(found), high, found)
        step = (high - low) / 60
        for _ in range(12):                                     # and then closer and closer
            step = step / 2
            deeper = found + step
            under = start[2] + deeper * ray[..., 2] <= self.above(start[0] + deeper * ray[..., 0])
            found = np.where(under, found, deeper)
        return start[0] + found * ray[..., 0], start[1] + found * ray[..., 1]


def turned(across, along, round_):
    a, b, c = np.radians((across, along, round_))
    return (np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
            @ np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
            @ np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]]))


def photo(page, r, n):
    """`page`: the picture of a flat page."""
    spine_right = r.random() < .5
    if spine_right:                                             # the same book, seen in a mirror until the end
        page = page[:, ::-1]
    height, width = page.shape[:2]
    book = Book(r, height / width)
    angles = [r.choice((-1, 1)) * r.uniform(.5, 1) * TILT for _ in range(2)]
    right, down, ahead = (turned(*angles, r.uniform(-TURN, TURN)) @ np.diag((1, 1, -1))).T
    start = np.array([book.x[-1] / 2, book.ratio / 2, 0]) - ahead * r.uniform(1.8, 2.4) * max(1, book.ratio / 1.33)

    # The photo is as large as it has to be to show the page, a strip of the other one, and some table.
    edges = np.array([(x, y, book.above(x)) for x in (-OTHER, .2, book.x[-1] + .03) for y in (-.03, book.ratio + .03)]) - start
    seen = np.stack([edges @ right, edges @ down], 1) / (edges @ ahead)[:, None]
    W, H = SIZE
    scale = ((seen.max(0) - seen.min(0)) / (W, H)).max()
    middle = (seen.max(0) + seen.min(0)) / 2
    every = 3                                                   # rays; the points between them are filled in
    u, v = np.meshgrid(np.arange(0, W + every, every), np.arange(0, H + every, every))
    ray = ahead + ((u - W / 2) * scale + middle[0])[..., None] * right + ((v - H / 2) * scale + middle[1])[..., None] * down
    x, y = (cv2.resize(a.astype('float32'), None, fx=every, fy=every)[:H, :W] for a in book.met(start, ray))

    on_paper = np.interp(np.abs(x), book.x, book.along)
    image = cv2.remap(page, (on_paper * width - .5).astype('float32'), (y / book.ratio * height - .5).astype('float32'),
                      cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype('float32')
    image[x < 0] = np.median(page)                              # the other page shows its white margin
    image[(np.abs(x) >= book.x[-1] - 1e-4) | (y < 0) | (y > book.ratio)] = [r.uniform(50, 140) for _ in range(3)]

    # Light from one side: it falls off, and the paper that leans away from it is darker, most of all in the spine.
    slope = np.interp(np.abs(x), book.x, book.slope) * np.sign(x)
    fall = np.hypot(np.arange(W) / W - r.uniform(0, 1), (np.arange(H) / H - r.uniform(.1, .6))[:, None])
    light = (1 - np.clip(fall - .3, 0, 1) * r.uniform(.25, .55)) * (1 + slope * r.uniform(-.45, .45) - .35 * np.exp(-np.abs(x) / .05))
    image *= (np.clip(light, .3, 1.1)[..., None] * (r.uniform(.82, .95), r.uniform(.92, .98), 1)).astype('float32')
    image = cv2.GaussianBlur(image, (0, 0), r.uniform(.6, 1.1)) + n.normal(0, r.uniform(2, 5), (H, W, 1))
    image = np.clip(image, 0, 255).astype('uint8')
    return image[:, ::-1] if spine_right else image


if __name__ == '__main__':
    work = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / 'work')
    (work / 'book').mkdir(exist_ok=True)
    for path in sorted((work / 'clean').glob('story-*.png')):
        seed = zlib.crc32(f'book{path.stem}2612'.encode())
        r = random.Random(seed)
        name = path.stem.replace('story-', 'book-')
        cv2.imwrite(str(work / 'book' / f'{name}.jpg'), photo(cv2.imread(str(path)), r, np.random.default_rng(seed)),
                    [cv2.IMWRITE_JPEG_QUALITY, r.randint(70, 88)])
        shutil.copy(path.with_suffix('.txt'), work / 'book' / f'{name}.txt')
        print(name)
