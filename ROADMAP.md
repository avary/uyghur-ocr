# Roadmap

What exists, what does not yet, and what comes next. No dates: this is
maintained by one person, and speed depends on time and funding.

## Where things stand

| Part | Status |
|---|---|
| OCR app (images, PDFs, offline, four export formats) | Released, [ocr.idirak.com](https://ocr.idirak.com) |
| Uyghur correction (60,000-word list, morphology, OCR confusions) | Released, also as [`@uyghurcommunity/spell`](https://github.com/UyghurCommunity/uyghur-spell) |
| Accuracy benchmark | Released, on synthetic pages |
| Test set of line images with exact text | Built by `npm run dataset`: synthetic, for evaluation only |
| Tools to turn corrected pages into training data | Released: Download → Training data (.zip) |
| Ground truth from real scanned pages | **Not yet.** This is the main gap. The [folder, checks and guide](dataset/real/) are ready |
| A Uyghur recognition model of our own | First version: gheyret's `ukij` model [trained further](training/) on computer-made lines. **Not yet trained on real pages** |

## Next

1. **Measure real pages.** 30–50 corrected pages of books, newspapers and phone
   photos ([how](docs/real-scan-benchmark.md)). Result: the first published
   error rate for real Uyghur print.
2. **Open ground-truth dataset.** Grow that to a few thousand real lines, with
   the source and licence of every page, published as versioned releases.
3. **Train the recognition model further** on part of it, test on pages it has never
   seen, and publish the model if it beats the current one.
4. **Large, sharp type** (posters, title pages): the current weak spot, about 9
   characters in 100 read wrongly on synthetic pages.
5. **Older print:** broken ink, print showing through, old typefaces. Shadows and
   faded paper are handled now; on imitation old books about half the words are
   still read wrongly ([figures](bench/README.md#poor-photos-and-old-print)).

## What funding pays for

Time to collect, correct and check pages; native-speaker review; computing for
training and evaluation; hosting. Ways to support the project are listed in
[funding.json](https://www.idirak.com/funding.json).
