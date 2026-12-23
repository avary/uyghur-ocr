/**
 * What runs from left to right inside a Uyghur line: numbers, Latin words, and
 * figures that belong together.
 *
 * Unicode's rules for mixed text, which browsers and Word follow, turn the two
 * halves of "0991-2555513" round behind a Uyghur word: the page then shows
 * 2555513-0991. Printers mostly do not let that happen. Which of the two a page
 * has cannot be seen, but it can be told from what the figures mean: the area
 * code comes first, "3-5 days" and "1990-1995" rise, and a unit follows its number.
 *
 * All patterns are for the letters as they stand on the page, from left to
 * right. A bracket is named after what it is in Uyghur text, whatever stands in
 * it: "(" is the one drawn like ")".
 */

const LETTER = 'A-Za-zÀ-ÖØ-öø-žπ';
const IS_LATIN = new RegExp(`[${LETTER}]`);
export const isLatin = (character) => IS_LATIN.test(character);
const AMOUNT = '[0-9]+(?:[.,][0-9]+)*';

/** A number with its separators. */
export const NUMBER = '[0-9]+(?:[.,:/،][0-9]+)*';

/** What may stand between two Latin words. A mark behind a space ends it: it
 * belongs to the word on its right, so there the line runs from right to left. */
export const BETWEEN = `(?:(?! [.,:;!?،])[${LETTER}0-9¹²³ .,:;!?،/_@&'"“”+=#%*°№€¥$×÷±~<>≤≥≠≈√—-])*`;
const MORE = `(?:${BETWEEN}[${LETTER}0-9¹²³])?`;

/** Latin words, with the figures in front ("5G") and the brackets behind that go with them. */
const LATIN = `(?:${NUMBER})?[${LETTER}]${MORE}(?::? ?[)\\]][${LETTER}0-9]${MORE}[(\\[]${MORE})*`;

/** The slash at the end of a web address is part of it. */
const ADDRESS = `(?:https?://|www\\.)[${LETTER}0-9./_?=&%#:~+-]*[${LETTER}0-9/]`;

const UNIT = '(?:km/h|m/s|(?:km|cm|mm|m)[²³23]?|nm|kg|mg|ml|mL|[kM]?W|[km]?V|mA|[kMG]?Hz|[KMGT]B|[kM]?Pa|°[CF]|[gtlLhs])'
  + `(?![${LETTER}0-9/])`;
const YEAR = '(?:1[1-9]|20)[0-9][0-9]';
const HOUR = '[0-2]?[0-9]:[0-5][0-9]';
const MONEY = '[¥$€£]';
const OPERATOR = '[-+×÷*/:]';
const TERM = `(?:\\)${AMOUNT}(?: ?${OPERATOR} ?${AMOUNT})+\\(|${AMOUNT})`;

/** Figures that belong together, running from left to right on the page. */
const GROUPS = [
  ADDRESS,
  // Telephone numbers: +86 138 9991 2345, (0991) 255-5513, 0991-2555513, 138-9991-2345, 400-123-4567
  '\\+(?=(?:[ -]?[0-9]){7,15}(?![0-9]))[0-9]+(?:[ -][0-9]{2,8})*',
  '\\)0[0-9]{2,3}\\([ -]?[0-9]{3,8}(?:-[0-9]{3,4})?(?![0-9])',
  '0[0-9]{2,3}-(?:[0-9]{6,8}|[0-9]{3,4}-[0-9]{4})(?![0-9-])',
  '(?:1[0-9]{2}[ -][0-9]{4}[ -][0-9]{4}|[48]00-[0-9]{3,4}-[0-9]{3,4})(?![0-9-])',
  // 2026-12-22
  `${YEAR}-[01]?[0-9]-[0-3]?[0-9](?![0-9-])`,
  // 978-7-5373-1234-5
  '97[89](?:-[0-9]+){2,4}(?![0-9-])',
  // 5 + 3 = 8, (5 + 7) × 3 = 36, √81 = 9
  `${TERM}(?: ?${OPERATOR} ?${TERM})+ ?= ?(?:${AMOUNT}|[?؟])`,
  `√ ?${AMOUNT}(?: ?= ?${AMOUNT})?`,
  // 120 km/h, 20°C, 20 × 30 cm; "5km" is a Latin word with its figures
  `[-±]?${AMOUNT}(?: (?=${UNIT})| ?(?=°)|(?: ?× ?${AMOUNT})+ ?)${UNIT}`,
  // № 5, § 12
  '[№§] ?[0-9]+(?:[./-][0-9]+)*',
  // (581-87): the years of a khan
  '\\)[5-9][0-9]{2}-[0-9]{2}\\(',
  // © 2021 Idirak
  `© ?(?:${YEAR}(?:[-—]${YEAR})? ?)?[${LETTER}]${MORE}`,
].join('|');

