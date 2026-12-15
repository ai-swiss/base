// Pure helpers on text for the page: UTF-8 bytes and their order, a slug, and dates as YYYY-MM-DD.

/**
 * The order of two texts by their UTF-8 bytes, the order of the program.
 * @param {unknown} a
 * @param {unknown} b
 */
export function compareUtf8Bytes(a, b) {
  const sa = String(a);
  const sb = String(b);
  if (sa === sb) return 0;
  const ba = utf8Encode(sa);
  const bb = utf8Encode(sb);
  const len = Math.min(ba.length, bb.length);
  for (let i = 0; i < len; i++) {
    if (ba[i] !== bb[i]) return ba[i] - bb[i];
  }
  return ba.length - bb.length;
}

/** @param {string} str */
export function utf8Encode(str) {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(++i);
      const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(out);
}

/** @param {unknown} input */
export function slugifyText(input) {
  const s = String(input || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    // A run of other characters is one hyphen already: at most one stands at each end.
    .replace(/^-|-$/g, "");
  return s || "entry";
}

// A date as YYYY-MM-DD in the local time of the page.
/** @param {Date} d */
export function isoDateOf(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

// Today as YYYY-MM-DD in the local time of the page.
export function todayIsoDate() {
  return isoDateOf(new Date());
}

/**
 * The whole days from one YYYY-MM-DD date to another, 0 when either is missing or not a date.
 * @param {string | null | undefined} earlierIso
 * @param {string | null | undefined} referenceIso
 */
export function daysBetweenIso(earlierIso, referenceIso) {
  if (!earlierIso || !referenceIso) return 0;
  const a = Date.parse(earlierIso + "T00:00:00Z");
  const b = Date.parse(referenceIso + "T00:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.floor((b - a) / 86400000);
}
