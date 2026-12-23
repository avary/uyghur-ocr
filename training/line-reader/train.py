"""Teach the line reader Uyghur.

python3 train.py --fonts FOLDER --signs FOLDER --out FOLDER [--minutes 180] [--start WEIGHTS.pt]

One process draws pictures while the others learn from them, so no two lessons
are the same and nothing has to be stored. What is saved is the running average
of the weights, which reads better than the weights of any one moment.
See README.md for where the fonts and the photos of signs come from.
"""
import argparse
import math
import multiprocessing
import os
import random
import time

import cv2
import numpy as np

import draw
from order import shown

HEIGHT, STEP = 48, 8                                # the reader's input is 48 pixels high; one answer per 8
STRETCH = 1.4                                       # STRETCH in src/ocr/neural/crop.js: must be the same
WIDTHS = [96, 144, 192, 256, 320, 400, 512, 640, 800, 960, 1152, 1344, 1536, 1792, 2048]
BATCH = 15360                                       # pixels along the lines of one batch
MIX = {'print': .44, 'sign': .30, 'photo': .26}

# Signs that look alike, or mean the same, get the same answer.
SAME = str.maketrans({**dict.fromkeys('●■◆★▪►○◇', '•'), '…': '...', '„': '"', '’': "'", '‘': "'", '–': '-', '−': '-', 'ـ': None, '\u200c': None, '\u200f': None, '\u200e': None, 'ی': 'ى'})


class Alphabet:
    def __init__(self, characters):
        self.number = {c: i for i, c in enumerate(characters) if c}

    def encode(self, text):
        """The answers the reader should give, from left to right; None if it cannot."""
        text = f" {' '.join(text.split())} ".replace(' – ', ' — ').strip().translate(SAME)
        letters = shown(text).replace('℃', '°C') if text else ''
        if not letters or any(c not in self.number for c in letters):
            return None
        return [self.number[c] for c in letters]


def mended_words():
    """{photo: the word that is really on it}; an empty one where the photo should be left out."""
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mended-labels.tsv'), encoding='utf8') as file:
        return dict(row.rstrip('\n').split('\t') for row in file)


def sign_photos(folder):
    """[(picture file, word)] of the real photos. One in five has the word of another photo in the dataset."""
    with open(f'{folder}/train-real-label.txt', encoding='utf8') as file:
        rows = [row.rstrip('\n').split('\t') for row in file]
    mended = mended_words()
    rows = [(path, mended.get(os.path.basename(path)[:-4], word)) for path, word in rows]
    return [(f'{folder}/{path}', word) for path, word in rows if word and '<' not in word]


def held_back(word):
    """One word in eleven is never taught, on no picture: the checks use those."""
    return sum(ord(c) * (i + 3) for i, c in enumerate(word)) % 11 == 0


def to_height(image, stretch):
    width = round(HEIGHT * image.shape[1] / image.shape[0] * stretch)
    size = (min(WIDTHS[-1], max(24, width)), HEIGHT)
    return cv2.resize(image, size, interpolation=cv2.INTER_AREA if image.shape[0] > HEIGHT else cv2.INTER_LINEAR)


def pack(batch, width=None):
    """Lines of different length as one block, grey after the end of each."""
    width = width or max(128, math.ceil(max(image.shape[1] for image, _ in batch) / STEP) * STEP)
    block = np.full((len(batch), HEIGHT, width, 3), 128, 'uint8')
    for row, (image, _) in zip(block, batch):
        row[:, :image.shape[1]] = image
    return block, [answers for _, answers in batch]


