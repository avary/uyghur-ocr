"""2. Which text is drawn in which font, at which size, with which damage.

python3 plan.py FONT_FOLDER [LINES_PER_FONT]  ->  work/plan.json
"""
import json
import os
import random
import re
import sys

from fontTools.ttLib import TTFont

TEXT = '''UKIJTuz UKIJTuzB UKIJTuzBold UKIJTuzG UKIJTuzQ UKIJTuzK UKIJEs UKIJEsBold UKIJEsQ UKIJBasma UKIJNsq UKIJNsqb
UKIJTzTr UKIJKesmeTuz UKIJMejT UKIJJe UKIJSls UKIJDi UKIJTeng NotoNaskhArabic-Regular NotoNaskhArabic-Bold
NotoSansArabic-Regular NotoSansArabic-Bold'''.split()
KUFI = '''UKIJKu UKIJKuU UKIJKuY UKIJKuYB UKIJKa UKIJKesme UKIJBom NotoKufiArabic-Regular NotoKufiArabic-Bold'''.split()
# Never train on these, they are for testing: ALKATIP *, UKIJ Ekran, Qara, Tor, Mejn, Kufi Tar (UKIJKuT).

random.seed(9)
folder = sys.argv[1]
per_font = int(sys.argv[2]) if len(sys.argv) > 2 else 150
sentences = json.load(open('work/sentences.json'))
MARKS = re.compile(r'[0-9()«»؟!؛:%]')
marked = [s for s in sentences if MARKS.search(s)]


def number():
    k = random.random()
    n = str(random.randrange(10 ** random.randint(1, 8)))
    if k < .25:
        return f'{random.randint(1700, 2030)}-يىلى'
    if k < .4:
        return f"{random.randint(1, 31)}-{random.choice(['كۈنى', 'ئاي', 'بەت', 'قىسىم', 'باب'])}"
    if k < .5:
        return f'{random.randrange(999)}.{random.randrange(99)}'
    if k < .58:
        return f'{random.randint(0, 23)}:{random.randint(0, 59):02}'
    return f'({n})' if k < .68 else n


def plain():
    words = random.choice(sentences).split()
    at = random.randrange(len(words))
    return ' '.join(words[at:at + random.randint(1 if random.random() < .12 else 3, 10)])


def with_marks():
    """Numbers, brackets and quotes, which ordinary sentences have too few of."""
    if random.random() < .45:
        words = random.choice(marked).split()
        at = max(0, random.choice([i for i, w in enumerate(words) if MARKS.search(w)]) - random.randint(0, 4))
        return ' '.join(words[at:at + random.randint(3, 9)])
    words = plain().split()[:7]
    for _ in range(random.randint(1, 3)):
        words.insert(random.randint(0, len(words)), number())
    if random.random() < .45:
        first = random.randrange(len(words))
        last = random.randint(first, len(words) - 1)
        opening, closing = random.choice([('«', '»'), ('«', '»'), ('(', ')')])
        words[first] = opening + words[first]
        words[last] += closing
    if random.random() < .4:
        words[-1] += random.choice('.؟!؛:،')
    return ' '.join(words)


rows = []
for fonts, count in ((TEXT, per_font), (KUFI, per_font * 3 // 2)):
    for font in fonts:
        path = f'{folder}/{font}.ttf'
        if not os.path.exists(path):
            print('not found:', font)
            continue
        cmap = TTFont(path).getBestCmap()
        made = 0
        while made < count * 4 // 3:
            text = with_marks() if made >= count else plain()
            if not 4 <= len(text) <= 85 or any(ord(c) not in cmap and (c.isalpha() or made >= count) and c != ' ' for c in text):
                continue
            rows.append(dict(id=f'{len(rows):05}', font=font, text=text,
                             size=random.choice([18, 20, 22, 24, 28, 32, 40, 52]),
                             deg=random.choice(['clean', 'clean', 'blur', 'noise', 'jpeg', 'scan', 'tilt'])))
            made += 1
random.shuffle(rows)
json.dump(rows, open('work/plan.json', 'w'), ensure_ascii=False)
print(len(rows), 'lines')
