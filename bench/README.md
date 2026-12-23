# Uyghur OCR benchmark

Measures recognition accuracy and how well the correction engine catches and
fixes OCR errors, so changes to either can be judged by numbers.

```sh
CHROMIUM_PATH=/path/to/chromium npm run bench              # 10 pages, clean + degraded, seed vs wiki lexicon
npm run bench -- --pages 30 --lexicon wiki
npm run bench -- --conditions shadow,faded,table          # poor photos and scans
npm run bench -- --gt-dir path/to/ground-truth-export     # real scans: name.png + name.gt.txt
npm run bench -- --reader tesseract                       # the app's second reader
```

`CHROMIUM_PATH` is only needed when Playwright's own browser is not installed.

## Method

- **Text**: sentences from held-out Uyghur Wikipedia articles
  (`corpus/ugwiki-heldout.txt`). Every 20th article is excluded from the
  lexicon build, so the lexicon has never seen benchmark text.
- **Images**: rendered in Chromium with the app's bundled font (ALKATIP Gezit),
  `clean`, `degraded` (blur, reduced contrast, 0.6° rotation, JPEG q55), `shadow`
  (half the page in shadow), `faded` (pale ink on grey paper) or `table`
  (photographed at an angle on a dark table).
- **OCR**: the app's line reader (`src/ocr/neural/`), on the picture as it is.
  `--reader tesseract` measures the way the app falls back to: tesseract.js with
  the app's model, after the app's own page cleaning (`src/preprocess/`;
  `--no-prepare` skips it. Until 2026-12-22 the benchmark always skipped it, which
  is how the shadow problem below went unnoticed).
- **Metrics**: CER/WER with unit-cost Levenshtein after safe normalisation
  (whitespace and line breaks ignored). For the correction engine, OCR words
  are aligned to reference words; *recall* = wrong words flagged, *precision* =
  flags that are real errors, *top-1/top-5* = true word among the suggestions.
- `--gt-dir` accepts the app's ground-truth ZIP export (tesstrain layout), so
  real corrected pages become benchmark data.

Results go to `bench/results/*.json` (git-ignored), including per-sample OCR
text so any surprising number can be traced.

## Current results

`npm run bench -- --pages 20 --lexicon wiki --conditions clean,degraded,shadow,faded,table`,
2026-12-22, each way as in the app. CER / WER:

| condition | line reader | second reader (Tesseract) |
|---|---|---|
| clean | 0.1% / 0.3% | 0.4% / 1.3% |
| degraded | 0.1% / 0.3% | 1.3% / 3.3% |
| shadow | 0.1% / 0.3% | 1.0% / 2.1% |
| faded | 0.1% / 0.5% | 0.5% / 1.7% |
| table | 0.1% / 0.3% | 1.2% / 3.0% |

These pages are easy: one typeface, large print, mild damage. Harder pages, other
typefaces and other tools are in [docs/ocr-comparison.md](../docs/ocr-comparison.md).

The sections below are about Tesseract, which was the app's only reader until
2026-12-22 and is now the second one.

### Page cleaning, for Tesseract

The same command with `--reader tesseract`, before and after the page cleaning was
changed on 2026-12-22 (WER):

| condition | old cleaning | new cleaning |
|---|---|---|
| clean | 1.7% | 1.3% |
| degraded | **1.5%** | 3.3% |
| shadow | 83.5% | 2.1% |
| faded | 121.9% | 1.7% |
| table | 2.4% | 3.0% |

Lightly blurred pages (`degraded`) got worse: 38 wrong words instead of 15, of
about 1,150. The old cleaning turned every page black and white at double size,
which helps there and does harm nearly everywhere else. A page photographed in
perfect light (`table`) is read about as well either way.

112 imitation pages, made to be harder than the benchmark's: 4 layouts (book, two
columns, small print, title page) in 4 fonts, each captured in 7 ways. Fonts, text
and damage are different from those the cleaning was tuned on. Old and new cleaning,
same model, words wrong; the last two columns are 28 of these pages read by the
whole app in a browser, with its corrections.

