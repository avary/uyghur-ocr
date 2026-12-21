# Contributing · تۆھپە قوشۇش

Write in Uyghur or English. You do not need to be a programmer: the most useful
contributions are corrected pages and corrected words.

## Corrected pages

Everything we can measure today is synthetic. Real books, newspapers and phone
photos, corrected by a person, show how good the OCR really is, and are what a
better model would be trained on.

1. Read a page on [ocr.idirak.com/ocr](https://ocr.idirak.com/ocr).
2. Correct the text until it matches the page exactly.
3. Download → **Training data (.zip)**.
4. Open a [Share corrected pages](https://github.com/WarisWorks/uyghur-ocr/issues/new?template=ground-truth.yml) issue.

Share only pages in the public domain or that you hold the rights to, with
nothing private on them. [docs/real-scan-benchmark.md](docs/real-scan-benchmark.md)
says which kinds of page are needed.

## Uyghur wording

The app's Uyghur text is in `src/content/`, and much of it is a draft waiting
for a native speaker. Open an issue with the better wording, or edit the file.

## Mistakes in reading

Open an [OCR mistake](https://github.com/WarisWorks/uyghur-ocr/issues/new?template=ocr-error.yml)
issue with the image, what it says and what the app read.

## Code

```sh
npm install
npm run dev      # http://localhost:5173
npm run lint
npm test
npm run build
```

- Open a pull request against `main`. Lint, tests and the build must pass.
- A change to recognition or correction needs numbers: run `npm run bench`
  before and after, and put both in the pull request.
- Every interface string is a `{ ug, en }` pair in `src/content/`.
- Documents stay on the reader's device. A change that sends anything anywhere
  must do so only when the person asks, and say so.

## Being here

Be patient and respectful. Personal attacks and harassment are removed.
