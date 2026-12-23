import { describe, expect, it } from 'vitest';
import { lettersSeen, toReadingOrder, toWords } from '../decode';

const classes = ['', 'ا', 'ب', ' ', 'ت'];

/** Scores in which the given class wins each step. */
function scores(best, sure = 0.9) {
  const out = new Float32Array(best.length * classes.length).fill((1 - sure) / (classes.length - 1));
  best.forEach((c, step) => { out[step * classes.length + c] = sure; });
  return out;
}

/** What stands on the page, left to right → what is read. */
const read = (page) => toReadingOrder([...page].map((text) => ({ text }))).map((l) => l.text).join('');

describe('lettersSeen', () => {
  it('joins repeats and drops the empty class', () => {
    const letters = lettersSeen(scores([0, 1, 1, 0, 2, 3, 3, 4]), 8, classes);
    expect(letters.map((l) => l.text).join('')).toBe('اب ت');
    expect(letters[0]).toMatchObject({ from: 1, to: 2 });
    expect(letters[0].confidence).toBeCloseTo(0.9);
  });

  it('keeps a doubled letter when something stands between', () => {
    expect(lettersSeen(scores([1, 0, 1]), 3, classes)).toHaveLength(2);
    expect(lettersSeen(scores([1, 1]), 2, classes)).toHaveLength(1);
  });

  it('returns nothing for an empty line', () => {
    expect(lettersSeen(scores([0, 0, 0]), 3, classes)).toEqual([]);
  });
});

