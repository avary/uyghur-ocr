"""Telephone numbers, addresses, prices, sums and codes.

Letters, forms, adverts and school books are full of them, an encyclopedia is
not. A reader that never sees "@" or "=" forgets what they look like, and takes
the commas in 1,250,000 for the ends of words.
"""
import re

from order import LATIN_LINE

MONTHS = 'يانۋار فېۋرال مارت ئاپرېل ماي ئىيۇن ئىيۇل ئاۋغۇست سېنتەبىر ئۆكتەبىر نويابىر دېكابىر'.split()
ENDINGS = 'com com com cn org net edu.cn gov.cn com.cn com.tr de kz info'.split()
UNITS = 'km m cm mm km/h m/s kg kg g mg t L ml °C °C V W kW A mA Hz MHz GHz GB MB TB m² km² m³ cm³'.split()
CURRENCIES = ' يۈەن| يۈەن| سوم| لىرا| دوللار| تەڭگە| يۈەن/ئاي'.split('|')

CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩'
BULLETS = '●●■◆★▪►○◇□••'

# The Latin alphabet for Uyghur.
LETTERS = dict(zip('ابپتجخدرزسفقكگلمنھوۇۆۈۋېىيە', 'abptjxdrzsfqkglmnhouöüwëiye'), چ='ch', ژ='zh', ش='sh', غ='gh', ڭ='ng')


def in_latin(word):
    """A Uyghur word in Latin letters: قەشقەر → qeshqer, سائەت → sa'et."""
    word = re.sub("^ئ", '', re.sub('(?<=.)ئ', "'", word))
    return ''.join(LETTERS.get(c, c) for c in word)


def everyday(r, name):
    """One of them. `name` makes a Latin word."""
    return r.choice((date, clock, phone, phone, phone, mail, mail, web, money, percent, measure, measure,
                     formula, formula, formula, code, listed, form, foreign))(r, name)


def straight(r, text):
    """Unicode's rules turn the groups of 0991-2555513 round behind a Uyghur word. Many printers do not let them."""
    return LATIN_LINE.format(text) if r.random() < .4 else text


def filled(r, pattern):
    """The pattern with a figure for every # and a capital for every ^."""
    return re.sub('[#^]', lambda m: r.choice('0123456789' if m[0] == '#' else 'ABCDEFGHJKLMNPRSTUVWXYZ'), pattern)


def number(r):
    k = r.random()
    if k < .3:
        return str(r.randint(1, 9999))
    if k < .6:
        return f'{r.randint(1000, 10 ** r.randint(4, 8)):,}'
    return f'{r.uniform(0, 10 ** r.randint(1, 3)):.{r.randint(1, 2)}f}'.replace('.', ',' if k < .65 else '.')


def date(r, name):
    year, month, day = r.randint(1900, 2035), r.randint(1, 12), r.randint(1, 28)
    mark = r.choice('../-')
    return r.choice((
        straight(r, f'{year}{mark}{month:02}{mark}{day:02}'), straight(r, f'{year}{mark}{month}{mark}{day}'),
        straight(r, f'{day:02}{mark}{month:02}{mark}{year}'), f'{year}/{month:02}',
        f'{year}-يىلى {day}-{r.choice(MONTHS)}', f'{year}-يىل {month}-ئاينىڭ {day}-كۈنى', f'{month}-ئاينىڭ {day}-كۈنى',
        straight(r, f'{year}-{year + r.randint(1, 30)}') + '-يىللار', '(' + straight(r, f'{year}–{year + r.randint(1, 80)}') + ')'))


def clock(r, name):
    one, two = (f'{hour:{r.choice(("", "02"))}}:{r.randint(0, 59):02}' for hour in sorted(r.sample(range(24), 2)))
    return r.choice((one, f'سائەت {one}', f'سائەت {one}', f'{one} – {two}', f'{one}-{two}', f'{one} دىن {two} غىچە', f'{one}:{r.randint(0, 59):02}'))


def phone(r, name):
    label = r.choice(('تېلېفون: ', 'تېلېفون: ', 'تېل: ', 'قول تېلېفون: ', 'فاكس: ', 'ئالاقە تېلېفونى: ', 'Tel: ', ''))
    return label + straight(r, filled(r, r.choice((
        '09##-#######', '09##-#######', '1##########', '1##########', '1## #### ####', '1##-####-####', '(0###) ###-####',
        '+86 1## #### ####', '+86-9##-#######', '+90 5## ### ## ##', '+7 7## ### ## ##', '400-###-####', '###-####', '1##'))))


def host(r, name):
    return (re.sub(r'[^a-z0-9]', '', name(r).lower()) or 'site') + r.choice(('', '', str(r.randint(1, 365)), '-' + r.choice('abcxyz'))) + '.' + r.choice(ENDINGS)


