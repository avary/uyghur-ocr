# Teaching the line reader

How `public/models/uyghur-line-202612b.onnx` was made: PaddleOCR's small reader
for Arabic script,
[`arabic_PP-OCRv5_mobile_rec`](https://huggingface.co/PaddlePaddle/arabic_PP-OCRv5_mobile_rec)
(Apache-2.0, two million weights), taught to read Uyghur. As published it gets
about half of the letters on a Uyghur sign wrong. It is small enough for a phone:
the file is 4 MB.

It took about five and a half hours on 4 CPU cores, without a graphics card, in several
rounds. That needs about 9 GB of memory.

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
python3 train.py --fonts FONTS --signs DATASET --out ../work/line-reader --minutes 330
python3 export.py ../work/line-reader/reader.pt ../../public/models/uyghur-line-YYYYMM
```

Put the new name into `src/ocr/neural/models.js`, and measure the model with
[bench/compare/](../../bench/compare/). These scripts are a tidied version of the
ones used, so a new model will be close to the published one but not identical.

## What it learns from

Every picture is made while it learns, and never shown twice.

| Share | Pictures | From |
|---|---|---|
| 44% | Lines of print, set and damaged in many ways: stretched or badly spaced, slanted, bent like the page of an open book, worn ink, shadow, print showing through, blur, poor JPEG. One in three in a typeface for covers and headlines, three in ten with something an encyclopedia has little of: a telephone number, an e-mail address, a price, a sum, a circled number | Sentences of Uyghur Wikipedia (CC BY-SA 4.0), without the articles the benchmark uses; the figures are made up (`everyday.py`) |
| 30% | Words drawn as they look on signs: colour, outline, slant, background | The same words, and those of the dataset below |
| 26% | Real photos of words on signs, each time tilted, cut and coloured a little differently | 1,596 photos of [Uyghur_OCR_SUST_RUST](https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST) (MIT), nine in ten of its training part; the others are for the checks. [Their words had to be mended](#the-words-of-the-photos) |

- **Fonts** are named at the top of `draw.py`: UKIJ fonts from
  [UyCode/uyfonts](https://github.com/UyCode/uyfonts) in `FONTS`, and those of
  [Google Fonts](https://github.com/google/fonts/tree/main/ofl) in `FONTS/google`.
  They are not in this repository, and a font that is missing is left out. Check
  their terms: some UKIJ fonts say "All rights reserved" in the file.
- **Never used for teaching**, so that they can be used for measuring: all
  ALKATIP fonts, Alp, Tuz, Layli, UKIJ Ekran, UKIJ Qara, UKIJ Tor, Almas, Bilik, Hayat,
  Muhabbat, Yalkun, Karton, Uzunqak, Romantik, Yulgun, Kismat, Palwan, Amiri,
  Scheherazade New, Harmattan, FreeSerif and DejaVu Sans, the test part of the photos,
  and the text in `bench/corpus/`.

## The words of the photos

One in five of the sign photos has the word of another photo in the dataset, often that
of its neighbour. A reader taught with them learns some of these words by heart and
begins to doubt what it sees. So `check_labels.py` asks a trained reader how well the
word of each photo fits what is on it, and how well the words of the photos before and
after it would. We looked at every photo it doubted and wrote down what is there:
`mended-labels.tsv`, 374 photos of the training part, 19 of them unreadable and left
out. We are not native readers, so a second look is welcome.

## Things that helped

Measured on real photos and print never seen in the lessons, without the help
of the word list:

- **The right words.** One in five photos had the wrong one. After an hour with the mended
  words, and with the typefaces below, the letters wrong on photos it never learned from
  fell from 7.1% to 3.6%.
- **Typefaces for covers.** In the same hour the letters wrong in decorative typefaces it
  never learned from fell from 11.0% to 9.3%, and those in ordinary print did not rise.
- **Everyday figures.** Another hour with telephone numbers, addresses, prices and sums
  brought the letters wrong in such lines from 5.9% to 1.6%.
- **The order on the page.** The network reads from left to right and has to be told
  what it should see there. A telephone number behind a Uyghur word is turned round by
  Unicode's rules, `0991-2555513` to `2555513-0991`, but not by every printer. `order.py`
  works out what the picture shows, and it is drawn both ways.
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
- **A little of the old.** After the last two hours it read ordinary typefaces a touch
  worse than before. The published weights are 85% those after these hours and 15% those
  before them: as good as ever in ordinary typefaces, and best in lines with figures.

The app adds what the network does not know (`src/ocr/neural/`): a list of 60,000
words, which letters follow each other, and what the page itself shows. A typeface
it was never taught makes the network repeat the same mistake all over a page. The
words it got right show which, and the page is searched once more with that in mind.
The less sure the network is of the letters of a page, the more the list counts there.