describe('toReadingOrder', () => {
  it('turns Uyghur round', () => {
    expect(read('مالاس')).toBe('سالام');
  });

  it('keeps numbers and Latin words as they stand', () => {
    expect(read('ىلىي-1958')).toBe('1958-يىلى');
    expect(read('رىب Windows 11 ىن')).toBe('نى Windows 11 بىر');
    expect(read('ەت 3:45')).toBe('3:45 تە');
    expect(read('نەۈي 1,250.50 ۇب')).toBe('بۇ 1,250.50 يۈەن');
  });

  it('keeps figures with the Latin letters they are written to', () => {
    expect(read('راب 5G')).toBe('5G بار');
    expect(read('رەۋ 1.5GB ۇئ')).toBe('ئۇ 1.5GB ۋەر');
    expect(read('ىس 120km/h ۇئ')).toBe('ئۇ 120km/h سى');
  });

  it('keeps a whole address, and a list of Latin words with Uyghur commas', () => {
    expect(read('اد www.idirak.com/ocr?a=1&b=2')).toBe('www.idirak.com/ocr?a=1&b=2 دا');
    expect(read('ەۋ Apple، Google، Intel')).toBe('Apple، Google، Intel ۋە');
    // Here the comma stands before the number: that part runs from right to left.
    expect(read('ڭىن NASA ،2019')).toBe('2019، NASA نىڭ');
  });

  it('keeps brackets with the Latin words before them, and turns them the right way', () => {
    // The reader names a bracket as in Uyghur text, whatever stands in it.
    expect(read('ڭىن BBC )British Broadcasting(')).toBe('BBC (British Broadcasting) نىڭ');
    expect(read('ىن Windows 11 )64-bit( ۇئ')).toBe('ئۇ Windows 11 (64-bit) نى');
    expect(read('اد )NASA( ۇئ')).toBe('ئۇ (NASA) دا');
    expect(read('ىتىزېگ »Huffington Post«')).toBe('«Huffington Post» گېزىتى');
  });

  it('reads a line without a Uyghur letter from left to right', () => {
    expect(read('A line of English )with an aside(.')).toBe('A line of English (with an aside).');
    // ... but not the end of a Uyghur sentence, with its full stop on the left.
    expect(read('.Minecraft')).toBe('Minecraft.');
  });

  it('reads a range or a percentage at the start of a line from left to right', () => {
    expect(read('ادىللىي 1958-1960')).toBe('1958-1960 يىللىدا');
    expect(read('25%')).toBe('25%');
  });

  it('sees that a range was turned by a letter on the line above', () => {
    expect(read('ڭىن )2003-1935')).toBe('1935-2003) نىڭ');
    expect(read('ۇدىتاۋۇلوب %9-8')).toBe('8-9% بولۇۋاتىدۇ');
    expect(read('ىرىمون 5551-123')).toBe('123-5551 نومىرى');
    // In rising order already: as it stands.
    expect(read('ۇدىتاۋۇلوب 8-9')).toBe('8-9 بولۇۋاتىدۇ');
  });

  it('puts a percent sign inside the text after its number', () => {
    // Between Uyghur words the sign stands to the left of the number.
    expect(read('ەۋ %25 مالاس')).toBe('سالام 25% ۋە');
  });

  describe('figures that belong together', () => {
    // On some pages Unicode's rules have turned them round, on others the printer has not let them.
    const MARK = '\u200e';
    /** Both pages say the same; the second one needs a mark to stay as it is wherever the text is shown. */
    const bothRead = (turned, straight, text) => {
      expect(read(`ىن ${turned} ۇئ`)).toBe(`ئۇ ${text} نى`);
      expect(read(`ىن ${straight} ۇئ`)).toBe(`ئۇ ${MARK}${text} نى`);
    };

    it('begins a telephone number with its area code', () => {
      bothRead('2555513-0991', '0991-2555513', '0991-2555513');
      bothRead('5513-255-0991', '0991-255-5513', '0991-255-5513');
      bothRead('2345-9991-138', '138-9991-2345', '138-9991-2345');
      bothRead('2345 9991 138 86+', '+86 138 9991 2345', '+86 138 9991 2345');
      bothRead('5513-255 )0991(', ')0991( 255-5513', '(0991) 255-5513');
      // At the start of a line a mark would turn the whole paragraph.
      expect(read('رۇمون 2555513-0991')).toBe('0991-2555513 نومۇر');
      expect(read('رۇمون +86 138 9991 2345')).toBe('+86 138 9991 2345 نومۇر');
    });

    it('lets years, days and hours rise', () => {
      bothRead('1995-1990', '1990-1995', '1990-1995');
      bothRead('22-12-2026', '2026-12-22', '2026-12-22');
      bothRead('18:00-9:30', '9:30-18:00', '9:30-18:00');
      bothRead('18:00 — 9:30', '9:30 — 18:00', '9:30 — 18:00');
      // The second year may be a short one, and a month stands behind its year.
      bothRead('85-1884', '1884-85', '1884-85');
      bothRead('9-2018', '2018-9', '2018-9');
      bothRead(')87-581(', ')581-87(', '(581-87)');
      // Before our era they fall.
      const era = [...'مىلادىدىن بۇرۇنقى'].reverse().join('');
      expect(read(`ىن 1046-1600 ${era}`)).toBe('مىلادىدىن بۇرۇنقى 1600-1046 نى');
      expect(read(`ىن 1600-1046 ${era}`)).toBe(`مىلادىدىن بۇرۇنقى ${MARK}1600-1046 نى`);
    });

    it('lets other numbers rise as well', () => {
      bothRead('3-2', '2-3', '2-3');
      bothRead('5,000-1', '1-5,000', '1-5,000');
      bothRead('37.2-36.5', '36.5-37.2', '36.5-37.2');
      bothRead('2000-50', '50-2000', '50-2000');
      bothRead('7173-586', '586-7173', '586-7173');
      expect(read(`${[...'قېتىم'].reverse().join('')} 5-3`)).toBe('3-5 قېتىم');
      // More than two are no range, and a dash between spaces is an empty cell in a table.
      expect(read('ىن 302-1-5 ۇئ')).toBe('ئۇ 5-1-302 نى');
      expect(read('ىن 5 - 10 ۇئ')).toBe('ئۇ 10 - 5 نى');
    });

    it('leaves the number of a picture as it is', () => {
      const picture = [...'رەسىم'].reverse().join('');
      // The second picture of the third chapter: at the start of a line nothing has turned it, behind a word a letter has.
      expect(read(`${picture}-3-2`)).toBe('3-2-رەسىم');
      expect(read(`${picture}-2-3 ۇئ`)).toBe('ئۇ 3-2-رەسىم');
    });

    it('puts the sign of the money first', () => {
      bothRead('12.50¥', '¥12.50', '¥12.50');
      bothRead('1,200 $', '$ 1,200', '$ 1,200');
      expect(read('37.50¥ 12.50¥ 3')).toBe('3 ¥12.50 ¥37.50');
      expect(read('ىن kg — 32 5 ۇئ')).toBe('ئۇ 5 kg — 32 نى');
      expect(read('ىن cm — 3,650 300 × 200 ۇئ')).toBe('ئۇ 200 × 300 cm — 3,650 نى');
      expect(read('ىن ¥37.50 ¥12.50 3 ۇئ')).toBe(`ئۇ 3 ${MARK}¥12.50 ${MARK}¥37.50 نى`);
    });

    it('puts the year of a book before its owner', () => {
      bothRead('Uyghur Soft 2021 ©', '© 2021 Uyghur Soft', '© 2021 Uyghur Soft');
      expect(read(`${[...'نەشرىيات'].reverse().join('')} 2021 ©`)).toBe('© 2021 نەشرىيات');
      expect(read('Uyghur Soft 2021 ©')).toBe('© 2021 Uyghur Soft');
      expect(read('© 2021 Uyghur Soft')).toBe('© 2021 Uyghur Soft');
    });

    it('tells signs apart that look alike', () => {
      expect(read('ىن mm 45 x 35 ۇئ')).toBe('ئۇ 35 × 45 mm نى');
      expect(read('ىن 35 x 45 mm ۇئ')).toBe(`ئۇ ${MARK}35 × 45 mm نى`);
      expect(read('ىن C• 100 ۇئ')).toBe('ئۇ 100 °C نى');
      expect(read('ىن 1o0 •c ۇئ')).toBe(`ئۇ ${MARK}100 °C نى`);
      expect(read('ىن i0S 15 ۇئ')).toBe('ئۇ iOS 15 نى');
      expect(read('240 + 3 = 80')).toBe('240 ÷ 3 = 80');
      expect(read('ىن 7 = 8 + 56 ۇئ')).toBe('ئۇ 56 ÷ 8 = 7 نى');
      expect(read('Uyghur Soft 2021 ①')).toBe('© 2021 Uyghur Soft');
      expect(read('ىن Cm 6 ۇئ')).toBe('ئۇ 6 cm نى');
      expect(read('ىن C” 100 ۇئ')).toBe('ئۇ 100 °C نى');
      expect(read('ىن v 22o ۇئ')).toBe('ئۇ 220 V نى');
      expect(read('ىن 220 v ۇئ')).toBe(`ئۇ ${MARK}220 V نى`);
      expect(read('ىن km/h 8o ۇئ')).toBe('ئۇ 80 km/h نى');
      expect(read('1P: 192.168.0.1')).toBe('IP: 192.168.0.1');
      expect(read('ىن UkIJ ۇئ')).toBe('ئۇ UKIJ نى');
      expect(read('DOCx McDonald WiFi')).toBe('DOCX McDonald WiFi');
      expect(read('ىن 6 Cm ۇئ')).toBe(`ئۇ ${MARK}6 cm نى`);
      expect(read('ىن 25 ”C ۇئ')).toBe(`ئۇ ${MARK}25 °C نى`);
      expect(read('ىن mi 5 ۇئ')).toBe('ئۇ 5 ml نى');
      expect(read('a run of 26 mi')).toBe('a run of 26 mi');
      expect(read('ىن CtrI+C ۇئ')).toBe('ئۇ Ctrl+C نى');
      expect(read('SiIk LinkedIn openItem YEzIsI')).toBe('Silk LinkedIn openItem YEzIsI');
      expect(read('www.altun،example.com :روت')).toBe('تور: www.altun.example.com');
      // Codes and variables stay as they are.
      expect(read('ىن aB3x0_K ۇئ')).toBe('ئۇ aB3x0_K نى');
      expect(read('5x + 3 = 0')).toBe('5x + 3 = 0');
    });

    it('puts a unit behind its number', () => {
      bothRead('km/h 120', '120 km/h', '120 km/h');
      bothRead('kg 62.5', '62.5 kg', '62.5 kg');
      bothRead('C° 20', '20 °C', '20 °C');
      bothRead('°C20', '20°C', '20°C');
      bothRead('cm 30 × 20', '20 × 30 cm', '20 × 30 cm');
      expect(read('kg 75')).toBe('75 kg');
      // These are names: the number belongs behind them.
      expect(read('ىن GB 2312 ۇئ')).toBe('ئۇ GB 2312 نى');
      expect(read('ىن Windows 11 ۇئ')).toBe('ئۇ Windows 11 نى');
    });

    it('gives sums back as they are said', () => {
      bothRead('8 = 3 + 5', '5 + 3 = 8', '5 + 3 = 8');
      bothRead('48 = 4 × 12', '12 × 4 = 48', '12 × 4 = 48');
      bothRead('5=5-10', '10-5=5', '10-5=5');
      bothRead('36 = 3 × )7 + 5(', ')5 + 7( × 3 = 36', '(5 + 7) × 3 = 36');
      bothRead('9 = 81√', '√81 = 9', '√81 = 9');
      expect(read('ىن x = 5y - 3 ۇئ')).toBe('ئۇ x = 5y - 3 نى');
      // The reader names this sign, too, as it stands in Uyghur text.
      expect(read('ىن x < 5 ۇئ')).toBe('ئۇ x > 5 نى');
    });

    it('keeps a sign with its number, and the slash with its address', () => {
      bothRead('12 №', '№ 12', '№ 12');
      bothRead('/www.idirak.com', 'www.idirak.com/', 'www.idirak.com/');
    });
  });

  describe('a line in Latin letters that is an item of a Uyghur list', () => {
    it('begins with its number, which stands at the right end', () => {
      expect(read('Harlow, J. )2011(. Craft Words. London: Press, pp. .4')).toBe('4. Harlow, J. (2011). Craft Words. London: Press, pp.');
      expect(read('Photoshop .12')).toBe('12. Photoshop');
    });

    it('ends with the full stop, which stands at the left one', () => {
      expect(read('.Weidner, P. )1998(. Die Sprache. S. 201-219 .7')).toBe('7. Weidner, P. (1998). Die Sprache. S. 201-219.');
    });

    it('may be a measure', () => {
      expect(read('GHz 5 .3')).toBe('3. 5 GHz');
    });

    it('is no such item with a share, a year or the number of a figure', () => {
      expect(read('Chance of .05')).toBe('Chance of .05');
      expect(read('Harlow, J. London .2011')).toBe('Harlow, J. London .2011');
      expect(read('as shown in Fig .4')).toBe('as shown in Fig .4');
    });
  });

  describe('telephone numbers with white beside their hyphens', () => {
    const plain = (seen) => read(seen).replace(/\u200e/g, '');

    it('are one number', () => {
      expect(plain('400 -555 -0190 :نوفېلېت')).toBe('تېلېفون: 400-555-0190');
      expect(plain('400 - 555 -0190 :نوفېلېت')).toBe('تېلېفون: 400-555-0190');
      expect(plain('100-0000-2718 :نوفېلېت')).toBe('تېلېفون: 100-0000-2718');
    });

    it('are not two years, or a sum', () => {
      expect(plain('ىلىي-2017 -2016')).toBe('2016- 2017-يىلى');
      expect(plain('250 - 100')).toContain(' - ');
    });
  });

  describe('typefaces that leave a wide gap beside a point or a comma', () => {
    /** The same words as they stand on the page. */
    const onPage = (text) => text.split(' ').reverse().map((word) => (/[\u0621-\u06d5]/.test(word) ? [...word].reverse().join('') : word)).join(' ');
    /** A Uyghur word, what stands on the page to the left of it, and another word. */
    const between = (figures) => read(`${onPage('يۈەن')} ${figures} ${onPage('باھاسى')}`);

    it('closes it inside a number', () => {
      expect(between('1, 250')).toBe('باھاسى 1,250 يۈەن');
      expect(between('1 ,250')).toBe('باھاسى 1,250 يۈەن');
      expect(between('150 ،000')).toBe('باھاسى 150،000 يۈەن');
      expect(between('12 ،500')).toBe('باھاسى 500، 12 يۈەن');
      expect(between('12 ,500 ,000')).toBe('باھاسى 12,500,000 يۈەن');
      expect(between('3 .5')).toBe('باھاسى 3.5 يۈەن');
      expect(read(`kg 3. 5 ${onPage('ئېغىرلىقى')}`)).toBe('ئېغىرلىقى 3.5 kg');
      expect(read('31 .82')).toBe('31.82');
      expect(read('9 :30')).toBe('9:30');
    });

    it('closes it in an address', () => {
      expect(read(`www. example. com/ab :${onPage('تور')}`)).toBe('تور: www.example.com/ab');
      expect(read('E-mail: ada@example. com')).toBe('E-mail: ada@example.com');
    });

    it('leaves a space where there is one', () => {
      expect(read(`${onPage('يىلى')} -1958`)).toBe('1958- يىلى');
      expect(read(`${onPage('يىللار')} -60 -50`)).toBe('50- 60- يىللار');
      expect(between('250 ,1')).toBe('باھاسى 1, 250 يۈەن');
      expect(between('2024 ,350')).toBe('باھاسى 350, 2024 يۈەن');
      expect(between('8 .9 .2011')).toBe('باھاسى 2011. 9. 8 يۈەن');
      expect(read(`${onPage('دانە')} 15 .2`)).toBe('2. 15 دانە');
      expect(between('Vol. 12, 345-350')).toBe('باھاسى Vol. 12, 345-350 يۈەن');
      expect(read('1. 2019 was a year')).toBe('1. 2019 was a year');
      expect(read('see www.example.com. It is')).toBe('see www.example.com. It is');
    });
  });

  it('knows Latin letters with marks', () => {
    expect(read('ىن Ürümchi shehiri ۇئ')).toBe('ئۇ Ürümchi shehiri نى');
  });

  it('copes with nothing and with numbers alone', () => {
    expect(read('')).toBe('');
    expect(read('2026')).toBe('2026');
  });
});

describe('toWords', () => {
  const letter = (text, from, confidence = 1) => ({ text, from, to: from, confidence });

  it('splits at spaces and keeps where each word stands', () => {
    const words = toWords([letter('ئ', 9), letter('ا', 8), letter(' ', 7), letter('ب', 5), letter('ا', 4)]);
    expect(words.map((w) => w.text)).toEqual(['ئا', 'با']);
    expect(words[0]).toMatchObject({ from: 8, to: 9 });
    expect(words[1]).toMatchObject({ from: 4, to: 5 });
  });

  it('lets one unsure letter lower the confidence of the word', () => {
    const [word] = toWords([letter('ا', 3, 1), letter('ب', 2, 0.4), letter('ا', 1, 1)]);
    expect(word.confidence).toBeCloseTo((0.8 + 0.4) / 2);
  });

  it('ignores spaces at the ends and doubled spaces', () => {
    expect(toWords([letter(' ', 5), letter('ا', 4), letter(' ', 3), letter(' ', 2), letter('ب', 1), letter(' ', 0)])).toHaveLength(2);
  });
});
