# Real Uyghur pages

Line images from real scanned and photographed pages, each with its exact text,
corrected by a person. **Empty so far: the first book is being collected.**

- `sources.tsv`: one row per book: title, year, how it was captured, and the
  right under which it is shared here
- `test/`: books used only to measure accuracy, never to train
- `train/`: books a model may be trained on

A book is wholly in `test` or wholly in `train`. Each line is a `name.png` and a
`name.gt.txt` (the [tesstrain](https://github.com/tesseract-ocr/tesstrain) layout).

How to add a book: [docs/real-scan-benchmark.md](../../docs/real-scan-benchmark.md).
The corrected text is CC BY-SA 4.0; for the images see `rights` in `sources.tsv`.
