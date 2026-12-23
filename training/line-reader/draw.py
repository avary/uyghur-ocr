"""Practice pictures for the line reader: lines of print, words on signs, and
real photos changed a little.

Every picture is damaged in its own way: worn ink, shadow, paper showing
through, a hand that shook, poor JPEG. What the reader never sees here it
cannot read later.
"""
import json
import os
import random
import re

import cv2
import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

from everyday import BULLETS, CIRCLED, everyday, in_latin
from order import LATIN_LINE

cv2.setNumThreads(1)

# Fonts are not in this repository. NAME*3 is drawn three times as often as
# NAME. UKIJ fonts: https://github.com/UyCode/uyfonts; the ones from "google/"
# (SIL Open Font License): https://github.com/google/fonts/tree/main/ofl
PRINT = '''
UKIJBasma*3 UKIJCJK*2 UKIJEs*3 UKIJEsBold UKIJEsC UKIJEsT*2 UKIJEsQ UKIJInichke UKIJInichkeb UKIJKesme UKIJKesme-b
UKIJKesmeTuz UKIJKesmeTuz-b UKIJNsq*2 UKIJNsqb UKIJNsqZ UKIJSls UKIJSlsBold UKIJSlsTom UKIJTeng UKIJTeng-b UKIJTuT*2
UKIJTuz*4 UKIJTuzB*2 UKIJTuzBB UKIJTuzBold*2 UKIJTuzG UKIJTuzGB UKIJTuzK UKIJTuzQ UKIJTuzQB UKIJTzTr*2 UKIJTzTrBold
UKIJZilwa UKIJ_Zilwa ukijtuzkb UKIJElipbe UKIJDi UKIJMejT UKIJJe UKIJKuU UKIJKuT google/Lateef-Regular*2
google/Lateef-Medium google/Lateef-Bold google/Mirza-Regular*2 google/Mirza-Bold google/NotoNaskhArabic_wght_*2
google/NotoSansArabic_wdth_wght_*2 google/NotoKufiArabic_wght_ google/Vazirmatn_wght_ google/Estedad_wght_
google/IBMPlexSansArabic-Regular google/IBMPlexSansArabic-Bold google/Mada_wght_ google/Beiruti_wght_
google/Kufam_wght_ google/Katibeh-Regular google/Jomhuria-Regular'''
SIGNS = '''
UKIJ3D UKIJBom*2 UKIJChiK*2 UKIJDi UKIJDiT*2 UKIJDiY UKIJJe*2 UKIJJunu UKIJKa UKIJKu*2 UKIJKuChi UKIJKuT*2 UKIJKuU*2
UKIJKuY UKIJKuYB UKIJKuKa UKIJMe UKIJMejT UKIJMoyQ UKIJNsqZ UKIJQol_Tez UKIJQol_Tuz UKIJQol_Yantu UKIJQolyazma UKIJRu*2
UKIJSaet UKIJTitle UKIJTiken UKIJKuYol UKIJTzNeqish Nurjanbay_Kosh_karak Nurjanbay_Uzgul_Font UKIJKa3D-b UKIJKu3D
google/NotoNastaliqUrdu_wght_ UKIJEsBold*3 UKIJEsQ*2 UKIJTuzBold*3 UKIJTuzBB*2 UKIJTzTrBold*2 UKIJSlsTom*2
UKIJInichkeb*2 UKIJTuT*3 UKIJKesmeTuz-b*2 UKIJNsqb*2 UKIJEsT*2 UKIJTuz*2 google/NotoSansArabic_wdth_wght_
google/IBMPlexSansArabic-Bold*2 google/Lateef-Bold google/Mirza-Bold google/NotoKufiArabic_wght_*2 google/Kufam_wght_'''
# Typefaces for covers and headlines, where letters look least like those of a book.
COVERS = '''
Aral Barag Bayawan Bulak Eyik GTA Giganit Kala Kaser*2 Kasrak*2 Kesme*2 Kirlik2 Korkam Prulax Saray*2 Sehiz Sidam Sukut Tax
Tom Uqkun Wahima Xamal*2 Xirin*2 Yarkin Yol istil krilik UKIJChechek UKIJDiK UKIJElipbe-b UKIJEsN UKIJKa3D UKIJMejn
UKIJNsqZB*2 Nurjanbay_Uzgul_Font*2 UKIJKuYol UKIJKuChi UKIJQolyazma UKIJQol_Tez UKIJQol_Tuz UKIJQol_Yantu UKIJRu UKIJJunu'''
# Never drawn for a lesson. These are for the checks along the way; the fonts
# named in bench/compare/make-pages.mjs are left for the comparison in
# docs/ocr-comparison.md.
CHECKS = 'UKIJQara UKIJQara-b UKIJTor'
COVER_CHECKS = 'Almas Bilik Hayat'