/**
 * 1990-1995, 9:00-18:00, 3-5, 1-5,000. With spaces and small numbers it may as well be
 * a row of a table, with a dash where there is nothing.
 */
const SPAN = `(?:${YEAR} ?[-—] ?${YEAR}|${HOUR} ?[-—] ?${HOUR}|${AMOUNT}(?:[-—~]${AMOUNT})+)(?![0-9-]|[.,:/،][0-9])`;
const ENDS = /^([0-9:.,]+) ?[-—~] ?([0-9:.,]+)$/;
const asNumber = (figures) => Number(figures.replace(/[:,]/g, ''));

/** 1884-85, 2018-9: a year with something short behind it. 2000 may as well be a price. */
const isYearFirst = (first, second) => /^(?:1[1-9]|20)(?!00)[0-9]{2}$/.test(first) && second.length < 3;

/**
 * Of two numbers with a dash between them the smaller one comes first. In 187,000 sentences
 * of Uyghur Wikipedia there are nine such pairs to one of the others, and most of those have
 * been typed the wrong way round so that a browser shows them right: "3-2 قېتىم", twice or
 * three times. Scores have a colon. Years before our era really do fall.
 * @param {string} span  as it stands on the page
 * @returns {number}  1: it rises from left to right, -1: it falls, 0: neither, or there are more than two
 */
export function riseOf(span) {
  const [, first, second] = ENDS.exec(span) ?? [];
  if (!first) return 0;
  if (isYearFirst(first, second)) return 1;
  if (isYearFirst(second, first)) return -1;
  return Math.sign(asNumber(second) - asNumber(first));
}

/** "Before our era", in reading order. */
export const BEFORE_OUR_ERA = /مىلاد[^ ]*دىن [^ ]*(?:بۇرۇن|ئىلگىر|ئاۋۋال)/;

/** Pictures and tables are numbered 3-2: the second one of the third chapter. The word, as it stands on the page. */
export const IS_NUMBERED = /(?:مىسەر|تەرۈس|لەۋدەج|لىكەش|لاسىم|قىشەم|ەمكۈنۆك) ?- ?$/;

/**
 * What Unicode has turned round piece by piece: 8 = 3 + 5, 50¥, (87-581), and the
 * degrees where they are two characters and not one (℃).
 */
const TURNED = [
  `${AMOUNT} ?= ?${TERM}(?: ?${OPERATOR} ?${TERM})+(?![0-9])`,
  `${AMOUNT} ?${MONEY}(?![0-9])`,
  '\\)[0-9]{2}-[5-9][0-9]{2}\\(',
].join('|');

/** A unit with its number behind it has been turned round: "km/h 120" is 120 km/h. GB 2312 is a standard. */
const TURNED_UNIT = `(?:(?!GB [0-9]{4})${UNIT}(?= [-±]?[0-9])|°[CF](?=[-±]?[0-9]))`;
const TURNED_DEGREES = '[CF]°(?= ?[-±]?[0-9])';
export const ONLY_A_MEASURE = new RegExp(`^(?:${TURNED_UNIT}|${TURNED_DEGREES}) ?[-±]?${AMOUNT}(?: ?× ?${AMOUNT})*[-±]?$`);

/** "5 kg — 32 yuan" in a list of prices: behind the unit Unicode goes on from left to right, "kg — 32 5". */
const UNIT_AND_PRICE = `${UNIT} ?[-—:] ?${AMOUNT}(?= ${AMOUNT})`;

/** A name behind its year: © 2021 Idirak, from right to left. */
const TURNED_OWNER = `[${LETTER}]${BETWEEN} ${YEAR} ?©`;
export const ONLY_AN_OWNER = new RegExp(`^${TURNED_OWNER}$`);

/** Everything that runs from left to right, or has been turned round. The name of a match says what it is. */
export const RUNS = new RegExp([
  `(?<turned>${TURNED}|${TURNED_DEGREES})`, `(?<group>${GROUPS}|${MONEY} ?${AMOUNT})`, `(?<span>${SPAN})`, `(?<unit>${TURNED_UNIT}|${UNIT_AND_PRICE})`,
  `(?<owner>${TURNED_OWNER})`, `(?<latin>${LATIN})`, `(?<number>${NUMBER})`,
].join('|'), 'g');
const PLAIN = new RegExp(`^(?:${LATIN}|${NUMBER})$`);

