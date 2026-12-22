"""1. Training sentences from Uyghur Wikipedia, leaving out the benchmark's articles.

python3 sentences.py ugwiki-latest-pages-articles.xml.bz2  ->  work/sentences.json
"""
import bz2
import html
import json
import random
import re
import sys
import unicodedata

allowed = {line.split(' ')[0] for line in open('work/ukij.lstm-unicharset', encoding='utf8').read().split('\n')[1:]} | {' '}
bench = set(open('../bench/corpus/ugwiki-heldout.txt', encoding='utf8').read().split('\n'))
UYGHUR = re.compile('[ابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيەئ]')


def strip(t):
    for _ in range(8):
        n = re.sub(r'\{\{[^{}]*\}\}', ' ', t)
        n = re.sub(r'\{\|[^{}]*?\|\}', ' ', n, flags=re.S)
        if n == t:
            break
        t = n
    t = re.sub(r'<!--.*?-->|<ref[^>]*/>|<ref.*?</ref>', ' ', t, flags=re.S)
    t = re.sub(r'<[^>]+>', ' ', t)
    t = re.sub(r'\[\[[^\]|]*:[^\]]*\]\]', ' ', t)
    t = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', t)
    t = re.sub(r"\[https?:[^\]]*\]|'{2,}", '', t)
    return re.sub(r'(?m)^[=*#:;|!].*$', '', t)


out = set()
dump = bz2.open(sys.argv[1], 'rt', encoding='utf8').read()
for page in dump.split('<page>')[1:]:
    if '<ns>0</ns>' not in page:
        continue
    if int(re.search(r'<id>(\d+)</id>', page)[1]) % 20 == 0:
        continue
    m = re.search(r'<text[^>]*>(.*?)</text>', page, re.S)
    if not m:
        continue
    for s in re.split(r'(?<=[.!؟?])\s+|\n+', strip(html.unescape(html.unescape(m[1])))):
        s = unicodedata.normalize('NFC', ' '.join(s.split())).replace('–', '-').replace('—', '-').replace('?', '؟')
        s = re.sub(r'\s+([.،؛؟!:])', r'\1', s)
        if 25 <= len(s) <= 400 and s not in bench and all(c in allowed for c in s) and len(UYGHUR.findall(s)) > .72 * len(s):
            out.add(s)
out = sorted(out)
random.seed(5)
random.shuffle(out)
json.dump(out, open('work/sentences.json', 'w'), ensure_ascii=False)
print(len(out), out[:3])
