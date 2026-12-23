# Roadmap

What exists, what does not yet, and what comes next. No dates: this is
maintained by one person, and speed depends on time and funding.

## Where things stand

| Part | Status |
|---|---|
| OCR app (images, PDFs, offline, four export formats) | Released, [ocr.idirak.com](https://ocr.idirak.com) |
| Uyghur correction (60,000-word list, morphology, OCR confusions) | Released, also as [`@uyghurcommunity/spell`](https://github.com/UyghurCommunity/uyghur-spell) |
| Accuracy benchmark | Released, on synthetic pages |
| [Comparison with the other Uyghur OCR tools](docs/ocr-comparison.md) | Released: the same pictures through every tool, with the scripts to repeat it |
| Test set of line images with exact text | Built by `npm run dataset`: synthetic, for evaluation only |
| Tools to turn corrected pages into training data | Released: Download → Training data (.zip) |
| Ground truth from real scanned pages | **Not yet.** This is the main gap. The [folder, checks and guide](dataset/real/) are ready |
| Uyghur recognition models of our own | A small [line reader](training/line-reader/) (PaddleOCR's, taught Uyghur), and gheyret's `ukij` model for Tesseract [trained further](training/). Both learned from computer-made lines, the line reader also from photos of signs. **Not yet trained on real pages** |

## Next

1. **Measure real pages.** 30–50 corrected pages of books, newspapers and phone
   photos ([how](docs/real-scan-benchmark.md)). Result: the first published
   error rate for real Uyghur print.
2. **Open ground-truth dataset.** Grow that to a few thousand real lines, with
   the source and licence of every page, published as versioned releases.
3. **Train the line reader further** on part of it, test on pages it has never
   seen, and publish the model if it beats the current one. The way to train is
   ready and runs on an ordinary computer ([how](training/line-reader/)).
4. **Decorative lettering**: the current weak spot. In typefaces made for covers and
   headlines one word in eleven is still read wrongly, and 3 of 100 photographed
   sign words.
5. **Mixed pages:** Uyghur with Chinese or Russian in the same line, and handwriting.
   The line reader knows Uyghur and Latin letters, digits and common signs, but no
   Chinese and no Cyrillic.

## What funding pays for

Time to collect, correct and check pages; native-speaker review; computing for
training and evaluation; hosting. Ways to support the project are listed in
[funding.json](https://www.idirak.com/funding.json).