# Letters that join to the one after them.
JOINING = set('ئبپتجچخسشغفقكگڭلمنھىيې')
# Parts of a word that hang together: up to and including letters that do not join.
PARTS = re.compile('[^اەوۇۆۈۋرزژدذآأإء]*(?:[اەوۇۆۈۋرزژدذآأإء]+|$)')
LATIN = '''time year people way day man thing woman life child world school state family student group country problem hand part
place case week company system program question work number night point home water room mother area money story fact month
lot right study book eye job word business issue side kind head house service friend father power hour game line'''.split()


def chance(r, p):
    return r.random() < p


class Fonts:
    def __init__(self, folder):
        self.folder, self.open, self.known = folder, {}, {}
        self.print, self.signs, self.covers, self.checks, self.cover_checks = (
            self.listed(names) for names in (PRINT, SIGNS, COVERS, CHECKS, COVER_CHECKS))

    def listed(self, names):
        paths = []
        for name in names.split():
            name, _, times = name.partition('*')
            path = os.path.join(self.folder, f'{name}.ttf')
            if os.path.exists(path):
                paths += [path] * int(times or 1)
            else:
                print('no such font, left out:', path)
        return paths

    def get(self, path, size):
        if (path, size) not in self.open:
            if len(self.open) > 900:
                self.open.clear()
            font = ImageFont.truetype(path, size, layout_engine=ImageFont.Layout.RAQM)
            if '_wght_' in path and random.random() < .6:       # one file, many weights
                font.set_variation_by_axes([
                    random.choice((400, 500, 700)) if axis['minimum'] <= 700 <= axis['maximum'] else axis['default']
                    for axis in font.get_variation_axes()])
            self.open[path, size] = font
        return self.open[path, size]

    def drawn(self, text, path, size):
        """Letters white on black in a tight frame, or None where there is nothing to see or a letter is missing."""
        if not self.has(path, text):
            return None
        font = self.get(path, size)
        x0, y0, x1, y1 = font.getbbox(text, direction='rtl', language='ug')
        if x1 - x0 < 3 or y1 - y0 < 3 or x1 - x0 > 5000:
            return None
        image = Image.new('L', (x1 - x0 + 8, y1 - y0 + 8))
        ImageDraw.Draw(image).text((4 - x0, 4 - y0), text, font=font, fill=255, direction='rtl', language='ug')
        return np.asarray(image)

    def drawn_loosely(self, text, path, size, r):
        """The same with wide gaps inside words and narrow ones between them, or None. In many Uyghur
        typefaces the two are nearly alike, and a reader that trusts them cuts words in two."""
        if re.search('[A-Za-z0-9]', text) or not self.has(path, text):
            return None
        font = self.get(path, size)
        inside, even = r.triangular(0, .16, .03) * size, chance(r, .6)
        between = max(.1 * size, font.getlength(' ') * r.uniform(.6, 1.25))
        pen, parts = 0., []                                     # from the right end of the line to the left
        for word in text.split(' '):
            for part in filter(None, PARTS.findall(word)):
                parts.append((pen, part))
                pen -= font.getlength(part, direction='rtl', language='ug') + inside * (1 if even else r.uniform(0, 1.6))
            pen -= between
        if not 3 < -pen < 5000:
            return None
        width, height = int(-pen) + 4 * size, 5 * size
        image = Image.new('L', (width, height))
        draw = ImageDraw.Draw(image)
        for pen, part in parts:
            draw.text((width - 2 * size + pen, 3 * size), part, font=font, fill=255, direction='rtl', language='ug', anchor='rs')
        letters = np.asarray(image)
        rows, columns = np.flatnonzero(letters.any(1)), np.flatnonzero(letters.any(0))
        if len(columns) < 3:
            return None
        return letters[max(0, rows[0] - 4):rows[-1] + 5, max(0, columns[0] - 4):columns[-1] + 5]

    def has(self, path, text):
        """Does the typeface have all these characters? An empty box would be drawn for the others."""
        if path not in self.known:
            with TTFont(path, lazy=True) as file:
                self.known[path] = {chr(c) for c in file.getBestCmap()} | set(' ' + LATIN_LINE)
        return self.known[path].issuperset(text)


