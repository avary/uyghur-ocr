# Uyghur OCR tools, compared

On 22 December 2026 four free tools that read printed Uyghur, and the earlier version
of ours, were given the same pictures, and one script counted the mistakes. You can
repeat it: the scripts that make the pictures, and the way each tool was run, are in
[bench/compare/](../bench/compare/).

We make one of these tools, so read this with care. The pictures were chosen before
any tool had read them, and [what the numbers do not say](#what-the-numbers-do-not-say)
is written down below.

## Result

Words read wrongly, and in brackets letters read wrongly. Lower is better. A word with
one wrong letter is a wrong word.

| Pictures | Words | Uyghur OCR, new | Before | Pütük OCR | UKIJ OCR | Tesseract's own |
|---|---|---|---|---|---|---|
| Clean page (24) | 3,206 | **0.5% (0.1%)** | 6.6% (2.6%) | 6.4% (5.1%) | 10.1% (3.3%) | 12.9% (4.2%) |
| Office scan (24) | 3,206 | **0.9% (0.1%)** | 25.5% (16.0%) | 13.7% (11.7%) | 42.8% (33.0%) | 49.8% (36.0%) |
| Phone photo (24) | 3,206 | **1.0% (0.1%)** | 42.2% (32.2%) | 13.9% (8.5%) | 50.4% (41.3%) | 55.5% (45.0%) |
| Old, worn print (24) | 3,206 | **1.5% (0.2%)** | 41.5% (19.0%) | 9.8% (5.2%) | 65.0% (56.8%) | 71.3% (59.8%) |
| One line, cut out (18) | 84 | **1.2% (0.2%)** | 14.3% (8.1%) | 42.9% (30.4%) | 41.7% (33.9%) | 33.3% (19.0%) |
| A few lines, cut out (12) | 195 | **0.0% (0.0%)** | 12.3% (4.5%) | 13.3% (11.1%) | 20.5% (13.5%) | 24.6% (17.1%) |
| **All of the above** (126) | 13,103 | **1.0% (0.1%)** | 28.6% (17.2%) | 11.2% (7.8%) | 41.8% (33.3%) | 46.9% (35.8%) |
| Stories, in the same four ways (32) | 4,280 | **0.4% (0.1%)** | 18.5% (14.0%) | 41.1% (41.0%) | 36.0% (29.4%) | 46.1% (34.2%) |
| Full book page, letter (4) | 1,256 | **0.9% (0.1%)** | 7.8% (1.4%) | 2.5% (0.4%) | 9.7% (3.1%) | 12.6% (3.1%) |
| Newspaper sheet, five columns (4) | 7,863 | **0.5% (0.2%)** | 71.3% (59.2%) | 88.5% (82.1%) | 77.7% (62.6%) | 77.5% (62.5%) |
| The same sheets, order of words not counted (4) | 7,863 | **0.5%** | 18.4% | 83.3% | 15.8% | 15.3% |
| Real photos: a word on a sign (100) | 100 | **28.0% (22.2%)** | 179.0% (110.1%) | 124.0% (102.5%) | 102.0% (94.3%) | 102.0% (95.4%) |

- **Uyghur OCR, new** is this project from this version on. **Before** is
  [ocr.idirak.com](https://ocr.idirak.com) on that day.
- Over 100% means that a tool wrote more words than there are.

What we take from it:

- **Damage is where the tools part.** Clean pages are read more or less well by all.
  Shadows, stains and pale ink are another matter: Tesseract first has to decide which
  dots are ink, and with either model it got 43 to 71 words in 100 wrong. The two tools
  that find and read lines with networks hold up better: on these pages one word in 7
  to 10 is wrong with Pütük, and one in 65 to 110 with ours.
- **Pütük reads well what it finds.** On 110 of the 128 pages it found the text, and
  5.2% of the words were wrong (ours on the same pages: 0.9%). On the other 18 it stopped
  after the title or a part of the page, and most of its mistakes come from there. A box
  drawn around the text below the title helped on three of the four pages where we tried.
- **Newspapers.** With Tesseract five of six words of a five-column sheet are read, but
  many of them across the columns, so the text is of little use. Pütük lost most of the
  columns. Ours reads one column after the other.
- **Signs are still hard.** Ours reads 75 of the 100 words without a mistake, the others
  2 to 9.
- **It is not the encyclopedia.** Stories, a kind of text our reader never learned from,
  come out as well as the articles.
- **Speed.** In the browser, on the same computer with two cores, ours took 4 to 5 seconds
  for a page and Pütük 7 to 12; for a full book page it was 9 and 19.

## The tools

| | Reads with | Where | Takes | First download |
|---|---|---|---|---|
| **Uyghur OCR** (this project), [ocr.idirak.com](https://ocr.idirak.com) | A line finder and a line reader (PaddleOCR's, taught Uyghur), a word list; Tesseract as a second reader | In your browser, also offline | Pictures, PDF, TIFF | about 10 MB |
| **Pütük OCR**, [ocr.kenjisoft.com](https://ocr.kenjisoft.com) | Three networks of its own | In your browser | Pictures, PDF, TIFF | 155 MB |
| **UKIJ Uyghur OCR**, [ukij.org/tools/ocr](https://ukij.org/tools/ocr/public/) | Tesseract with [gheyret's model](https://github.com/gheyret/UyghurOCR) | On UKIJ's server | Pictures, PDF, TIFF, up to 20 MB | none |
| **Tesseract's own Uyghur model** (`uig`), as in [aiocr.idirak.com](https://aiocr.idirak.com) | Tesseract | Anywhere | – | 2 MB |

All are free and need no account. **iLovePDF** was not measured: its site asks programs
not to upload files. It lists Uyghur among its languages, and that list is the one
Tesseract has, so the column *Tesseract's own* is probably close to its standard mode.

## How it was measured

**Pictures**, none of them used for teaching our reader or for tuning it:

- **24 pages** of about 130 words: a book page, two newspaper columns and a page with a
  list and small print, each in eight typefaces. The text is from articles of Uyghur
  Wikipedia that we keep out of everything else.
- The same pages **damaged three ways** by [Augraphy](https://github.com/sparkfish/augraphy),
  a public library: an office scan, a phone photo with uneven light and shadows, and
  worn print on brown paper. 72 pictures.
- **8 pages of stories**, clean and damaged in the same ways, from the
  [Uyghur Dependency Treebank](https://github.com/UniversalDependencies/UD_Uyghur-UDT).
  32 pictures.
- **8 whole sheets** as a scanner sees them: full book pages, letters, and newspapers in
  five columns with headlines across them.
- **30 cut-outs** of one to five lines, small to very large, in several colours.
- **100 real photos** of a word on a sign, chosen by chance from the test part of
  [Uyghur_OCR_SUST_RUST](https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST).

**Reading.** Each tool with the settings it starts with, one picture at a time:
the websites in Chromium, as a visitor would use them; Tesseract's own model on our
computer. Where Pütük gave back little or nothing, it got the picture a second time, to
rule out a fault of our script. UKIJ's site was asked for 13 pictures only, so as not to burden it. The same
model on our computer made nearly the same number of mistakes on them (42.4% of the
words wrong, 44.0% on the site), so it read the rest there.

**Counting.** The fewest words to change, add or take out to get from what was read to
what is there, divided by the number of words there are. Punctuation is ignored, and
letters that look the same but have another code count as the same (ك and ک), because
tools have different habits there.

## What the numbers do not say

- **How well real books are read.** Except for the signs, the pages were made on a
  computer, and the damage was drawn. Real paper has faults nobody thought of. We
  found no open collection of scanned Uyghur pages with their exact text;
  [help to make one](../CONTRIBUTING.md).
- **That the text is new to everyone.** Our reader learned from other articles of
  the same encyclopedia; what the others learned from we do not know. That is why
  the row with stories is there.
- **That the letters are new to everyone.** No font used here was used in teaching our
  reader, though a few numbers of its search were set with other fonts by the maker of
  the ALKATIP ones. The others may know some of these fonts.
- **Handwriting, other scripts, or Uyghur mixed with Latin text.** None of it is in
  the table.
- **How they do tomorrow.** All of these tools are being worked on.

About the signs: 60 of the 100 words also occur in the part of the dataset our reader
learned from, on other photos. It read 47 of these 60, and 28 of the 40 words that were
new to it. Of all 769 test photos in the dataset it reads 563.

## Thanks

To [gheyret](https://github.com/gheyret), whose model, fonts and word lists this and
other Uyghur tools are built on; to Kenjisoft for a good reader that anyone can use;
to the PaddleOCR team; and to the makers of the
[sign photos](https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST).