| page | old | new | app, old | app, new |
|---|---|---|---|---|
| clean | 9.5% | 10.1% | 5.4% | 7.3% |
| faded ink on grey paper | 166.3% | 7.0% | 173.9% | 4.9% |
| hard shadow across the text | 80.3% | 8.3% | 92.2% | 6.1% |
| phone photo: soft shadows, blur, curved page | 62.8% | 13.9% | 82.8% | 13.2% |
| photographed on a table | 20.6% | 12.6% | 13.7% | 9.6% |
| dark panel with pale text | 22.8% | 22.7% | 14.6% | 13.9% |
| old book: broken ink, print showing through | 55.0% | 50.7% | 57.2% | 50.3% |
| **all** | **59.6%** | **17.9%** | **63.7%** | **14.6%** |

(Over 100% means more words were made up than the page has.) Three things were wrong:
the edge of a shadow was taken for the edge of the page, and the text beyond it cut
off; shadows were never removed; and the size of the letters was measured far too
small, so ordinary type was enlarged, which makes it harder to read. These pages are
computer-made imitations; real photos are still to be measured. Old books remain a
weak spot of Tesseract. The fonts may not be passed on, so this set is not in the
repository.

### Tesseract models compared, without page cleaning

`npm run bench -- --reader tesseract --pages 20 --lexicon wiki --no-prepare`,
2026-12-22, with skipped-line recovery. `--stock` reads with Tesseract's `uig` model alone; `--model FILE` reads
with any other traineddata file.