class Texts:
    """What the pictures say: sentences.py's output, and the words on real signs."""

    def __init__(self, sentences, sign_words):
        self.sentences = json.load(open(sentences, encoding='utf8'))
        self.sign_words = sign_words
        seen = {}
        for sentence in self.sentences[:90000]:
            for word in re.findall(r'[\u0621-\u06ff]{2,}', sentence):
                word = word.strip('،؛؟')
                seen[word] = seen.get(word, 0) + 1
        self.words = [word for word, times in seen.items() if times >= 3 and len(word) > 1]

    def passage(self, r):
        """A few sentences one after the other, some of them numbered.

        A line of a book often holds the end of one sentence and the beginning of
        the next. A reader that only sees full stops at the end of its lines takes
        those in the middle for commas."""
        passage = []
        for _ in range(r.choice((1, 3, 3, 3))):
            sentence = r.choice(self.sentences)
            if sentence[-1] == '.' and chance(r, .10):
                sentence = sentence[:-1] + r.choice(('!', '؟', '؟', '...'))
            if chance(r, .12):
                number = r.randint(1, r.choice((9, 40)))
                sentence = r.choice(('{}. ', '{}. ', '{}) ', '- ')).format(number) + sentence
            passage.append(sentence)
        return ' '.join(passage)

    def line(self, r):
        """A piece of running text, 8 to 95 letters, now and then with a number or brackets."""
        if chance(r, .07):
            return self.figures(r)
        if chance(r, .02):
            return LATIN_LINE.format(self.latin_line(r))
        words = self.passage(r).split(' ')
        length = r.randint(8, 95)
        at = r.randrange(len(words))
        line = [words[at]]
        while at + 1 < len(words) and len(' '.join(line)) + len(words[at + 1]) < length:
            at += 1
            line.append(words[at])
        for _ in range(r.choice((0, 0, 0, 0, 0, 0, 0, 1, 1, 2))):
            line.insert(r.randint(0, len(line)), self.extra(r))
        i = r.randrange(len(line))
        if chance(r, .03):                                      # there is a note to this word
            line[i] += r.choice(CIRCLED + '¹²³')
        elif chance(r, .01):                                    # the names of a foreigner
            line[i] += r.choice(('·', ' · ')) + r.choice(self.words)
        elif chance(r, .05):
            line[i] = r.choice(('«{}»', '({})', '“{}”', '“{}”', '[{}]', '‹{}›', '"{}"')).format(line[i])
        if chance(r, .04):
            line.insert(0, r.choice(BULLETS + CIRCLED))
        return as_printed(' '.join(line), r)

    def figures(self, r):
        """A line full of figures, as in adverts, letterheads, price lists and school books."""
        pieces = [everyday(r, self.latin) for _ in range(r.choice((1, 1, 2, 2, 3)))]
        if chance(r, .4):
            pieces.insert(r.randint(0, len(pieces)), r.choice(self.words))
        while len(line := r.choice(('، ', '، ', ' ', '؛ ', ', ')).join(pieces)) > 95 and len(pieces) > 1:
            pieces.pop()
        return line

    def latin_line(self, r):
        """A line in Latin letters: Uyghur written with them, or words of English and none."""
        if chance(r, .5):
            words = [in_latin(word) for word in r.choice(self.sentences).split(' ')]
            at = r.randrange(len(words))
            words = words[at:at + r.randint(2, 12)]
        else:
            words = [self.latin(r) if chance(r, .3) else r.choice(LATIN) for _ in range(r.randint(2, 12))]
        line = ' '.join(words)[:95].strip()
        for mark, latin in zip('،؛؟', ',;?'):
            line = line.replace(mark, latin)
        return line[:1].upper() + line[1:] + r.choice(('', '', '.', ','))

    def short(self, r):
        """What stands on a sign: a word, sometimes a few."""
        k = r.random()
        if k < .42:
            return r.choice(self.sign_words)
        if k < .78:
            return r.choice(self.words)
        if k < .92:
            words = r.choice(self.sentences).split(' ')
            at = r.randrange(len(words))
            return ' '.join(words[at:at + r.randint(2, 4)])
        return self.extra(r)

    def extra(self, r):
        """Dates, page numbers, prices, telephone numbers, Latin words."""
        if chance(r, .6):
            return everyday(r, self.latin)

        def n(low, high):
            return str(r.randint(low, high))
        return r.choice([
            lambda: f'{n(1900, 2030)}-يىلى {n(1, 12)}-ئاينىڭ {n(1, 30)}-كۈنى',
            lambda: f'{n(1, 60)}-بەت',
            lambda: f'({n(1, 99)})',
            lambda: f'{n(1, 999)},{n(100, 999)} يۈەن',
            lambda: f'{n(1, 99)}.{n(1, 9)}%',
            lambda: f'تېلېفون: {n(130, 199)}{n(10000000, 99999999)}',
            lambda: f'سائەت {n(0, 23)}:{r.randint(0, 59):02}',
            lambda: self.latin(r), lambda: self.latin(r), lambda: self.latin(r),
            lambda: r.choice(['№ ', '• ', '— ', '* ']) + n(1, 99),
        ])()

    def latin(self, r):
        word = r.choice(LATIN)
        if chance(r, .3):                                       # Uyghur in Latin letters
            word = in_latin(r.choice(self.words))
        elif chance(r, .4):                                     # a name nobody has heard of
            word = ''.join(r.choice('bcdfghjklmnpqrstvwxyz') + r.choice('aeiou') for _ in range(r.randint(1, 4)))
            word += r.choice(('', '', 'n', 's', 'r'))
        k = r.random()
        word = word.capitalize() if k < .35 else word.upper() if k < .5 else word
        if chance(r, .25):
            word += r.choice((' ', '-', '.', '')) + (r.choice(LATIN) if chance(r, .5) else str(r.randint(1, 2030)))
        return word


