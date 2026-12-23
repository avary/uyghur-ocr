# Measuring accuracy on real scans

The accuracy figures in the README come from synthetic pages: Wikipedia
sentences rendered in one font. Real books, newspapers and phone photos are
harder, and we do not yet know by how much. This guide turns real pages,
corrected by hand in the app, into a benchmark that measures it. The same
pages are also the training data for a better [line reader](../training/line-reader/) later.

## 1. Choose the pages

Aim for 30–50 pages to start, spread over what people actually scan:

| Kind | Pages | Notes |
| --- | --- | --- |
| Printed books (scans) | 10–15 | different fonts and print ages |
| Newspapers and magazines | 5–10 | columns, small print |
| Phone photos of pages | 10–15 | angled, uneven light, curved pages |
| PDFs (scanned) | 5–10 | including JPEG 2000 scans from macOS Preview |

The first 10 pages, from at least 3 different books, are for measuring only.

### Which books may be shared

The dataset is public, so owning a paper copy is not enough. Good sources:

- your own writing, or a book whose author or publisher says yes in writing
  (a letter is at the end of this page);
- books out of copyright. This depends on the country and on when the author
  died, so check before scanning. Old books often use an older spelling: note it.

Leave out pages with private details such as names with addresses, phone numbers
or ID numbers. A "public domain" label put on a website by whoever uploaded the
book is not proof.

### How to scan

- Scanner: 300 dpi, grey or colour, saved as PNG or high-quality JPEG. No
  "text enhancement", black-and-white mode or sharpening.
- Phone: daylight, the page flat, the camera straight above it, the whole page
  in the picture, no flash. Send the original photo, not one from a chat app,
  which makes it smaller.
- Write down for each book: title, author, year, scanner or phone.

## 2. Correct each page in the app

1. Open the page on ocr.idirak.com/ocr and read it with the usual settings
   (language Uyghur, Image Tools on Auto). Do not tune the settings per page:
   the benchmark should measure what a normal user gets.
2. Correct the text until it matches the page exactly. The Compare tab shows
   the image beside the text, Flagged marks unsure readings and spelling
   mistakes, and "Fix on image" corrects word by word on the page.
3. Export with Download → **Training data (.zip)**. The ZIP holds one image
   per text line and a `.gt.txt` file with its corrected text.

When correcting:

- Type what is printed, also when the book itself has a spelling mistake.
- Keep the lines as they are on the page. Do not join or split them.
- Use the Uyghur keyboard: ك not ک, ە and ھ not ه.
- Turn automatic correction off, so the text is only what you checked.

Use one ZIP per book, for example `hikaye-1985.zip`.

## 3. Add the book and measure

```sh
npm run add:pages -- hikaye-1985.zip --id hikaye-1985 --title "…" --author "…" \
  --year 1985 --capture scanner --rights "permission of the author" --split test
```

This leaves out empty or damaged lines, lists lines to look at again (letters
from another keyboard, text that does not fit its image), and copies the rest to
`dataset/real/`. Add `--dry-run` to check only. Then measure:

```sh
npm run bench -- --gt-dir dataset/real/test
npm run bench -- --gt-dir dataset/real/test --reader tesseract   # the app's second reader
npm run bench -- --gt-dir dataset/real/test --stock              # Tesseract's own model
```

`CHROMIUM_PATH=/path/to/chromium` is needed only when Playwright's own
browser is not installed. Results go to `bench/results/*.json`, with the OCR
text of every line, so any surprising number can be traced.

## 4. What to look at

- **Character error rate (CER)** per kind of page: this says where the engine
  is weakest (photos, small print, old fonts).
- **Errors caught** by the correction engine: how many misread words it flags.
- The lines with the most errors: they show whether the problem is the image
  (light, angle, blur), the layout (columns, tables) or the model (letters it
  confuses).

Re-run the same set after each change to recognition, so improvements and
regressions show up as numbers rather than impressions.

## A letter to ask for permission

The Uyghur is a draft: have a native speaker read it before sending.

> ئەسسالامۇ ئەلەيكۇم، ھۆرمەتلىك ـــــــ،
>
> مەن ئۇيغۇرچە بېسىلغان كىتابلارنى تېكىستكە ئايلاندۇرىدىغان ھەقسىز ۋە ئوچۇق
> مەنبەلىك قورال Uyghur OCR نى (ocr.idirak.com) ياساۋاتىمەن. ئۇنىڭ توغرىلىقىنى
> ئۆلچەش ۋە ياخشىلاش ئۈچۈن ھەقىقىي كىتاب بەتلىرى كېرەك.
>
> «ـــــــ» ناملىق كىتابىڭىزنىڭ ـــــ بېتىنى رەسىمى ۋە تېكىستى بىلەن ئوچۇق سانلىق
> مەلۇمات توپلىمىدا CC BY-SA 4.0 ئىجازەتنامىسى بىلەن ئېلان قىلىشىمغا رۇخسەت
> قىلامسىز؟ بۇ ئىجازەتنامە بويىچە باشقىلارمۇ بۇ بەتلەرنى مەنبەسىنى ئەسكەرتىپ
> ئىشلىتەلەيدۇ. كىتابنىڭ نامى ۋە ئىسمىڭىز ئەسكەرتىلىدۇ.
>
> قوشۇلسىڭىز، «قوشۇلىمەن» دەپ جاۋاب يېزىپ قويسىڭىز كۇپايە. رەھمەت!

> Dear ____,
>
> I am building Uyghur OCR (ocr.idirak.com), a free, open-source tool that turns
> printed Uyghur books into text. To measure and improve it I need real book pages.
>
> May I publish ____ pages of your book "____", as images with their text, in an
> open dataset under the CC BY-SA 4.0 licence? Others may then use these pages
> too, if they name the source. The book and your name will be credited.
>
> If you agree, a reply saying "I agree" is enough. Thank you!

Keep the answer, and write `permission of the author, 2026-12-22` (with the real
date) in `--rights`.