def draw_lessons(seed, queue, args, characters):
    """Runs in a process of its own: batch after batch, without end."""
    r, n, alphabet, fonts = random.Random(seed), np.random.default_rng(seed), Alphabet(characters), draw.Fonts(args.fonts)
    photos = [(cv2.imread(path), word) for path, word in sign_photos(args.signs) if not held_back(word)]
    texts = draw.Texts(args.sentences, list(dict.fromkeys(word for _, word in photos)))
    backgrounds = [image for image, _ in photos[::7]]
    waiting = {width: [] for width in WIDTHS}       # few different sizes: the maths library prepares itself for each
    while True:
        kind = r.choices(list(MIX), MIX.values())[0]
        if kind == 'print':
            text = texts.line(r)
            image = draw.paper(text, r, n, fonts)
        elif kind == 'sign':
            text = texts.short(r)
            image = draw.sign(text, r, n, fonts, backgrounds)
        else:
            image, text = r.choice(photos)
            image = draw.photo(image, r, n)
        answers = alphabet.encode(text)
        if image is None or answers is None or min(image.shape[:2]) < 4:
            continue
        image = to_height(image, STRETCH * r.uniform(.79, 1.25))
        # Every letter needs an answer, and two alike in a row need one between them.
        least = STEP * (len(answers) + sum(a == b for a, b in zip(answers, answers[1:])) + 2)
        if image.shape[1] < least:
            image = cv2.resize(image, (min(least, WIDTHS[-1]), HEIGHT))
        width = next(w for w in WIDTHS if w >= image.shape[1])
        waiting[width].append((image, answers))
        if len(waiting[width]) == max(8, BATCH // width):
            queue.put(pack(waiting[width], width))
            waiting[width] = []


def checks(args, alphabet):
    """Real photos of words, and print in fonts, that are never taught."""
    r, n, fonts = random.Random(77), np.random.default_rng(77), draw.Fonts(args.fonts)
    photos = [(cv2.imread(path), alphabet.encode(word)) for path, word in sign_photos(args.signs) if held_back(word)]
    texts, found = draw.Texts(args.sentences, ['-']), {'photos': photos, 'print': [], 'covers': [], 'figures': []}
    for kind, names in ('print', fonts.checks), ('covers', fonts.cover_checks), ('figures', fonts.checks):
        while len(found[kind]) < 160:
            text = texts.figures(r) if kind == 'figures' else texts.line(r)
            image, answers = draw.paper(text, r, n, fonts, names), alphabet.encode(text)
            if image is not None and answers:
                found[kind].append((image, answers))
    return {kind: sorted(((to_height(image, STRETCH), answers) for image, answers in lessons if answers), key=lambda a: a[0].shape[1])
            for kind, lessons in found.items()}


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        before, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            before, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, before + (x != y))
    return row[-1]


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--fonts', required=True)
    parser.add_argument('--signs', required=True, help='the unpacked dataset, with train-real-label.txt')
    parser.add_argument('--sentences', default=os.path.join(os.path.dirname(__file__), '../work/sentences.json'))
    parser.add_argument('--out', required=True)
    parser.add_argument('--minutes', type=float, default=180)
    parser.add_argument('--start', help='go on from these weights instead of the published network')
    parser.add_argument('--threads', type=int, default=max(1, (os.cpu_count() or 2) - 1))
    parser.add_argument('--rate', type=float, default=4e-4)
    parser.add_argument('--check-every', type=float, default=8, help='minutes')
    args = parser.parse_args()

    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    import network as net

    os.makedirs(args.out, exist_ok=True)
    torch.set_num_threads(args.threads)
    torch.manual_seed(1)
    characters = net.characters()
    network = net.load().train()
    if args.start:
        network.load_state_dict(torch.load(args.start, weights_only=True))
    network = network.to(memory_format=torch.channels_last)
    for module in network.modules():
        if isinstance(module, nn.BatchNorm2d):
            module.momentum = .01
        if isinstance(module, nn.Conv2d) and module.groups > 1:     # these are faster in 32 bits than in 16
            def in_full(x, forward=module.forward):
                with torch.autocast('cpu', enabled=False):
                    return forward(x.float())
            module.forward = in_full
    weights = [p for p in network.parameters() if p.requires_grad]
    optimizer = torch.optim.AdamW([
        {'params': [p for p in weights if p.dim() > 1], 'weight_decay': .02},
        {'params': [p for p in weights if p.dim() <= 1], 'weight_decay': 0},
    ], lr=args.rate, betas=(.9, .98))
    average = {k: v.detach().clone() for k, v in network.state_dict().items()}

    def pictures(block):
        x = (torch.from_numpy(block).permute(0, 3, 1, 2).float() - 127.5) / 127.5
        return x.contiguous(memory_format=torch.channels_last)

    lessons_to_check = checks(args, Alphabet(characters))

    def check(name):
        """Read with the average weights; without the word list, which the app has as well."""
        now = {k: v.detach().clone() for k, v in network.state_dict().items()}
        network.load_state_dict(average)
        network.eval()
        report = []
        for kind, lessons in lessons_to_check.items():
            wrong = letters = right = 0
            for i in range(0, len(lessons), 16):
                block, answers = pack(lessons[i:i + 16])
                with torch.no_grad():
                    likeliest = net.scores(network, pictures(block)).argmax(2).numpy()
                for row, wanted in zip(likeliest, answers):
                    read = [a for a, before in zip(row, [0, *row[:-1]]) if a and a != before]
                    errors = distance(read, wanted)
                    wrong, letters, right = wrong + errors, letters + len(wanted), right + (errors == 0)
            report.append(f'{kind}: {100 * wrong / letters:.1f}% of letters wrong, {100 * right / len(lessons):.0f}% without mistake')
        network.load_state_dict(now)
        network.train()
        torch.save(average, f'{args.out}/reader.pt')
        print(name, '|', '; '.join(report), flush=True)

    context = multiprocessing.get_context('spawn')
    queue = context.Queue(24)
    context.Process(target=draw_lessons, args=(int(time.time()), queue, args, characters), daemon=True).start()
    check('before')
    start, step, next_check = time.time(), 0, args.check_every
    while (minutes := (time.time() - start) / 60) < args.minutes:
        block, answers = queue.get()
        done = minutes / args.minutes
        for group in optimizer.param_groups:        # up quickly, then slowly down to almost nothing
            group['lr'] = args.rate * min(1, (step + 1) / 200) * (.02 + .98 * .5 * (1 + math.cos(math.pi * done)))
        with torch.autocast('cpu', torch.bfloat16):
            seen = net.scores(network, pictures(block))
        lengths = torch.tensor([len(a) for a in answers])
        loss = F.ctc_loss(seen.float().log_softmax(2).transpose(0, 1), torch.tensor([c for a in answers for c in a]),
                          torch.full((len(answers),), seen.shape[1]), lengths, reduction='none', zero_infinity=True)
        loss = (loss / lengths.clamp(min=4)).mean()
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        nn.utils.clip_grad_norm_(weights, 5.)
        optimizer.step()
        step += 1
        keep = min(.998, (1 + step) / (20 + step))
        with torch.no_grad():
            for name, value in network.state_dict().items():
                if value.is_floating_point():
                    average[name].mul_(keep).add_(value, alpha=1 - keep)
                else:
                    average[name].copy_(value)
        if minutes > next_check:
            next_check += args.check_every
            check(f'{minutes:.0f} min, step {step}, loss {loss.item():.2f}')
    check('end')


if __name__ == '__main__':
    main()