def as_printed(line, r):
    """Our sentences have a hyphen for every dash and one kind of quotation marks. Books have others."""
    if chance(r, .6):
        dash = r.choice('———–')
        line = re.sub('(?<![0-9]) - |^- ', lambda m: m[0].replace('-', dash), line)
    if chance(r, .5):
        line = line.replace('...', '…')
    if line.count('"') == 2 and chance(r, .6):
        line = line.replace('"', '“', 1).replace('"', '”')
    return line


# --- What can happen to a picture ---------------------------------------------

def patches(n, height, width, cells):
    """Soft light and dark patches, 0 to 1."""
    grid = n.random((max(2, cells), max(2, int(cells * width / max(height, 1)) + 2))).astype('float32')
    return cv2.resize(grid, (width, height), interpolation=cv2.INTER_CUBIC)


def askew(image, r, angle, pull):
    """Turned by up to `angle` degrees, each corner pulled away a little."""
    h, w = image.shape[:2]
    corners = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    moved = corners + np.float32([[r.uniform(-pull, pull) * h, r.uniform(-pull, pull) * h] for _ in range(4)])
    turn = np.radians(r.uniform(-angle, angle)) * min(1, 4 * h / w)
    middle = np.float32([w / 2, h / 2])
    rotation = np.float32([[np.cos(turn), -np.sin(turn)], [np.sin(turn), np.cos(turn)]])
    moved = (moved - middle) @ rotation.T + middle
    low, high = moved.min(0), moved.max(0)
    return cv2.warpPerspective(image, cv2.getPerspectiveTransform(corners, moved - low),
                               tuple(int(v) for v in np.ceil(high - low)), borderMode=cv2.BORDER_REPLICATE)


