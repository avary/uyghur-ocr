# ئۇيغۇرچە OCR · Uyghur OCR

رەسىم ۋە PDF ھۆججەتلىرىدىكى ئۇيغۇرچە يېزىقنى تونۇپ، تەھرىرلىگىلى بولىدىغان Unicode تېكىستكە ئايلاندۇرىدىغان ھەقسىز، ئوچۇق مەنبەلىك قورال.

Free, open-source OCR for printed Uyghur in Arabic script. It turns photos, scans and PDFs into editable, searchable Unicode text, then helps you correct it with a Uyghur-aware spelling engine. Recognition runs in your browser, so your documents stay on your device.

**Try it:** [ocr.idirak.com](https://ocr.idirak.com) · Part of [Idirak](https://www.idirak.com)

## Features

- **Images and PDFs.** Drop in photos, scans (TIFF as well) or multi-page PDFs, or share them to the installed app from other apps on your phone.
- **A reader made for printed Uyghur.** It finds the lines of a page, reads each one with a small network that was taught Uyghur, and weighs what it sees against Uyghur spelling and a 60,000-word list. [Compared with the other free Uyghur OCR tools](docs/ocr-comparison.md) it makes the fewest mistakes, most of all on scans and phone photos.
  - Looks at every page twice: the words it got right the first time show how this typeface sets its spaces, and which letters look alike in it.
  - Follows newspaper columns, headlines and leaning lines, and turns pages that lie on their side.
  - Detects headings and paragraphs, and gives tables back as tables in Word and Markdown.
  - Runs on your device: about 10 MB to download the first time, then it works offline.
- **A second reader** for everything else: [Tesseract](https://github.com/tesseract-ocr/tesseract), for the other languages, for hand-chosen clean-ups and layouts, and wherever the first cannot run.
- **Uyghur correction engine.** Flags likely OCR errors and suggests fixes using:
  - a 60,000-word lexicon built from Uyghur Wikipedia;
  - Uyghur morphology (suffixes, vowel harmony, verb forms);
  - a table of common OCR confusions.
- **Spelling check with [Imla](https://imla.idirak.com).** After recognition, press *Check spelling with Imla* to check the Uyghur words of the page, or of every page of a PDF, against Imla's 441,000-word spelling dictionary and its list of common misspellings (data from [UyghurEdit++](https://github.com/gheyret/UyghurEditPP)).
  - Misspelled words are grouped, with the pages they are on; one click replaces every occurrence, and Undo still works.
  - After a check, the page image and the results sit side by side for comparison (stacked on narrow screens; a *Stacked* / *Side by side* button switches). Clicking a page number shows that page's image.
  - In that layout an *Original file* / *Extracted text* switch shows, in place of the image, the page's extracted text with the flagged words underlined. Pointing at a word in the list highlights it in the text; clicking it in the text finds it in the list.
  - Only the distinct words are sent to imla.idirak.com, and only when you press the button. The image never leaves the device.
- **Personal dictionary.** Words you confirm are remembered, so corrections improve as you use it.
- **Word-level editor.** Fix the text directly on the page image, box by box.
- **Format for reading.** A separate reading copy of the page: *Auto*, *Article / Story* or *Poem*.
  - It joins wrapped lines into paragraphs, using the line boxes (gaps, indents, short lines, columns). It keeps headings, lists, dialogue turns, verse lines and stanzas.
  - It rejoins a word split at a line end only when the word list knows the joined word. Uncertain splits and stray marks are listed for review, and any line break can be joined or kept by hand.
  - The reading copy can also be edited by hand. Those edits stay in the reading copy, and a later change to the OCR text is flagged rather than merged in silently.
  - It runs in the browser only. The OCR text, the boxes and the searchable PDF stay as recognised, and *Copy formatted text* and *Formatted text (.txt)* are labelled separately.
- **Three Uyghur scripts.** Convert the result between Arabic (UEY), Latin (ULY) and Cyrillic (USY) script.
- **Export** as plain text, Markdown, Word (.docx) or searchable PDF.
  - You can also export a ground-truth ZIP in the [tesstrain](https://github.com/tesseract-ocr/tesstrain) format, so corrected pages become training data for better models.
- **Other languages:** Arabic, English, Russian and Turkish.
- **Offline and private.** It installs as an app, and history is kept in your browser only.
- **Optional AI reading.** For hard pages there is an "Improve with AI" button. It only appears if the server has an AI provider key configured.
  - The image is sent to that provider only when you press the button, and it is not stored.
  - Usage is rate-limited per visitor and per day.

## Accuracy

Words read wrongly, on the same pictures for every tool ([all results, and how they were measured](docs/ocr-comparison.md)):

| | This project | [Pütük OCR](https://ocr.kenjisoft.com) | [UKIJ OCR](https://ukij.org/tools/ocr/public/) | Tesseract's own Uyghur model |
|---|---|---|---|---|
| Clean page | **1.4%** | 4.2% | 14.1% | 19.5% |
| Office scan | **2.9%** | 25.0% | 30.3% | 38.1% |
| Phone photo | **2.4%** | 27.1% | 50.0% | 56.4% |
| Old, worn print | **3.4%** | 21.7% | 40.1% | 45.4% |
| Photo of an open book | **0.3%** | 24.9% | 27.5% | 32.3% |
| Newspaper sheet, five columns | **0.4%** | 91.5% | 77.1% | 75.5% |
| Decorative typefaces, for titles and covers | **17.3%** | 47.5% | 84.8% | 77.1% |
| Everyday papers: invoice, timetable, school book | **3.6%** | 40.8% | 48.3% | 52.2% |
| Photo of a word on a sign | **6%** | over 100% | over 100% | 100% |

Measured on 22 and 23 December 2026, on pictures no tool had read before. Our reader has had more lessons since the first of them, and gets fewer words wrong on those now: of the words in decorative typefaces 9% instead of 17%. A word with one wrong letter is a wrong word; over 100% means that a tool wrote more words than there are. On the newspaper the tools with Tesseract read most of the words, but across the columns.

One photo of a book, four tools. Words read wrongly or left out are red:

![The same photo of a book page four times. Words read wrongly or left out are marked red: 2 of 166 with this project, 37 with Pütük OCR, 69 with UKIJ OCR, 63 with Tesseract's own model.](docs/images/one-photo-four-tools.jpg)

The fonts are ones our reader never learned from, and so are the sentences. But except for the signs these pages were made and damaged on a computer: treat the numbers as a comparison, not as a promise for your book. Real scanned pages are still to be measured, and [you can help with one](CONTRIBUTING.md).

Two readers are at work, each built on somebody's gift:

- The line reader is PaddleOCR's small reader for Arabic script (Apache-2.0), taught Uyghur with computer-made lines and [real photos of signs](https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST) (MIT). How: [training/line-reader/](training/line-reader/).
- The second is [gheyret's `ukij` model](https://github.com/gheyret/UyghurOCR) for Tesseract (MIT), trained further on more typefaces, Kufi headings and numbers. Thank you, gheyret! How: [training/](training/).

A smaller benchmark, [bench/](bench/README.md), runs with one command (`npm run bench`) and also measures the correction engine. To measure real books, newspapers and phone photos, follow [docs/real-scan-benchmark.md](docs/real-scan-benchmark.md).

Known weak spots: decorative lettering, very small print, and Chinese or Cyrillic letters inside a Uyghur text. It was not made for handwriting.

## Open data

| Data | Where | Licence |
|---|---|---|
| Uyghur word list with frequencies (60,000 words) | `public/lexicon/` | CC BY-SA 4.0 |
| Held-out test sentences | `bench/corpus/` | CC BY-SA 4.0 |
| Test set: 792 line images with exact text, tesstrain layout | `npm run dataset` builds the ZIP | CC BY-SA 4.0 |

The test set is synthetic and meant for comparing OCR engines, not for training. Exact text for real scanned pages, and a model that has learned from it, do not exist yet: they are the next goals in the [roadmap](ROADMAP.md).

## Run it locally

You need Node.js 20 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run build` | Production build in `dist/` |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run bench` | Accuracy benchmark (needs Chromium; see `bench/README.md`). `bench/compare/` compares tools |
| `npm run add:pages` | Check a corrected book and add it to `dataset/real/` |
| `npm run dataset` | Build the open test set (needs Chromium) |
| `npm run build:lexicon` | Rebuild the word list from a Uyghur Wikipedia dump |
| `npm run vendor:tesseract` | Copy the Tesseract engine and models into `public/` for fully offline use |

Configuration is optional and described in [.env.example](.env.example):

- Self-hosted Tesseract files.
- An AI provider key (Anthropic, OpenAI or Google) for the AI reading button. Keys are server-side only; never give them a `VITE_` prefix.
- Daily AI usage limits.

## How it is built

| Path | Contents |
|---|---|
| `src/pages/` | The two pages: the landing page (`/`) and the OCR tool (`/ocr`, loaded on demand so the landing page stays light) |
| `src/content/landing.js` | All landing-page text (Uyghur and English) and each page's search title and description |
| `src/preprocess/` | Page cleaning, run off the main thread: finding and straightening the page, removing shadows, contrast, size |
| `src/ocr/neural/` | The line reader: finding and cutting out lines, reading them, search with spelling, what a page shows about its typeface, reading order, tables |
| `src/ocr/` | The way back to Tesseract, layout and structure detection, skipped-line recovery |
| `src/correction/` | The app's spell-checking setup: the engine (tokeniser, lexicon, morphology, OCR-confusion model, suggestion ranking) is the published [`@uyghurcommunity/spell`](https://github.com/UyghurCommunity/uyghur-spell) package, plus the personal dictionary and the opt-in correction recorder |
| `src/reading/` | Format for reading: the reading copy built from the OCR text and line boxes |
| `src/export/` | Text, Markdown, Word, searchable PDF and ground-truth ZIP export |
| `src/utils/scriptConverter.js` | UEY / ULY / USY conversion |
| `api/` | Serverless functions: the optional AI fallback and the share target |
| `bench/` | Accuracy benchmark, held-out test text, and the comparison with other tools |
| `training/` | How the two Uyghur readers were taught |
| `uyghur-corpus/` | Shared Uyghur text corpus: import, clean, de-duplicate and report, then build the word list (Python) |

The app is React and Vite, deployed on Vercel.

## Contributing

Bug reports, corrections to the word list and real scanned pages with corrected text are all welcome.

Real pages help most. [CONTRIBUTING.md](CONTRIBUTING.md) says how to share them, and how to help with Uyghur wording or code. To cite the project, see [CITATION.cff](CITATION.cff).

## License

- **Source code:** [MIT](LICENSE).
- **Word list and benchmark text** (`public/lexicon/`, `bench/corpus/`): derived from Uyghur Wikipedia under CC BY-SA 4.0.
- **The models** (`public/models/`): Apache-2.0 (PaddleOCR) and MIT (gheyret), see the ATTRIBUTION file there.
- **Bundled font:** keeps its own terms.

See [NOTICE](NOTICE) for details.
