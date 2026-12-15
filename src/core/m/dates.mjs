// Dates of the format: a day of the proleptic Gregorian calendar from 0001-01-01 to 9999-12-31, written `YYYY-MM-DD`
// in ASCII digits. A day is handled as its number counted from 1970-01-01, a bigint, so that every comparison and
// every step of a range column is exact and of one type with the numbers of a range column.

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DUE = /^(.{10})(?: [\s\S]+)?$/;
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * @param {number} year
 * @returns {boolean}
 */
const isLeap = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/**
 * The day number of a civil date: the algorithm days_from_civil of H. Hinnant, on whole numbers.
 * @param {number} year
 * @param {number} month 1 to 12
 * @param {number} day
 * @returns {bigint}
 */
function daysFromCivil(year, month, day) {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return BigInt(era * 146097 + dayOfEra - 719468);
}

/** The first and the last day of the format, as day numbers. */
export const FIRST_DAY = daysFromCivil(1, 1, 1);
export const LAST_DAY = daysFromCivil(9999, 12, 31);

/**
 * A date of the format as its day number, or null for any other text (the row of `Due:` in the grammar of each value).
 * @param {string} text
 * @returns {bigint | null}
 */
export function parseDate(text) {
  const m = DATE.exec(text);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;
  const length = month === 2 && isLeap(year) ? 29 : MONTH_LENGTHS[month - 1];
  return day > length ? null : daysFromCivil(year, month, day);
}

/**
 * The text `YYYY-MM-DD` of a day number of the format (the inverse of parseDate on its days).
 * @param {bigint} dayNumber
 * @returns {string}
 */
export function civilFromDays(dayNumber) {
  const shifted = Number(dayNumber) + 719468;
  const era = Math.floor(shifted / 146097);
  const dayOfEra = shifted - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
  );
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const mp = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Whether a value passes the grammar of `Due:`: a date, then optionally one space and at least one character of any
 * kind (so two spaces before the words pass: the second is the first character of the words).
 * @param {string} value
 * @returns {boolean}
 */
export function dueValue(value) {
  const m = DUE.exec(value);
  return m !== null && parseDate(m[1]) !== null;
}