def camera(image, r, n, blur, noise, quality=(30, 92)):
    if chance(r, .75):
        image = cv2.GaussianBlur(image, (0, 0), r.uniform(.2, blur))
    if chance(r, .12):                                          # the hand shook
        k = r.choice((3, 5))
        path = np.zeros((k, k), 'float32')
        path[k // 2] = 1 / k
        image = cv2.filter2D(image, -1, path if chance(r, .5) else path.T)
    if chance(r, .7):
        grain = n.standard_normal(image.shape[:2] + (1,), 'float32') * r.uniform(1, noise)
        image = np.clip(image.astype('float32') + grain, 0, 255).astype('uint8')
    if chance(r, .6):
        image = cv2.imdecode(cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, r.randint(*quality)])[1], 1)
    return image


# --- The three kinds of picture -----------------------------------------------

def paper(text, r, n, fonts, names=None):
    """A line of print, as it is cut out of a scan or a photo of a page.
    `names`: other typefaces than those for lessons, and nothing but plainly set lines."""
    size = int(r.triangular(15, 64, 26))
    letters = fonts.drawn(spaced(text, r), r.choice(names), size) if names else typeset(text, r, fonts, size)
    names = names or fonts.print
    if letters is None:
        return None
    h, w = letters.shape

    # The line is never cut out quite exactly.
    loose = .32 if chance(r, .85) else .75
    top, bottom, left, right = (int(r.uniform(-.03, loose) * h) for _ in range(4))
    left, right = max(left, 1), max(right, 1)
    H, W = max(8, h + top + bottom), w + left + right
    ink = np.zeros((H, W), 'float32')
    y0, y1 = max(0, top), min(H, top + h)
    ink[y0:y1, left:left + w] = letters[y0 - top:y1 - top] / 255.
    if chance(r, .30):
        neighbour(ink, text, r, fonts, names, size)
    ink = wear(ink, r, n, size)
    if chance(r, .05):                                          # underlined
        y = r.randint(int(.75 * H), H - 1)
        ink[y:y + max(1, size // 18)] = 1
    if chance(r, .06):
        table_rules(ink, r, size)
    ink = ink[..., None]

    # Colour of paper and ink.
    base, dark = r.uniform(.72, 1), chance(r, .08)
    tint = np.float32([r.uniform(.80, 1), r.uniform(.90, 1), 1]) if chance(r, .5) else np.ones(3, 'float32')
    black = np.float32([r.uniform(0, .30)] * 3) if chance(r, .85) else np.float32([r.uniform(0, .5) for _ in range(3)])
    if dark:                                                    # light letters on a dark panel
        base, black = r.uniform(.05, .35), np.float32([r.uniform(.7, 1)] * 3)
        tint = np.float32([r.uniform(.6, 1.4) for _ in range(3)])
    elif chance(r, .12):                                        # faded
        base, black = r.uniform(.55, .8), np.float32([r.uniform(.35, .5)] * 3)
    page = np.full((H, W, 1), base, 'float32')

    if chance(r, .33):                                          # a clean scan
        image = page * (tint if chance(r, .3) else 1) * (1 - ink) + black * ink
        return camera((np.clip(image, 0, 1) * 255).astype('uint8'), r, n, max(.4, size / 60), 3, (70, 96))

    if chance(r, .10) and not dark:                             # print showing through from the other side
        back = fonts.drawn(text[::-1], r.choice(names), size)
        if back is not None:
            back = cv2.resize(back[:, ::-1], (W, H)).astype('float32') / 255
            page -= cv2.GaussianBlur(back, (0, 0), max(.6, size / 25))[..., None] * r.uniform(.05, .22)
    if chance(r, .45):
        page += (patches(n, H, W, r.randint(3, 12))[..., None] - .5) * r.uniform(.02, .14)
    image = page * tint * (1 - ink) + black * ink
    if chance(r, .40):                                          # shadow
        image *= (r.uniform(.45, 1) + patches(n, H, W, 2) * r.uniform(.1, .6))[..., None]
    image = (np.clip(image, 0, 1) * 255).astype('uint8')
    if chance(r, .55):
        image = askew(image, r, 1.6, .035)
    image = camera(image, r, n, max(.5, size / 34), 11)
    if chance(r, .18) and image.shape[0] > 26:                  # photographed from further away
        k = r.uniform(.45, .85)
        image = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    return black_and_white(image, r, size, H) if chance(r, .16) else image


def typeset(text, r, fonts, size):
    """A line as books have them: stretched to the edge of its column, badly spaced, slanted, or bent."""
    path = r.choice(fonts.covers if chance(r, .34) else fonts.print)
    if chance(r, .10) and fonts.has(path, 'ـ'):
        text = ' '.join(longer(word, r) if chance(r, .35) else word for word in text.split(' '))
    wide = spaced(text, r)
    letters = fonts.drawn_loosely(text, path, size, r) if wide == text and chance(r, .34) else None
    if letters is None:
        letters = fonts.drawn(wide, path, size)
    if letters is not None and chance(r, .22):
        letters = reshaped(letters, r, size)
    if letters is not None and chance(r, .06):
        letters = slanted(letters, r)
    if letters is not None and letters.shape[1] > 5 * size and chance(r, .16):
        letters = bent(letters, r, size)
    return letters


def reshaped(letters, r, size):
    """The same letters as another typeface might have them: taller or flatter, wide here and narrow
    there, heavier or lighter. There are more typefaces in the world than we can show."""
    h, w = letters.shape
    rows, columns = np.arange(h, dtype='float32'), np.arange(w, dtype='float32')
    if chance(r, .65):
        rows = uneven(h, r, r.randint(2, 4), .6, 1.6)
    if chance(r, .45):
        columns = uneven(w, r, max(2, w // size), .7, 1.4)
    letters = cv2.remap(letters, np.repeat(columns[None], len(rows), 0), np.repeat(rows[:, None], len(columns), 1), cv2.INTER_LINEAR)
    if chance(r, .6):                                           # broad strokes may be thin the other way
        thick = [max(1, round(r.uniform(0, .055) * size)) for _ in range(2)]
        shape = cv2.getStructuringElement(cv2.MORPH_ELLIPSE if chance(r, .5) else cv2.MORPH_RECT, thick)
        light = size > 30 and max(thick) < .035 * size and chance(r, .5)
        letters = cv2.erode(letters, shape) if light else cv2.dilate(letters, shape)
    return letters


def uneven(length, r, parts, least, most):
    """Where to look for each pixel when some parts are stretched and others pressed together."""
    ends = np.linspace(0, length - 1, parts + 1)
    moved = np.concatenate([[0], np.cumsum(np.diff(ends) * [r.uniform(least, most) for _ in range(parts)])])
    return np.interp(np.arange(max(4, int(moved[-1]) + 1)), moved, ends).astype('float32')


def slanted(letters, r):
    k = r.uniform(.08, .3) * r.choice((1, 1, -1))
    h, w = letters.shape
    lean = np.float32([[1, -k, max(0., k) * h], [0, 1, 0]])
    return cv2.warpAffine(letters, lean, (w + int(np.ceil(abs(k) * h)), h))


def bent(letters, r, size):
    """On a page that does not lie flat, as in a photo of an open book."""
    h, w = letters.shape
    x = np.linspace(0, 1, w, dtype='float32')
    at = r.uniform(-.3, 1.3)
    curve = (x - at) ** 2 if chance(r, .6) else np.sin(np.pi * (x * r.uniform(.5, 1.2) + at))
    depth = r.uniform(.08, .6) * size
    curve = (curve - curve.min()) / max(1e-6, float(curve.max() - curve.min())) * depth
    if chance(r, .5):
        curve = depth - curve
    height = h + int(np.ceil(depth))
    columns = np.repeat(np.arange(w, dtype='float32')[None], height, 0)
    rows = np.arange(height, dtype='float32')[:, None] - curve[None]
    return cv2.remap(letters, columns, rows, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)


def spaced(text, r):
    """Spaces between words are wide in lines set to full width."""
    if chance(r, .72):
        return text
    wide = r.choice((1, 2, 2, 3))
    if chance(r, .5):
        return (' ' * wide).join(text.split(' '))
    return ''.join(word + ' ' * r.randint(1, wide + 1) for word in text.split(' ')).strip()


def neighbour(ink, text, r, fonts, names, size):
    """The feet of the line above, or the tops of the line below."""
    H, W = ink.shape
    other = fonts.drawn(text[::-1][:40] if chance(r, .3) else text[len(text) // 3:], r.choice(names), size)
    if other is None:
        return
    rows = min(int(r.uniform(.03, .16) * H) + 1, other.shape[0])
    x = r.randint(0, max(0, W - 20))
    columns = min(W - x, other.shape[1])
    if chance(r, .5):
        ink[:rows, x:x + columns] = np.maximum(ink[:rows, x:x + columns], other[-rows:, :columns] / 255.)
    else:
        ink[-rows:, x:x + columns] = np.maximum(ink[-rows:, x:x + columns], other[:rows, :columns] / 255.)


def wear(ink, r, n, size):
    k = r.random()
    if k < .22:                                                 # broken or swollen, differently from place to place
        H, W = ink.shape
        level = patches(n, H, W, r.randint(2, 6)) * .34 + .28 + n.standard_normal((H, W), 'float32') * r.uniform(0, .10)
        soft = cv2.GaussianBlur(ink, (0, 0), r.uniform(.5, .9))
        return np.clip(1 / (1 + np.exp(-(soft - level) * r.uniform(8, 16))), 0, 1)
    if k < .30:
        return cv2.erode(ink, np.ones((2, 2))) if size > 30 else ink
    return cv2.dilate(ink, np.ones((2, 2))) if k < .40 else ink


def table_rules(ink, r, size):
    H, W = ink.shape
    thick = max(1, size // r.randint(14, 26))
    every = slice(None)
    for side in range(4):
        if chance(r, .5):
            at = r.randint(0, max(1, size // 6))
            near, far = slice(at, at + thick), lambda length: slice(length - at - thick, length - at)
            ink[[(near, every), (far(H), every), (every, near), (every, far(W))][side]] = 1


def black_and_white(image, r, size, height):
    """As a scanner or the app's own clean-up makes it."""
    grey = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    if grey[min(height // 9, grey.shape[0] - 1)].mean() < 90:
        grey = 255 - grey
    k = r.uniform(1, 2.4)
    grey = cv2.resize(grey, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    if chance(r, .7):
        around = int(size * k * .9) // 2 * 2 + 9
        grey = cv2.adaptiveThreshold(grey, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, around, r.randint(7, 20))
    else:
        grey = cv2.threshold(grey, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    return np.repeat(grey[..., None], 3, 2)


def colour(r):
    hsv = np.uint8([[[r.randrange(180), r.randint(0, 255), r.randint(20, 255)]]])
    return np.float32(cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)[0, 0])


def lightness(bgr):
    return float(bgr @ np.float32([.114, .587, .299]))


def longer(word, r):
    """Joins are stretched to fill a line, and on signs. It still says the same."""
    joins = [i + 1 for i in range(len(word) - 1)
             if word[i] in JOINING and word[i + 1].isalpha() and word[i:i + 2] != 'لا']
    if not joins:
        return word
    at = r.choice(joins)
    return word[:at] + 'ـ' * r.randint(1, 4) + word[at:]


def sign(text, r, n, fonts, backgrounds):
    """A word on a shop sign, a poster or a screen."""
    path = r.choice(fonts.covers if chance(r, .3) else fonts.signs)
    if chance(r, .16) and fonts.has(path, 'ـ'):
        text = ' '.join(longer(word, r) for word in text.split(' '))
    size = r.randint(34, 72)
    letters = fonts.drawn(text, path, size)
    if letters is None:
        return None
    if chance(r, .3):                                           # wide or narrow letters
        letters = cv2.resize(letters, (int(letters.shape[1] * r.uniform(.7, 1.5)), letters.shape[0]))
    if chance(r, .15):
        letters = reshaped(letters, r, size)
    h, w = letters.shape
    top, bottom, left, right = (int(r.uniform(.02, .45) * h) for _ in range(4))
    H, W = h + top + bottom, w + left + right
    ink = np.zeros((H, W), 'float32')
    ink[top:top + h, left:left + w] = letters / 255.
    image, ground = background(r, n, H, W, backgrounds)

    for _ in range(12):                                         # a colour that can be told from the ground
        front = colour(r) if chance(r, .65) else np.float32([r.choice((245, 255, 10, 25))] * 3)
        if abs(lightness(front) - lightness(ground)) > r.uniform(28, 75):
            break
    if chance(r, .38):
        image = raised(image, ink, front, r, size)
    if chance(r, .26):                                          # outline
        k = r.randint(1, max(2, int(.07 * size)))
        line = cv2.dilate(ink, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * k + 1, 2 * k + 1)))[..., None]
        rim = np.float32([r.choice((255, 240, 0, 20))] * 3) if chance(r, .7) else colour(r)
        image = image * (1 - line) + rim * line
    if chance(r, .25):
        front = front + (patches(n, H, W, 3)[..., None] - .5) * r.uniform(20, 110)
    image = image * (1 - ink[..., None]) + front * ink[..., None]
    if chance(r, .5):
        image *= (r.uniform(.35, .9) + patches(n, H, W, 2) * r.uniform(.2, .8))[..., None]
    image = askew(np.clip(image, 0, 255).astype('uint8'), r, 9, .09)
    return camera(image, r, n, 2.4, 18)


def background(r, n, H, W, photos):
    """What the letters stand on, and its colour: plain, blurred photo, shaded, striped or rough."""
    ground = colour(r)
    image = np.full((H, W, 3), ground, 'float32')
    k = r.random()
    if k < .20 and photos:
        photo = cv2.resize(r.choice(photos), (W, H))
        image = cv2.GaussianBlur(photo, (0, 0), max(3, H * r.uniform(.12, .4))).astype('float32')
        ground = image.mean((0, 1))
    elif k < .45:
        shade = patches(n, H, W, r.randint(2, 4))[..., None]
        image = image * (1 - shade * r.uniform(.2, .8)) + colour(r) * shade * r.uniform(.1, .5)
        ground = image.mean((0, 1))
    elif k < .62:
        every = r.randint(6, 40)
        at = np.arange(H)[:, None, None] if chance(r, .5) else np.arange(W)[None, :, None]
        image *= 1 - r.uniform(.08, .5) * ((at % every) < max(1, every * r.uniform(.05, .3)))
    elif k < .75:
        image += (patches(n, H, W, r.randint(8, 30))[..., None] - .5) * r.uniform(15, 110)
    return image, ground


def raised(image, ink, front, r, size):
    """Letters with sides, and the shadow they throw."""
    H, W = ink.shape
    dx, dy = r.uniform(-1, 1), r.uniform(-.3, 1)
    side = front * r.uniform(.25, .75) if chance(r, .6) else np.float32([r.uniform(10, 90)] * 3)
    shape = np.zeros_like(ink)
    for i in range(1, r.randint(2, max(3, int(.13 * size))) + 1):
        shape = np.maximum(shape, cv2.warpAffine(ink, np.float32([[1, 0, dx * i], [0, 1, dy * i]]), (W, H)))
    if chance(r, .4):
        shape = cv2.GaussianBlur(shape, (0, 0), r.uniform(.6, 3))
    return image * (1 - shape[..., None]) + side * shape[..., None]


def photo(image, r, n):
    """A real photo of a word, changed a little so that it is never quite the same."""
    h, w = image.shape[:2]
    top, bottom, left, right = (r.uniform(-.05, .05) for _ in range(4))
    image = image[int(max(0, top * h)):int(h - max(0, bottom * h)), int(max(0, left * w)):int(w - max(0, right * w))]
    if min(top, bottom, left, right) < -.02 and chance(r, .5):
        image = cv2.copyMakeBorder(image, *(int(max(0, -v) * h) for v in (top, bottom, left, right)), cv2.BORDER_REPLICATE)
    k, values = r.random(), image.astype('float32')
    if k < .15:
        values = 255 - values
    elif k < .30:
        values = values[..., [r.randrange(3) for _ in range(3)]]
    elif k < .42:
        values = np.repeat(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY).astype('float32')[..., None], 3, 2)
    if chance(r, .6):
        values = (values - 128) * r.uniform(.55, 1.4) + 128 + r.uniform(-45, 45)
    if chance(r, .3):
        values *= (r.uniform(.5, .9) + patches(n, *values.shape[:2], 2) * r.uniform(.2, .8))[..., None]
    image = np.clip(values, 0, 255).astype('uint8')
    if chance(r, .7):
        image = askew(image, r, 6, .07)
    return camera(image, r, n, 1.4, 12)
