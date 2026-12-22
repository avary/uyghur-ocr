/**
 * What runs from left to right inside a Uyghur line: numbers, Latin words, and
 * figures that belong together.
 *
 * Unicode's rules for mixed text, which browsers and Word follow, turn the two
 * halves of "0991-2555513" round behind a Uyghur word: the page then shows
 * 2555513-0991. Printers mostly do not let that happen. Which of the two a page
 * has cannot be seen, but it can be told from what the figures mean: the area
 * code comes first, years and hours rise, and a unit follows its number.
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

/** Figures that belong together, running from left to right on the page. */
const GROUPS = [
  ADDRESS,
  // Telephone numbers: +86 138 9991 2345, (0991) 255-5513, 0991-2555513, 138-9991-2345, 400-123-4567
  '\\+(?=(?:[ -]?[0-9]){7,15}(?![0-9]))[0-9]+(?:[ -][0-9]{2,8})*',
  '\\)0[0-9]{2,3}\\([ -]?[0-9]{3,8}(?:-[0-9]{3,4})?(?![0-9])',
  '0[0-9]{2,3}-(?:[0-9]{6,8}|[0-9]{3,4}-[0-9]{4})(?![0-9-])',
  '(?:1[3-9][0-9][ -][0-9]{4}[ -][0-9]{4}|[48]00-[0-9]{3,4}-[0-9]{3,4})(?![0-9-])',
  // 2026-12-22
  `${YEAR}-[01]?[0-9]-[0-3]?[0-9](?![0-9-])`,
  // 5 + 3 = 8
  `${AMOUNT}(?: ?[-+×÷*/:] ?${AMOUNT})+ ?= ?(?:${AMOUNT}|[?؟])`,
  // 120 km/h, 20°C, 20 × 30 cm; "5km" is a Latin word with its figures
  `[-±]?${AMOUNT}(?: (?=${UNIT})| ?(?=°)|(?: ?× ?${AMOUNT})+ ?)${UNIT}`,
  // № 5, § 12
  '[№§] ?[0-9]+(?:[./-][0-9]+)*',
].join('|');

/** 1990-1995, 9:00-18:00 */
const SPAN = `(?:${YEAR} ?[-—] ?${YEAR}|${HOUR} ?[-—] ?${HOUR})(?![0-9-]|[.,:/][0-9])`;
const ENDS = /^([0-9:]+) ?[-—] ?([0-9:]+)$/;
const asNumber = (figures) => Number(figures.replace(':', ''));

/** Does a span rise from left to right? Then it was not turned round. */
export function isRising(span) {
  const [, first, second] = ENDS.exec(span) ?? [];
  return asNumber(first ?? '0') < asNumber(second ?? '0');
}

/** A unit with its number behind it has been turned round: "km/h 120" is 120 km/h. GB 2312 is a standard. */
const TURNED_UNIT = `(?:(?!GB [0-9]{4})${UNIT}(?= [-±]?[0-9])|°[CF](?=[-±]?[0-9]))`;
/** Where the degrees are two characters and not one (℃), these have been turned, too. */
const TURNED_DEGREES = '[CF]°(?= ?[-±]?[0-9])';
export const ONLY_A_MEASURE = new RegExp(`^(?:${TURNED_UNIT}|${TURNED_DEGREES}) ?[-±]?${AMOUNT}(?: ?× ?${AMOUNT})*[-±]?$`);

/** Everything that runs from left to right. The name of a match says what it is. */
export const RUNS = new RegExp(
  `(?<group>${GROUPS})|(?<span>${SPAN})|(?<unit>${TURNED_UNIT})|(?<degrees>${TURNED_DEGREES})|(?<latin>${LATIN})|(?<number>${NUMBER})`, 'g');
const PLAIN = new RegExp(`^(?:${LATIN}|${NUMBER})$`);

/** Figures that Unicode would have turned round, and that stand on the page as they are typed. */
export const isStraight = ({ 0: text, groups }) =>
  Boolean(groups.group || (groups.span && isRising(text))) && !PLAIN.test(text);

/**
 * Some typefaces leave so much white on one side of a point or a comma that it looks
 * like a space: "1, 250", "9: 30", "www. example. com" or, on the other side, "1 ,250",
 * which read from right to left would be "250, 1". Behind the hyphen of "1996- يىلى"
 * there may be a real one: many people type it.
 */
const NUMBER_WITH_GAPS = new RegExp(
  `(?<other>${TURNED_UNIT}|${TURNED_DEGREES}|${LATIN})|[0-9]+(?:(?:[.,:/-] ?| [.,:/])[0-9]+)+`, 'g');
const ADDRESS_WITH_GAPS = new RegExp(
  `(?:www|https?://[${LETTER}0-9-]+|[${LETTER}0-9._-]+@[${LETTER}0-9-]+)(?:\\.(?:[${LETTER}0-9]| [a-z])[${LETTER}0-9/?=&%#~_+-]*)+`, 'g');

/** Is the number not over at this mark, although there is white beside it? */
function goesOn(mark, before, after, { isAlone, isFirst, numbers }) {
  if (mark.includes(',')) return before.length < 4 && after.length === 3;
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
  for (const { 0: run, index, groups } of text.matchAll(NUMBER_WITH_GAPS)) {
    if (groups.other || !run.includes(' ')) continue;
    const parts = run.split(/( ?[.,:/-] ?)/);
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
