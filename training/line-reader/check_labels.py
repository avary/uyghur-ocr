#!/usr/bin/env python3
"""Find the photos of the sign dataset that have the word of another photo.

    python3 check_labels.py READER.pt --signs DATASET [--part test-real]

READER.pt is what train.py writes. For each photo: how well does its word fit
what the reader sees, and how well do the words of the twelve photos before and
after it? Prints the photos whose word does not fit, the word a neighbour has
that does, and what the reader sees.

These are hints, no more. The words in mended-labels.tsv were written down by
looking at each photo. A reader that was taught wrong words has learned some of
them by heart and finds nothing wrong with them.
"""
import argparse
import os

import cv2
import torch
import torch.nn.functional as F

import network
from train import STRETCH, Alphabet, mended_words, pack, to_height

NEIGHBOURS = 12
FITS = 0.5            # -log of the chance that the photo shows the word, per letter
CLEARLY = 2.0


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('reader')
    parser.add_argument('--signs', required=True, help='folder of Uyghur_OCR_SUST_RUST')
    parser.add_argument('--part', default='train-real')
    args = parser.parse_args()

    classes = network.characters()
    alphabet, reader = Alphabet(classes), network.load()
    reader.load_state_dict(torch.load(args.reader, map_location='cpu', weights_only=True))
    reader.eval()

    with open(os.path.join(args.signs, f'{args.part}-label.txt'), encoding='utf8') as file:
        rows = [row.rstrip('\n').split('\t') for row in file]
    mended = mended_words() if args.part == 'train-real' else {}
    names = [os.path.splitext(os.path.basename(path))[0] for path, _ in rows]
    words = [mended.get(name, word) for name, (_, word) in zip(names, rows)]

    for i, (path, _) in enumerate(rows):
        photo = cv2.imread(os.path.join(args.signs, path))
        if photo is None or not alphabet.encode(words[i]):
            continue
        seen = look(reader, photo)
        own = misfit(seen, alphabet.encode(words[i]))
        if own < FITS:
            continue
        near = range(max(0, i - NEIGHBOURS), min(len(rows), i + NEIGHBOURS + 1))
        other = min((k for k in near if k != i), key=lambda k: misfit(seen, alphabet.encode(words[k])))
        fits = misfit(seen, alphabet.encode(words[other]))
        print(names[i], words[i], words[other] if fits < FITS and fits < own - CLEARLY else '-', letters(seen, classes), sep='\t')


def look(reader, photo):
    """How likely the reader finds each character at each place, as logarithms."""
    block, _ = pack([(to_height(photo, STRETCH), None)])
    with torch.no_grad():
        return torch.log_softmax(network.scores(reader, (torch.from_numpy(block).permute(0, 3, 1, 2).float() - 127.5) / 127.5)[0], -1)


def misfit(seen, answers):
    """How badly the word (as the reader's answers) fits what it sees, per letter."""
    if not answers or len(answers) + sum(a == b for a, b in zip(answers, answers[1:])) > len(seen):
        return float('inf')
    lengths = torch.tensor([len(seen)]), torch.tensor([len(answers)])
    return float(F.ctc_loss(seen[:, None], torch.tensor([answers]), *lengths, blank=0, reduction='sum')) / len(answers)


def letters(seen, classes):
    """The likeliest characters, in reading order."""
    best = seen.argmax(-1).tolist()
    return ''.join(classes[k] for i, k in enumerate(best) if k and (not i or best[i - 1] != k))[::-1]


if __name__ == '__main__':
    main()
