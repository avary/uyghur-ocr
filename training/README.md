# Training the Uyghur models

The app has two readers. The one it tries first, a small network that reads whole
lines, has its own folder: [line-reader/](line-reader/). This page is about the
second, the model for Tesseract.

How `public/models/uyghur202612.traineddata.gz` was made: gheyret's
[`ukij` model](https://github.com/gheyret/UyghurOCR) (MIT), trained further on
7,220 computer-made lines. It takes about half an hour on 4 CPU cores; no GPU.

```sh
pip install fonttools python-bidi pillow numpy   # and Tesseract 5 with its training tools
curl -LO https://dumps.wikimedia.org/ugwiki/latest/ugwiki-latest-pages-articles.xml.bz2
training/train.sh /path/to/fonts "$PWD/ugwiki-latest-pages-articles.xml.bz2"
npm run bench -- --model training/work/new.traineddata
```

- **Text**: Uyghur Wikipedia (CC BY-SA 4.0), without the articles the benchmark
  uses, plus made-up numbers, dates, brackets and quotes. Without those the model
  forgets numbers.
- **Fonts**: the 32 named in `plan.py`: UKIJ fonts and Noto. They are not in this
  repository; bring your own copies and check their terms. The ALKATIP fonts and
  a few UKIJ fonts are never trained on, so that they can be used for testing.
- **Images**: 18 to 52 pixels, some blurred, tilted, noisy or saved as poor JPEG.

These scripts are a tidied version of the ones used, so a new model will be
close to the published one but not identical. To use a new model in the app, give
it a new name in `src/ocr/models.js`: browsers keep models by name.

Next step: real pages from `dataset/real/train/`. Computer-made lines teach
typefaces, not real paper and ink.