def mail(r, name):
    user = re.sub(r'[^a-z0-9]+', r.choice('._-'), name(r).lower()).strip('._-') or 'info'
    user += r.choice(('', '', str(r.randint(1, 2030)), r.choice('._') + r.choice('abkmnstxyz') + str(r.randint(1, 99))))
    return r.choice(('ئېلخەت: ', 'ئېلخەت: ', 'ئېلخەت ئادرېسى: ', 'E-mail: ', 'Email: ', '')) + straight(r, f'{user}@{host(r, name)}')


def web(r, name):
    path = r.choice(('', '', '', '/', f'/{r.choice(("ug", "news", "index.html", "2020", "p"))}', f'/?id={r.randint(1, 999)}'))
    return r.choice(('تور بېكەت: ', 'تور ئادرېسى: ', '')) + straight(
        r, r.choice(('www.', 'www.', 'http://', 'https://', 'https://www.', '')) + host(r, name) + path)


def money(r, name):
    return number(r) + r.choice(CURRENCIES) if r.random() < .7 else straight(r, r.choice(('¥', '¥ ', '$', '€')) + number(r))


def percent(r, name):
    return '%' + number(r) if r.random() < .5 else straight(r, number(r) + '%')


def measure(r, name):
    unit = r.choice(UNITS)
    if r.random() < .2:
        return straight(r, f'{r.randint(1, 300)} × {r.randint(1, 300)} {r.choice(("mm", "cm", "m"))}')
    if unit == '°C' and r.random() < .6:
        return r.choice(('', '', '-')) + number(r) + '℃' if r.random() < .6 else straight(r, f'-{r.randint(1, 40)} °C')
    return straight(r, number(r) + r.choice((' ', ' ', '')) + unit)


def formula(r, name):
    a, b = r.randint(1, r.choice((10, 99, 999))), r.randint(1, r.choice((10, 99)))
    x, y, z = r.sample('abcdhkmnpstvxyzABCEFIPRSUV', 3)
    text = r.choice((
        f'{a} + {b} = {a + b}', f'{a + b} - {b} = {a}', f'{a} × {b} = {a * b}', f'{a * b} ÷ {b} = {a}', f'{a} + {b} = ?',
        f'{x} = {a}{y} + {b}', f'{x} = {y} × {z}', f'{x} = {y} / {z}', f'{x} + {y} = {z}', f'{x}² + {y}² = {z}²', f'{a}{x} - {b} = 0',
        f'{x} > {a}', f'{x} < {b}', f'{b} < {x} < {a + b}', f'({a} + {b}) × {x}', f'{x} = ±{a}', f'{a} > {b}', f'{b} < {a + b}', f'{a}:{b} = {x}:{y}',
        f'{x} ≤ {a}', f'{x} ≥ {b}', f'{x} ≠ {y}', f'√{b * b} = {b}', f'{a}.{b} ≈ {a}', 'π ≈ 3.14', f'{x} = πr²'))
    return straight(r, text.replace(' ', '') if r.random() < .25 else text)


def code(r, name):
    return straight(r, filled(r, r.choice((
        'ISBN 978-7-228-#####-#', 'ISBN 7-5371-####-#', 'CN 65-10##/^', 'GB/T ####-20##', '^-####', '^##', '^^-20##-0##', '#^', '^#', '№ ####', '№ ##', '№##',
        'QQ: #########', f'WeChat: {name(r).lower()}_##', '§ #', '§ ##', '#.#.#', '#.#', 'v#.#', '6501021975########', '6531##19######00##', '#######', '*####'))))


def listed(r, name):
    k = r.randint(1, 30)
    return r.choice((f'{k})', f'({k})', f'{k}.', f'[{k}]', f'- {k} -', f'{k}/{k + r.randint(1, 200)}', f'{r.choice(("ئا", "ئە", "ب", "پ", "ت"))})',
                     f'{r.choice("abcdABCD")})', f'{r.choice("ABCD")}.', f'{r.choice("I II III IV V VI IX X XII".split())}.', f'{k}~{k + r.randint(1, 20)}', '*', r.choice(BULLETS), r.choice(CIRCLED)))


def form(r, name):
    return r.choice((
        lambda: f'تۇغۇلغان ۋاقتى: {date(r, name)}', lambda: filled(r, 'كىملىك نومۇرى: 65####19########0#'), lambda: filled(r, 'پوچتا نومۇرى: 8#####'),
        lambda: f'سانى: {r.randint(1, 500)}', lambda: f'باھاسى: {money(r, name)}', lambda: f'جەمئىي: {money(r, name)}', lambda: f'نومۇرى: {code(r, name)}',
        lambda: f'{r.randint(1, 400)}-نومۇر', lambda: f'{r.randint(1, 60)}-بىنا {r.randint(1, 8)}-ئىشىك {r.randint(101, 2404)}-ئۆي', lambda: f'ۋاقتى: {clock(r, name)}'))()


def foreign(r, name):
    return r.choice(('{}', '{}', '({})', '«{}»', '{} ۋە {}', '{} {}', '{} ({})', '{}®', '© {}', f'© {r.randint(1980, 2030)} {{}}')).format(name(r), name(r))
