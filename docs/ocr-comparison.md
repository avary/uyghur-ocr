# Uyghur OCR tools, compared

On 22 and 23 December 2026 four free tools that read printed Uyghur, and the earlier version
of ours, were given the same pictures, and one script counted the mistakes. You can
repeat it: the scripts that make the pictures, and the way each tool was run, are in
[bench/compare/](../bench/compare/).

We make one of these tools, so read this with care. The pictures of the first four
tables were read once by every tool, ours included, and nobody had seen before how any
tool reads them.
[What the numbers do not say](#what-the-numbers-do-not-say) is written down below.

## Result

Words read wrongly, and in brackets letters read wrongly. Lower is better. A word with
one wrong letter is a wrong word.

| Pictures | Words | Uyghur OCR, new | Before | Pütük OCR | UKIJ OCR | Tesseract's own |
|---|---|---|---|---|---|---|
| Clean page (24) | 3,402 | **1.4% (0.1%)** | 9.2% (2.8%) | 4.2% (0.8%) | 14.1% (3.9%) | 19.5% (5.5%) |
| Office scan (24) | 3,402 | **2.9% (0.7%)** | 28.4% (19.7%) | 25.0% (21.0%) | 30.3% (18.3%) | 38.1% (21.3%) |
| Phone photo (24) | 3,402 | **2.4% (0.3%)** | 37.4% (23.1%) | 27.1% (13.6%) | 50.0% (36.8%) | 56.4% (40.5%) |
| Old, worn print (24) | 3,402 | **3.4% (0.5%)** | 20.6% (9.6%) | 21.7% (13.9%) | 40.1% (27.4%) | 45.4% (30.3%) |
| One line, cut out (18) | 106 | **0.0% (0.0%)** | 21.7% (5.6%) | 27.4% (22.1%) | 36.8% (21.8%) | 33.0% (9.7%) |
| A few lines, cut out (12) | 181 | **5.5% (0.2%)** | 17.7% (6.4%) | 28.2% (17.9%) | 34.3% (22.1%) | 37.0% (9.6%) |
| **All of the above** (126) | 13,895 | **2.6% (0.4%)** | 23.8% (13.7%) | 19.7% (12.5%) | 33.7% (21.6%) | 39.8% (24.1%) |
| Stories, in the same four ways (32) | 4,376 | **1.6% (0.2%)** | 15.0% (8.5%) | 14.8% (9.8%) | 26.6% (17.5%) | 33.1% (21.1%) |
| Full book page, letter (2) | 685 | **2.0% (0.2%)** | 7.7% (1.1%) | 4.7% (0.9%) | 14.0% (2.0%) | 26.4% (8.7%) |
| Newspaper sheet, five columns (5) | 10,088 | **0.4% (0.1%)** | 78.7% (63.2%) | 91.5% (86.1%) | 77.1% (62.0%) | 75.5% (61.7%) |
| The same sheets, order of words not counted (5) | 10,088 | **0.3%** | 16.8% | 84.3% | 15.2% | 10.1% |

- **Uyghur OCR, new** is the reader of this project, as it was when it saw these
  pictures for the first time. [It has learned from them since](#what-we-learned-from-it).
  **Before** is [ocr.idirak.com](https://ocr.idirak.com) on that day.

What we take from it:

- **Damage is where the tools part.** Clean pages are read more or less well by all.
  Shadows, stains and pale ink are another matter: Tesseract first has to decide which
  dots are ink, and with either model it got 30 to 56 words in 100 wrong. The two tools
  that find and read lines with networks hold up better: on these pages one word in 4
  or 5 is wrong with Pütük, and one in 29 to 42 with ours.
- **Pütük reads well what it finds.** On 117 of the 128 pages it found the text, and
  10.8% of the words were wrong (ours on the same pages: 2.1%). On the other 11 it stopped
  after the title or a part of the page.
- **Newspapers.** With Tesseract 85 to 90 of 100 words of a five-column sheet are read, but
  most of them across the columns, so the text is of little use. Pütük lost most of the
  columns. Ours reads one column after the other.
- **Picture by picture**, ours made the fewest mistakes, or as few as the best, on 156 of
  the 165. On the other 9 another tool was better, once by 11 words: a worn page in the
  typeface Tuz, which Pütük read without a mistake.
- **It is not the encyclopedia.** Stories, a kind of text our reader never learned from,
  come out better than the articles.

## Photos of an open book

Most people have a phone, not a scanner. A photo of a book is taken at an angle, the
page bends into the spine, and the lines with it. None of the pictures above are like
that, so we made 24 more: the pages with stories of our first three sets, each in an
open book, photographed without much care. Every tool read them once.

| Pictures | Words | Uyghur OCR, new | Before | Pütük OCR | UKIJ OCR | Tesseract's own |
|---|---|---|---|---|---|---|
| Photos of an open book (24) | 3,194 | **0.3% (0.1%)** | 8.7% (3.8%) | 24.9% (13.7%) | 27.5% (15.0%) | 32.3% (18.6%) |

We knew the texts and the typefaces of these pages by then, but not the photos. For our
reader the bend makes no difference: the same pages, flat and clean, also have 0.3% of
the words wrong. Pütük goes from 18.3% to 24.9%, UKIJ's model from 6.4% to 27.5%. Pütük
read 7 of the 24 pages all but perfectly; on others it takes the end of a bent line for a
line of its own, and the lines get mixed up. On one of the photos it did better than ours,
by two words.

One of these photos, with the words that were read wrongly or left out in red. We took the
one where the other tools came closest to their averages:

![The same photo of a book page four times. Words read wrongly or left out are marked red: 2 of 166 with this project, 37 with Pütük OCR, 69 with UKIJ OCR, 63 with Tesseract's own model.](images/one-photo-four-tools.jpg)

<sub>The text on the page is from the [Uyghur Dependency Treebank](https://github.com/UniversalDependencies/UD_Uyghur-UDT), CC BY-SA 4.0.</sub>

## What we learned from it

Then we looked at what our reader had got wrong. Most of it was the typeface: in ALKATIP
Talik it took م for ھ, and in Tuz it often did not see the narrow space between two
words, page after page. So now it looks at every page twice. The words it got right the
first time show how this typeface sets its spaces, and which letter looks like another in
it. With that in mind it searches for the letters again, which takes less than a tenth of a
second. It also has better rules for endings, for figures and Latin names next to a Uyghur
word, and for columns with stretched lines.

On the same pictures it now gets **1.3%** of the words wrong instead of 2.6%. But they are
no longer new to us. So we made a fourth set, to see whether this helps on pages nobody
has looked at, and chose the hardest typefaces we could find for it: eight for book
covers and headlines, here used for whole pages. Again every tool read them once.

| Pictures | Words | Uyghur OCR, new | Before | Pütük OCR | UKIJ OCR | Tesseract's own |
|---|---|---|---|---|---|---|
| Clean page (24) | 3,659 | **10.7% (2.5%)** | 37.5% (12.7%) | 26.7% (9.2%) | 70.1% (29.7%) | 65.3% (24.8%) |
| Office scan (24) | 3,659 | **16.9% (6.1%)** | 62.3% (25.2%) | 49.1% (16.9%) | 88.9% (43.1%) | 80.6% (38.6%) |
| Phone photo (24) | 3,659 | **17.5% (5.9%)** | 72.0% (35.6%) | 55.6% (20.1%) | 91.0% (54.6%) | 83.3% (54.4%) |
| Old, worn print (24) | 3,659 | **24.0% (11.2%)** | 68.4% (29.0%) | 58.4% (19.0%) | 89.0% (48.9%) | 79.2% (46.2%) |
| **All of the above** (96) | 14,636 | **17.3% (6.4%)** | 60.0% (25.6%) | 47.5% (16.3%) | 84.8% (44.1%) | 77.1% (41.0%) |
| Stories, in the same four ways (32) | 4,352 | **11.2% (2.7%)** | 50.0% (18.7%) | 41.7% (15.9%) | 75.5% (35.9%) | 69.9% (32.7%) |

Everybody is far worse here, ours too: these letters are made for a title of three
words, and four of the eight typefaces cause nine in ten of our mistakes. (One of them,
Palwan, has a fault of its own: it sets a stray mark two lines below some letters. We left
it in, for all tools alike.) On one of these pictures another tool did better, by a
word. The second look helps as we had hoped. Without
it, the same reader gets 20.0% of these words wrong instead of 17.3%: it takes away one
mistake in seven, on pages nobody had seen.

Since then our reader has had two more hours of lessons: with other typefaces of this
kind, with telephone numbers, prices and sums, and with the right words for the photos of
signs. These eight typefaces it has still not been taught. Yet it now gets **9.3%** of the
same words wrong instead of 17.3%.

## Everyday papers

An invoice or a timetable is harder than a story. It is full of telephone numbers, sums,
addresses and tables, and a wrong digit does more harm than a wrong letter. The pages
above have very little of that. So there is a fifth set: an advert, an invoice, a
timetable, a page of a school book, a notice, a leaflet from a box of medicine, a list of
references and a page of a manual. [Their texts](../bench/compare/papers/) were written
for this by a language model that had been told nothing about these tools, nor what ours
had learned. Each is set in two typefaces: once with the figures in the order that
browsers and Word give them, and once as they are typed, which many printers do. Then
they were damaged in the same three ways, and every tool read them once.

| Pictures | Words | Uyghur OCR, new | Before | Pütük OCR | UKIJ OCR | Tesseract's own |
|---|---|---|---|---|---|---|
| Clean page (16) | 2,450 | **4.7% (2.4%)** | 26.1% (13.9%) | 32.4% (22.4%) | 29.1% (14.8%) | 30.4% (14.2%) |
| Office scan (16) | 2,450 | **2.4% (0.8%)** | 33.8% (19.9%) | 41.4% (29.4%) | 43.5% (27.0%) | 47.7% (29.5%) |
| Phone photo (16) | 2,450 | **2.4% (0.8%)** | 51.0% (31.9%) | 44.2% (29.9%) | 52.0% (35.6%) | 57.8% (39.0%) |
| Old, worn print (16) | 2,450 | **5.1% (2.6%)** | 33.8% (19.0%) | 45.2% (35.0%) | 68.8% (58.7%) | 72.9% (60.5%) |
| **All of the above** (64) | 9,800 | **3.6% (1.6%)** | 36.2% (21.2%) | 40.8% (29.2%) | 48.3% (34.0%) | 52.2% (35.8%) |
| The numbers on everyday papers, order not counted (64) | 2,320 | **0.3%** | 22.7% | 41.0% | 40.6% | 42.0% |

The last row counts only the numbers in these texts. The other tools lose or misread four
of ten, our earlier version more than two. The new one does so much better for a reason:
shortly before, it had two hours of lessons with made-up prices, sums and telephone
numbers, though not with these. We also knew what was in the texts when we finished it,
but had not let any tool read them.

It made one bad mistake. Twice it took a timetable for two columns of text, and got 4 of
10 words wrong there. The earlier version did better on both. On the other 62 pictures no
tool made fewer mistakes than ours.

Since then we have looked at its mistakes and mended the rules behind them: tables with
notes below them, numbered references in English, telephone numbers in wide typefaces. It
now gets **1.4%** of the words wrong instead of 3.6%. As before, these pictures are no
longer new to us, so the table stays as it is.

## Two sets before these

The same tools had read two other sets before, made in the same way with other texts,
typefaces and newspaper sheets. On these, too, we looked at the mistakes of our reader and
mended it: it now looks closer at small print, and tells columns, lists, tables and
headlines apart more surely. So these numbers of ours are no surprise to us; those of
the other tools are as good as in the first table.

| Pictures | Words | Uyghur OCR, new | Before | Pütük OCR | UKIJ OCR | Tesseract's own |
|---|---|---|---|---|---|---|
| First set: pages and cut-outs (126) | 13,103 | **0.8% (0.1%)** | 28.6% (17.2%) | 11.2% (7.8%) | 41.8% (33.3%) | 46.9% (35.8%) |
| First set: stories, in the same four ways (32) | 4,280 | **0.3% (0.1%)** | 18.5% (14.0%) | 41.1% (41.0%) | 36.0% (29.4%) | 46.1% (34.2%) |
| First set: full book page, letter (4) | 1,256 | **0.6% (0.1%)** | 7.8% (1.4%) | 2.5% (0.4%) | 9.7% (3.1%) | 12.6% (3.1%) |
| First set: newspaper sheet, five columns (4) | 7,863 | **0.3% (0.1%)** | 71.3% (59.2%) | 88.5% (82.1%) | 77.7% (62.6%) | 77.5% (62.5%) |
| Second set: pages (96) | 13,340 | **0.5% (0.1%)** | 19.0% (12.3%) | 21.8% (19.1%) | 30.2% (23.0%) | 38.0% (27.1%) |
| Second set: stories, in the same four ways (32) | 4,120 | **0.2% (0.0%)** | 13.2% (8.7%) | 22.5% (19.0%) | 25.3% (20.5%) | 33.3% (24.6%) |
| Second set: full book page, letter (2) | 675 | **0.3% (0.0%)** | 1.9% (0.3%) | 1.3% (0.2%) | 4.1% (1.6%) | 5.9% (1.9%) |
| Second set: newspaper sheet, five columns (3) | 6,321 | **0.3% (0.0%)** | 65.9% (57.2%) | 88.2% (85.1%) | 69.5% (56.9%) | 70.9% (57.5%) |

Over 100% means that a tool wrote more words than there are.

When our reader saw the second set for the first time, it did as well on the pages, but
read one of the three newspaper sheets across the columns: 33.1% of the words on
the sheets were wrong. That is mended now, and it is why there is a third set.

## Words on signs

| Pictures | Words | Uyghur OCR, new | Before | Pütük OCR | UKIJ OCR | Tesseract's own |
|---|---|---|---|---|---|---|
| A word on a sign (100) | 103 | **5.8% (1.8%)** | 172.8% (103.1%) | 120.4% (99.4%) | 101.0% (91.4%) | 100.0% (91.7%) |

These photos are real, and belong to the first set. Each is a word, cut out of a photo of a
shop sign or a street sign. Ours read 97 of the 100 without a mistake, the
others 3 to 11.

Seventeen of these photos have the wrong word in the dataset, that of another photo. We
corrected them for all tools ([how](#how-it-was-measured)). Counted with the dataset's own
words everyone has more mistakes, ours 26.0%.

## The tools

| | Reads with | Where | Takes | Gives back | First download |
|---|---|---|---|---|---|
| **Uyghur OCR** (this project), [ocr.idirak.com](https://ocr.idirak.com) | A line finder and a line reader (PaddleOCR's, taught Uyghur), a word list; Tesseract as a second reader | In your browser, also offline | Pictures, PDF, TIFF | Text, Markdown, Word, searchable PDF | about 10 MB |
| **Pütük OCR**, [ocr.kenjisoft.com](https://ocr.kenjisoft.com) | Three networks of its own | In your browser | Pictures, PDF, TIFF | Text to copy | 155 MB |
| **UKIJ Uyghur OCR**, [ukij.org/tools/ocr](https://ukij.org/tools/ocr/public/) | Tesseract with [gheyret's model](https://github.com/gheyret/UyghurOCR) | On UKIJ's server | Pictures, PDF, TIFF, up to 20 MB | Text files | none |
| **Tesseract's own Uyghur model** (`uig`), as in [aiocr.idirak.com](https://aiocr.idirak.com) | Tesseract | Anywhere | – | – | 2 MB |

All are free and need no account. **iLovePDF** was not measured: its site asks programs
not to upload files. It lists Uyghur among its languages, and that list is the one
Tesseract has, so the column *Tesseract's own* is probably close to its standard mode.

**Speed.** In the browser, on the same computer with two cores, ours took 5 to 6 seconds
for a page and Pütük 7 to 12; for a full book page it was 11 to 12 and 19.

## How it was measured

**Pictures.** The texts, the typefaces and the kinds of damage were chosen before any
tool had read them, and none of them were used for teaching our reader. Each set has

- **24 pages** of about 130 words: a book page, two newspaper columns and a page with a
  list and small print, each in eight typefaces. The text is from articles of Uyghur
  Wikipedia that we keep out of everything else.
- **8 pages of stories** in the same typefaces, from the
  [Uyghur Dependency Treebank](https://github.com/UniversalDependencies/UD_Uyghur-UDT).
- The same 32 pages **damaged three ways** by [Augraphy](https://github.com/sparkfish/augraphy),
  a public library: an office scan, a phone photo with uneven light and shadows, and
  worn print on brown paper. 96 pictures.

For the photos of an open book a script of ours works out where each point of a bent
page would be seen by a camera, held up to 11 degrees off on both sides, with light
from one side.

Beside these,

- the first three have **whole sheets** as a scanner sees them, 5 to 8 in a set: full book
  pages, letters, and newspapers in five columns with headlines across them;
- the first and the third have **30 cut-outs** of one to five lines, small to very large, in
  several colours;
- the first has **100 real photos** of a word on a sign, chosen by chance from the test part
  of [Uyghur_OCR_SUST_RUST](https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST).
  For 17 of them the dataset gives the word of another photo. We looked at all 100, with
  the dataset's word beside them, and [wrote down](../bench/compare/signs.mjs) what they show.

In a few typefaces our browser put the space that fills a line inside the words as well.
Since we saw that, such lines are set word by word, and every tool read those pages again.

**Reading.** Each tool with the settings it starts with, one picture at a time: the
websites in Chromium, as a visitor would use them; Tesseract's own model on our
computer. In the first, the third and the fifth set Pütük got the pictures a second time
where it had given back little or nothing, to rule out a fault of our script; in the
third and the fifth the text was the same every time. UKIJ's site was asked for 13 pictures only, so as not to
burden it. The same model on our computer made nearly the same number of mistakes on them
(42.4% of the words wrong, 44.0% on the site), so it read the rest there. Our own reader
read most pages outside the browser, with the same code; on 12 pages read both ways the
browser got 39 words wrong and the other way 40. The site also cuts the page out of a
photo and straightens it before reading. The tables are without that step. With it, 81
words were wrong instead of 93 on the photos of the open book and the 39 pages of the
third set where it changes something.

**Counting.** The fewest words to change, add or take out to get from what was read to
what is there, divided by the number of words there are. Punctuation is ignored, and
letters that look the same but have another code count as the same (ك and ک), because
tools have different habits there.

## What the numbers do not say

- **How well real books are read.** Except for the signs, the pages were made on a
  computer, and the damage was drawn. Real paper has faults nobody thought of. We
  found no open collection of scanned Uyghur pages with their exact text;
  [help to make one](../CONTRIBUTING.md).
- **That the pages are like yours.** We drew them, and we know what kind of page our
  reader was made for. The layouts of the later sets are those of the first, with
  other texts and typefaces.
- **That the text is new to everyone.** Our reader learned from other articles of
  the same encyclopedia; what the others learned from we do not know. That is why
  the row with stories is there.
- **That the letters are new to everyone.** No font used here was used in teaching our
  reader, though a few numbers of its search were set with other fonts by the maker of
  the ALKATIP ones. The others may know some of these fonts.
- **Handwriting or other scripts.** Neither is in the tables. There is some Latin text
  in the everyday papers, but not much.
- **How they do tomorrow.** All of these tools are being worked on.

About the signs: 56 of the 100 photos show a word that also occurs in the part of the dataset our
reader learned from, on other photos. Of these it read 56, and 41 of the 44 others.

## Thanks

To [gheyret](https://github.com/gheyret), whose model, fonts and word lists this and
other Uyghur tools are built on; to Kenjisoft for a good reader that anyone can use;
to the PaddleOCR team; and to the makers of the
[sign photos](https://huggingface.co/datasets/anke01/Uyghur_OCR_SUST_RUST).
