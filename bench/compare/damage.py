"""Scans, phone photos and old print from the clean pages, with Augraphy.

    pip install augraphy opencv-python-headless
    python3 bench/compare/damage.py [WORK]            # WORK: bench/compare/work

reads WORK/clean/*.png and writes WORK/pages/<kind>-<page>.jpg and .txt. The
damage is drawn by a public library that this project never trains with, and is
the same every time.
"""
import os
import random
import shutil
import sys
import tempfile
import warnings
import zlib
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

warnings.filterwarnings('ignore')
import augraphy as ag  # noqa: E402
import cv2  # noqa: E402
import numpy as np  # noqa: E402


def scan(image):
    """An ordinary office scan or photocopy: a little askew, some dirt, poor JPEG."""
    return ag.AugraphyPipeline(
        ink_phase=[
            ag.InkBleed(intensity_range=(.2, .4), kernel_size=(3, 3), severity=(.2, .4), p=.7),
            ag.LowInkRandomLines(count_range=(3, 8), use_consistent_lines=True, p=.4),
        ],
        paper_phase=[
            ag.ColorPaper(hue_range=(20, 40), saturation_range=(5, 25), p=.5),
            ag.NoiseTexturize(sigma_range=(3, 7), turbulence_range=(2, 4), p=.6),
        ],
        post_phase=[
            ag.DirtyRollers(line_width_range=(8, 16), p=.35),
            ag.SubtleNoise(subtle_range=8, p=.8),
            ag.Geometric(rotate_range=(-1, 1), padding=[.02] * 4, padding_type='fill', padding_value=(245, 245, 245), p=1),
            ag.Jpeg(quality_range=(45, 75), p=1),
        ])(image)


def photo(image):
    """A phone picture: uneven light, a cast shadow, a fold, slight tilt."""
    return ag.AugraphyPipeline(
        ink_phase=[],
        paper_phase=[ag.ColorPaper(hue_range=(15, 40), saturation_range=(5, 30), p=.6)],
        post_phase=[
            ag.LightingGradient(max_brightness=255, min_brightness=70, mode='gaussian', transparency=.55, p=.7),
            ag.ShadowCast(shadow_side='random', shadow_vertices_range=(2, 4), shadow_width_range=(.4, .7),
                          shadow_height_range=(.4, .7), shadow_color=(0, 0, 0), shadow_opacity_range=(.3, .55),
                          shadow_iterations_range=(1, 1), shadow_blur_kernel_range=(101, 251), p=.7),
            ag.Folding(fold_count=1, fold_noise=0, gradient_width=(.05, .12), gradient_height=(.005, .01), p=.5),
            ag.Geometric(rotate_range=(-2, 2), padding=[.03] * 4, padding_type='fill', padding_value=(120, 105, 90), p=1),
            ag.SubtleNoise(subtle_range=10, p=1),
            ag.Jpeg(quality_range=(40, 70), p=1),
        ])(image)


def old(image):
    """Old, worn print on brown paper: ink missing in places."""
    return ag.AugraphyPipeline(
        ink_phase=[
            ag.Letterpress(n_samples=(60, 120), n_clusters=(300, 500), std_range=(1000, 3000), value_range=(60, 170),
                           value_threshold_range=(128, 128), blur=0, p=1),
            ag.InkBleed(intensity_range=(.3, .5), kernel_size=(3, 3), severity=(.3, .5), p=.6),
        ],
        paper_phase=[
            ag.ColorPaper(hue_range=(18, 32), saturation_range=(30, 70), p=1),
            ag.NoiseTexturize(sigma_range=(3, 5), turbulence_range=(2, 4), p=1),
        ],
        post_phase=[
            ag.SubtleNoise(subtle_range=12, p=1),
            ag.Geometric(rotate_range=(-1, 1), padding=[.02] * 4, padding_type='fill', padding_value=(190, 205, 215), p=1),
            ag.Jpeg(quality_range=(45, 75), p=1),
        ])(image)


def damage(page):
    """All four versions of one page."""
    target = page.parent.parent / 'pages'
    image = cv2.imread(str(page))
    for kind, change in (('clean', None), ('scan', scan), ('photo', photo), ('old', old)):
        seed = zlib.crc32(f'{kind}{page.stem}2612'.encode())
        random.seed(seed)
        np.random.seed(seed)
        out = change(image.copy()) if change else image
        if out.ndim == 2:
            out = cv2.cvtColor(out, cv2.COLOR_GRAY2BGR)
        cv2.imwrite(str(target / f'{kind}-{page.stem}.jpg'), out, [cv2.IMWRITE_JPEG_QUALITY, 92])
        shutil.copy(page.with_suffix('.txt'), target / f'{kind}-{page.stem}.txt')
    return page.stem


if __name__ == '__main__':
    work = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / 'work').resolve()
    (work / 'pages').mkdir(exist_ok=True)
    # Augraphy keeps copies of its pictures in the folder it runs in: a throwaway one.
    with (tempfile.TemporaryDirectory() as folder,
          ProcessPoolExecutor(os.cpu_count(), initializer=os.chdir, initargs=(folder,)) as pool):
        for name in pool.map(damage, sorted((work / 'clean').glob('*.png'))):
            print(name)