| models | condition | CER | WER | recall | precision | top-1 | top-5 |
|---|---|---|---|---|---|---|---|
| **ours (the app's)** | clean | 0.3% | 1.3% | 100.0% | 27.6% | 50.0% | 75.0% |
| **ours (the app's)** | degraded | 1.3% | 3.0% | 62.9% | 34.4% | 42.9% | 51.4% |
| `ukij` + `uig` (before) | clean | 0.5% | 1.4% | 55.6% | 18.9% | 33.3% | 50.0% |
| `ukij` + `uig` (before) | degraded | 1.2% | 2.5% | 54.2% | 24.1% | 37.5% | 41.7% |
| `uig` alone | clean | 1.6% | 7.3% | 84.7% | 75.5% | 71.0% | 77.1% |
| `uig` alone | degraded | 2.1% | 7.6% | 87.9% | 73.6% | 71.8% | 79.0% |

So few words are wrong now (16 and 35) that recall and suggestions are rough.
Texts are compared as the app shows them (› put back to ،, no space before a
comma or full stop), so CER is lower than in older tables. In the whole app
(`npm run eval:autocorrect -- --demo 12`: small, blurred and noisy pages) the old
pair and our model were equal with the old cleaning: CER 1.5%, WER 2.7%. On a
later run of it, old → new cleaning: CER 1.4% → 2.0%, WER 4.3% → 3.0%.

### Our Tesseract model, by typeface

30 clean lines per font, `ukij` + `uig` → ours (CER, WER). The sentences are not
in the training text. Except for Noto, neither are the fonts:

| fonts | CER | WER |
|---|---|---|
| Noto Naskh, Noto Sans, Noto Kufi Regular and Bold (trained on) | 1.7% → 0.3% | 9.3% → 2.2% |
| 3 Kufi fonts (ALKATIP Kufi, UKIJ Kufi Tar, Alpsoft Kufi Yay) | 24.7% → 6.0% | 70.6% → 29.0% |
| 13 Uyghur text and display fonts | 6.0% → 5.5% | 15.3% → 11.6% |
| Numbers, dates, brackets and quotes, 10 lines in 5 of those fonts | 4.4% → 2.9% | 14.0% → 7.9% |

One of the 13, UKIJ Mejnuntal, is so decorative that neither can read it; it makes
up most of that row's errors. On whole pages in ordinary book type the two are
about equal, sometimes one a little better, sometimes the other. Two training
settings were compared, and the one that did better on pages was kept, so expect
real gains to be a little smaller. All of this is computer-made text: real scans
are still to be measured. How it was trained: [training/](../training/).

The sections below are the history of how it got there, each measured at the time.

## First results (20 synthetic pages, 160 sentences, ~1,900 words per condition)

| condition | CER | WER | lexicon | recall | precision | top-1 | top-5 | analyse/page |
|---|---|---|---|---|---|---|---|---|
| clean | 3.4% | 7.8% | seed (344) | 29% | 11% | 8% | 11% | 5 ms |
| | | | wiki (60k) | 84% | 76% | 71% | 75% | 166 ms |
| degraded | 3.3% | 8.4% | seed | 31% | 13% | 8% | 9% | 4 ms |
| | | | wiki | 80% | 77% | 69% | 76% | 183 ms |

### Correction accuracy work

Each step replayed on the same saved OCR output (wiki lexicon, clean / degraded):

| step | recall | precision | top-1 | false alarms |
|---|---|---|---|---|
| before | 77.0 / 62.9% | 63.5 / 62.5% | 59.8 / 48.3% | 54 / 54 |
| drop rare vowel-swap misspellings from the lexicon (`npm run clean:lexicon`, 149 words) | 77.9 / 69.2% | 63.8 / 64.7% | 60.7 / 51.7% | 54 / 54 |
| vowel-harmony check on stripped suffixes (دوستۈم is not a form of دوست) | 79.5 / 69.9% | 64.2 / 64.9% | 62.3 / 53.1% | 54 / 54 |
| verb endings and particles (ئىزدەيسىز، يارىمايدىكەن، ئىشىنىپلا) | 79.5 / 69.9% | 71.3 / 71.4% | 62.3 / 53.1% | 39 / 40 |
| undo vowel raising (مەسىلىسى ← مەسىلە، قەدىرلىدى ← قەدىرلە-) | 78.7 / 69.9% | 75.0 / 75.2% | 61.5 / 53.1% | 32 / 33 |
| flag suffixed forms one OCR slip from a very common word (ئۈنىڭ → ئۇنىڭ، گۇنىڭ → ئۇنىڭ) | 82.0 / 75.5% | 75.8 / 76.6% | 64.8 / 55.2% | 32 / 33 |
| rank vowel-mark slips (ۇ/ۈ، و/ۆ، ؤ) below consonant changes; search from a repaired word-initial ئ | 82.8 / 78.3% | 75.9 / 77.2% | 71.3 / 66.4% | 32 / 33 |
| drop rebuilt suggestions the morphology rejects; offer look-alike forms recognised through suffixes; bare possessives (م، ڭ، سى) only after vowels | 84.4 / 79.7% | 75.7 / 76.5% | 70.5 / 69.2% | 33 / 35 |

The last step's threshold (the common word seen 300+ times) was the lowest at
which every extra flag was a real error; at 100 it catches slightly more and
adds two false alarms per condition.

About half the remaining "false alarms" are misspellings in the Wikipedia
reference text itself (دونيادا، ئشىلەپچىقىرىش، ئىپادىلنىشى), which flagging is
right to question. The rest are rare loanwords and names (سارتېرى، ئىھرام).

### Skipped-line recovery

Re-reading gaps where Tesseract returned no lines (`src/ocr/recovery.js`,
default since this change; `--no-recover` turns it off in the benchmark):

| condition | CER before | CER after | lines recovered | OCR time/page |
|---|---|---|---|---|
| clean | 3.4% | 2.3% | 3 | 974 → 991 ms |
| degraded | 3.3% | 2.7% | 3 | 938 → 955 ms |

Synthetic pages with one font are easier than real scans; treat these as a
regression baseline, not a claim about book accuracy. Run `--gt-dir` on real
corrected pages for that.

Observations from the per-sample output:

- Tesseract's segmentation sometimes drops whole lines inside a text block.
  That was the largest single error source; recovery now re-reads those gaps.
- Tesseract's `uig` model reads the Arabic comma ، as `›`; the engine now
  suggests ، for it (never applied automatically).
