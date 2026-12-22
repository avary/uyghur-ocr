# Comparing Uyghur OCR tools

The scripts behind [docs/ocr-comparison.md](../../docs/ocr-comparison.md). Every
tool reads the same pictures, and the same script counts the mistakes. The
pictures come out the same every time, down to the pixel (with the same browser:
ours was Chromium 158), so anyone can check our numbers, add a tool, or measure a
new version of theirs.

## 1. The pictures

```sh
npm install
curl -LO https://raw.githubusercontent.com/UniversalDependencies/UD_Uyghur-UDT/r2.17/ug_udt-ud-test.conllu
node bench/compare/make-pages.mjs /path/to/fonts bench/compare/work ug_udt-ud-test.conllu
pip install augraphy opencv-python-headless
python3 bench/compare/damage.py                             # scans, photos, old print
node bench/compare/signs.mjs /path/to/dataset               # real photos of signs
```

- **Fonts** are not in this repository, because their terms differ. The ALKATIP
  and UKIJ fonts are in [gheyret/uyfonts](https://github.com/gheyret/uyfonts) and
  [ukij/fonts-for-uyghur-arabic-script](https://github.com/ukij/fonts-for-uyghur-arabic-script);
  Amiri, Harmattan and Scheherazade New are on
  [Google Fonts](https://github.com/google/fonts/tree/main/ofl). Put the files
  named in `make-pages.mjs` into one folder.
- **Text**: articles of Uyghur Wikipedia that nothing here has learned from
  (`bench/corpus/`), and stories from the
  [Uyghur Dependency Treebank](https://github.com/UniversalDependencies/UD_Uyghur-UDT)
  (CC BY-SA 4.0).
- **Dataset**: [Uyghur_OCR_SUST_RUST](https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST)
  (MIT), unpacked.
- `CHROMIUM_PATH=/path/to/chromium` is needed when Playwright's own browser is
  not installed.

## 2. Let each tool read them

One text file per picture, named like the picture, in one folder per tool.

```sh
npm run build && npx vite preview --port 4173 &
node bench/compare/read-app.mjs work/read/ours bench/compare/work/*/*.{jpg,png}
BASE=https://ocr.idirak.com node bench/compare/read-app.mjs work/read/live …    # or the public site
tesseract picture.jpg picture -l uig                                            # Tesseract's own model
```

For other websites, follow their terms, and leave pauses between the pictures.
When a tool gives back nothing, save an empty file: a file that is missing
counts as "not tried" and is left out.

An empty text can also be the script's own fault. Some pages ignore their button
while a picture is still opening, and some say "ready" before the last line has
come. Wait until the page shows the new picture, check that the reading has really
begun, and look at the pages with few words yourself before you count them against
a tool.

## 3. Count

```sh
npx vite-node bench/compare/score.mjs -- bench/compare/work "Ours=work/read/ours" "Live=work/read/live"
```

prints the table: words wrong, letters wrong in brackets. Punctuation is ignored,
and so are invisible characters and letters that look the same but have another
code (ك and ک), because the tools have different habits there. A word counts as
wrong if one letter in it is wrong.
