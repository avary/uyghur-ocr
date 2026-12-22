# Teaching the line reader

How `public/models/uyghur-line-202612.onnx` was made: PaddleOCR's small reader
for Arabic script,
[`arabic_PP-OCRv5_mobile_rec`](https://huggingface.co/PaddlePaddle/arabic_PP-OCRv5_mobile_rec)
(Apache-2.0, two million weights), taught to read Uyghur. As published it gets
about half of the letters on a Uyghur sign wrong. It is small enough for a phone:
the file is 4 MB.

It took about three hours on 4 CPU cores, without a graphics card. That needs
about 9 GB of memory.

First the sentences, in `training/` (`combine_tessdata` is one of Tesseract's
training tools; it only lists the characters to keep):

```sh
curl -LO https://dumps.wikimedia.org/ugwiki/latest/ugwiki-latest-pages-articles.xml.bz2
mkdir -p work
curl -fL -o work/ukij.traineddata https://raw.githubusercontent.com/gheyret/UyghurOCR/master/tessdata/ukij.traineddata
combine_tessdata -u work/ukij.traineddata work/ukij.
python3 sentences.py ugwiki-latest-pages-articles.xml.bz2       # writes work/sentences.json
```

Then the lessons, in `training/line-reader/`:

```sh
pip install torch transformers huggingface_hub python-bidi fonttools pillow opencv-python-headless onnx onnxruntime
python3 train.py --fonts FONTS --signs DATASET --out ../work/line-reader
python3 export.py ../work/line-reader/reader.pt ../../public/models/uyghur-line-YYYYMM
```

Put the new name into `src/ocr/neural/models.js`, and measure the model with
[bench/compare/](../../bench/compare/). These scripts are a tidied version of the
ones used, so a new model will be close to the published one but not identical.

## What it learns from

Every picture is made while it learns, and never shown twice.

| Share | Pictures | From |
|---|---|---|
| 44% | Lines of print, set and damaged in many ways: stretched or badly spaced, slanted, bent like the page of an open book, worn ink, shadow, print showing through, blur, poor JPEG | Sentences of Uyghur Wikipedia (CC BY-SA 4.0), without the articles the benchmark uses |
| 30% | Words drawn as they look on signs: colour, outline, slant, background | The same words, and those of the dataset below |
| 26% | Real photos of words on signs, each time tilted, cut and coloured a little differently | 1,613 photos of [Uyghur_OCR_SUST_RUST](https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST) (MIT), nine in ten of its training part; the others are for the checks |

- **Fonts** are named at the top of `draw.py`: UKIJ fonts from
  [UyCode/uyfonts](https://github.com/UyCode/uyfonts) in `FONTS`, and those of
  [Google Fonts](https://github.com/google/fonts/tree/main/ofl) in `FONTS/google`.
  They are not in this repository, and a font that is missing is left out. Check
  their terms: some UKIJ fonts say "All rights reserved" in the file.
- **Never used for teaching**, so that they can be used for measuring: all
  ALKATIP fonts, Alp, Tuz, Layli, UKIJ Ekran, UKIJ Qara, Amiri, Scheherazade New,
  Harmattan, FreeSerif and DejaVu Sans, the test part of the photos, and the text
  in `bench/corpus/`.

## Things that helped

Measured on real photos and print never seen in the lessons, without the help
of the word list:

- **Wider lines.** The network answers once every 8 pixels. A narrow Uyghur
  letter is hardly wider than that, so two of them had to share an answer. Drawing
  every line 1.4 times wider brought the letters wrong in print from 2.6% to 0.9%.
  `STRETCH` must be the same in `train.py` and in `src/ocr/neural/crop.js`.
- **One convolution in place of several.** The published network adds up the
  answers of up to six small convolutions. Adding up their weights beforehand
  gives the same answers for a fraction of the work.
- **Running text.** The first lessons were pieces of single sentences, so the reader
  never saw a full stop with a word behind it, and took nearly a third of those on
  whole pages for commas. Now a line may hold the end of one sentence and the
  beginning of the next, and 677 of 682 full stops are read as full stops.
- **Keeping the average** of the weights over the last few hundred steps, which
  reads better than the weights at any one moment.

The app adds what the network does not know (`src/ocr/neural/`): a list of 60,000
words, which letters follow each other, and what the page itself shows. A typeface
it was never taught makes the network repeat the same mistake all over a page. The
words it got right show which, and the page is searched once more with that in mind.
