"""4. Crop, damage and label the drawn lines, and turn them into .lstmf files."""
import io
import json
import os
import random
import subprocess
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from bidi.algorithm import get_display
from PIL import Image, ImageFilter, ImageOps


# Tesseract wants a line's characters left to right as drawn, but with brackets
# and quotes NOT mirrored. get_display mirrors them, so mirror them first. (With
# mirrored labels a model learns to write « for ».)
MIRROR = str.maketrans('()«»[]{}<>‹›', ')(»«][}{><›‹')


def label(text):
    return get_display(text.translate(MIRROR))


def one(r):
    path = f"work/img/{r['id']}.png"
    rnd = random.Random(r['id'])
    im = Image.open(path).convert('L')
    box = ImageOps.invert(im).getbbox()
    if not box:
        return None
    im = ImageOps.expand(im.crop(box), rnd.randint(3, 9), 255)
    deg = r['deg']
    if deg in ('tilt', 'scan'):
        most = .9 if im.width < 900 else .35
        im = im.rotate(rnd.uniform(-most, most), Image.BICUBIC, expand=True, fillcolor=255)
    if deg in ('blur', 'scan'):
        im = im.filter(ImageFilter.GaussianBlur(rnd.uniform(.4, 1.1) * r['size'] / 26))
    if deg in ('noise', 'scan'):
        a = np.asarray(im).astype(float)
        gen = np.random.default_rng(int(r['id']))
        low, high = rnd.uniform(0, 70), rnd.uniform(200, 255)
        a = low + a / 255 * (high - low) + gen.normal(0, rnd.uniform(4, 16), a.shape)
        im = Image.fromarray(np.clip(a, 0, 255).astype('uint8'))
    if deg in ('jpeg', 'scan'):
        buffer = io.BytesIO()
        im.save(buffer, 'JPEG', quality=rnd.randint(35, 75))
        im = Image.open(buffer)
    im.convert('L').save(path)
    w, h = im.size
    with open(f"work/img/{r['id']}.box", 'w', encoding='utf8') as f:
        f.write(f"WordStr 0 0 {w} {h} 0 #{label(r['text'])}\n\t {w} {h} {w + 1} {h + 1} 0\n")
    base = f"work/img/{r['id']}"
    subprocess.run(['tesseract', path, base, '--psm', '13', 'lstm.train'], capture_output=True,
                   env={**os.environ, 'OMP_THREAD_LIMIT': '1'})
    return os.path.exists(f'{base}.lstmf')


if __name__ == '__main__':
    rows = json.load(open('work/plan.json'))
    with ProcessPoolExecutor() as pool:
        good = [r for r, ok in zip(rows, pool.map(one, rows, chunksize=50)) if ok]
    random.seed(1)
    random.shuffle(good)
    held = min(300, len(good) // 10)
    for name, part in (('check', good[:held]), ('train', good[held:])):
        with open(f'work/{name}.txt', 'w') as f:
            f.writelines(os.path.abspath(f"work/img/{r['id']}.lstmf") + '\n' for r in part)
    print(len(good) - held, 'to train,', held, 'to check')