/** The pieces of a run that has been turned round. */
const PIECES = new RegExp(`${NUMBER}|.`, 'g');
export function piecesOf({ 0: text, groups }) {
  if (groups.owner) return text.match(/^(.*)( )([0-9]{4})( ?)(©)$/).slice(1).filter(Boolean);
  return groups.turned || groups.span ? text.match(PIECES) : [text];
}

/**
 * Figures that Unicode would have turned round, and that stand on the page as they are typed.
 * @param {RegExpMatchArray} run
 * @param {number} [rise]  -1 where the larger number comes first, 0 where nobody knows
 */
export const isStraight = ({ 0: text, groups }, rise = 1) =>
  Boolean(groups.group || (groups.span && rise && riseOf(text) === rise)) && !PLAIN.test(text);

/**
/** Of 240 + 3 = 80 only the sign can be wrong: 240 ÷ 3 is 80. On the page the sum may run from right to left. */
const WITH_A_PLUS = /([0-9]+)( ?)\+( ?)([0-9]+)( ?= ?)([0-9]+)|([0-9]+)( ?= ?)([0-9]+)( ?)\+( ?)([0-9]+)/g;
function mendSum(sum, ...parts) {
  const isTurned = parts[0] === undefined;
  const [divisor, first, result] = (isTurned ? [parts[8], parts[11], parts[6]] : [parts[3], parts[0], parts[5]]).map(Number);
  const isRight = first + divisor === result;
  return !isRight && divisor > 1 && first === divisor * result ? sum.replace('+', '÷') : sum;
}

const ZERO = (_, before, figures) => `${before}${figures}0`;
const LARGE = (_, before, letter) => before + letter.toUpperCase();
/** "mi" beside a number is a millilitre, unless there are other Latin words: then it may be a mile. */
const asLitres = (text) => (/[A-Za-z]{3}/.test(text) ? text
  : text.replace(/([0-9] ?)m[iI](?![A-Za-z])/g, '$1ml').replace(/(^|[^A-Za-z])m[iI](?= [0-9])/g, '$1ml'));

/**
 * Signs that look alike, told apart by what stands beside them. The text keeps its length.
 *   35 x 45  ×     C• 20, 20 •C  °     5 Cm  c     i0S  O     1o0, 8o  0     Idirak 2021 ①  ©
 *   220 v  V       1P: 192.168.0.1  I      240 + 3 = 80  ÷      UkIJ, DOCx  K, X
 *   5 mi   l       CtrI, SiIk  l           www.a،example.com  .
 */
export const mendSigns = (text) => asLitres(text)
  .replace(WITH_A_PLUS, mendSum)
  .replace(/([0-9] )[xX](?= [0-9])/g, '$1×')
  .replace(/(^|[^A-Za-z0-9])([0-9]+)[oO](?=[0-9]+(?![A-Za-z0-9])| (?:km|kg|cm|mm|m|g|V|W|v|w)(?![A-Za-z]))/g, ZERO)
  .replace(/((?:^|[^A-Za-z])(?:km\/h|kg|km|cm|mm|m|g|V|W|v|w) )([0-9]+)[oO](?![A-Za-z0-9])/g, ZERO)
  // A volt and a watt are named after people, and have large letters. "v = 80" is a speed.
  .replace(/([0-9] )([vw])(?![A-Za-z0-9]| ?=)/g, LARGE)
  .replace(/(^|[^A-Za-z0-9=] |[^A-Za-z0-9= ])([vw])(?= [0-9]+(?:[.,][0-9]+)?(?![0-9]| ?[=A-Za-z+×÷*/-]))/g, LARGE)
  .replace(/(^|[^A-Za-z0-9])1P(?=:? ?[0-9]{1,3}\.[0-9]{1,3}\.)/g, '$1IP')
  .replace(/([0-9] ?)C(?=m(?![A-Za-z]))|(^|[^A-Za-z])C(?=m[²³]? [0-9])/g, (_, number = '', before = '') => `${number}${before}c`)
  .replace(/(^|[^A-Za-z])[Cc]( ?)[•*°](?= ?[-±]?[0-9])/g, '$1C$2°')
  .replace(/(^|[^A-Za-z«»“”"])C[«»“”"'’](?= [-±]?[0-9]{1,4}(?![0-9]))/g, '$1C°')
  .replace(/([0-9] )[•*°][Cc](?![A-Za-z])/g, '$1°C')
  .replace(/([0-9])[•°][Cc](?![A-Za-z])/g, '$1°C')
  .replace(/([0-9] )[«»“”"'’]C(?![A-Za-z0-9])/g, '$1°C')
  .replace(/(^|[^A-Za-z0-9])([A-Za-z]+)0(?=[A-Za-z]+(?![A-Za-z0-9]))/g, '$1$2O')
  .replace(/([A-Z])k(?=[A-Z](?![a-z]))/g, '$1K')
  .replace(/([A-Z]{2})x(?![A-Za-z0-9])/g, '$1X')
  // Behind small letters it is no capital, but for names like LinkedIn and openItem.
  .replace(/(^|[^A-Za-z0-9])([A-Z]?[a-z]+)I(?![A-Zdmnst0-9])/g, '$1$2l')
  .replace(/((?:www|https?:\/\/)[A-Za-z0-9./-]*[A-Za-z0-9])،(?=[A-Za-z0-9])/g, '$1.')
  .replace(/([A-Za-z] (?:19|20)[0-9]{2} ?)①/g, '$1©')
  .replace(/①(?= ?(?:19|20)[0-9]{2} [A-Za-z])/g, '©');

/**
 * Some typefaces leave so much white on one side of a point or a comma that it looks
 * like a space: "1, 250", "9: 30", "www. example. com" or, on the other side, "1 ,250",
 * which read from right to left would be "250, 1". Behind the hyphen of "1996- يىلى"
 * there may be a real one: many people type it. With a Uyghur comma it is a number only
 * where nothing but 000 stands behind it: anything else may be a list.
 */
const NUMBER_WITH_GAPS = new RegExp(
  `(?<other>${TURNED_UNIT}|${TURNED_DEGREES}|${LATIN})|[0-9]+(?:(?:[.,:/-] ?| [.,:/])[0-9]+| ?، ?000(?![0-9]))+`, 'g');
const ADDRESS_WITH_GAPS = new RegExp(
  `(?:www|https?://[${LETTER}0-9-]+|[${LETTER}0-9._-]+@[${LETTER}0-9-]+)(?:\\.(?:[${LETTER}0-9]| [a-z])[${LETTER}0-9/?=&%#~_+-]*)+`, 'g');

/**
 * A telephone number with white beside its hyphens: "400 -555 -0190". Two numbers with a
 * space on both sides of the hyphen are left alone, and so are "2016- 2017-يىللار".
 */
const PHONE_WITH_GAPS = /[0-9]{3,}(?: ?- ?[0-9]{3,})+/g;
const isPhone = (run, before) => before !== '-' && (!/^[0-9]+ - [0-9]+$/.test(run));

/** Is the number not over at this mark, although there is white beside it? */
function goesOn(mark, before, after, { isAlone, isFirst, numbers }) {
  if (/[,،]/.test(mark)) return before.length < 4 && after.length === 3;
  if (mark.includes(':')) return before.length < 3 && /^[0-5][0-9]$/.test(after);
  if (mark !== ' .') return true;
  // At the start of a line "2. 15" is the second item. "2011. 9. 8" is a day, and stays as it is.
  const isDay = numbers[0].length < 4 && numbers[numbers.length - 1].length === 4;
  return (isAlone || !isFirst) && (before.length < 4 || numbers.length > 2) && !isDay;
}

/** Where in a line the spaces are that are none. In a line of English a number may well follow a full stop. */
export function falseSpaces(text, isEnglish) {
  const found = [];
  const add = (run, at) => { for (let i = 0; i < run.length; i++) if (run[i] === ' ') found.push(at + i); };
  for (const { 0: run, index } of text.matchAll(ADDRESS_WITH_GAPS)) add(run, index);
  if (isEnglish) return new Set(found);
  for (const { 0: run, index } of text.matchAll(PHONE_WITH_GAPS)) if (isPhone(run, text[index - 1])) add(run, index);
  for (const { 0: run, index, groups } of text.matchAll(NUMBER_WITH_GAPS)) {
    if (groups.other || !run.includes(' ')) continue;
    const parts = run.split(/( ?[.,،:/-] ?)/);
    const about = {
      isAlone: run.length === text.length, isFirst: index + run.length === text.length, numbers: parts.filter((_, i) => i % 2 === 0),
    };
    let at = index;
    parts.forEach((part, i) => {
      if (i % 2 && goesOn(part, parts[i - 1], parts[i + 1], about)) add(part, at);
      at += part.length;
    });
  }
  return new Set(found);
}

/** Does the line's right end, where reading begins, belong to a Latin word? */
export const LATIN_END = new RegExp(`[${LETTER}]${BETWEEN}$`);
