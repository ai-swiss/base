// The one strict reader of JSON (X231, Part 1 I.4.1 JSON read): every JSON text that does not come from this call (a
// request, a file, a register, the answer of another program) is read by parseStrictJson, into objects with no
// prototype, refusing a key named twice, a nesting too deep, a lone surrogate and a text too large.

/** The deepest nesting of a JSON text the reader takes. */
const MAX_JSON_DEPTH = 64;
/** The longest JSON text the reader takes, in UTF-8 bytes (32 MiB). */
export const MAX_JSON_BYTES = 32 * 1024 * 1024;

/** Advance index past JSON whitespace (RFC 8259). @param {string} s @param {number} i */
function skipWs(s, i) {
  while (i < s.length) {
    const c = s.charCodeAt(i);
    if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) i++;
    else break;
  }
  return i;
}

/**
 * Read one JSON string literal starting at its opening quote, returning `[value, nextIndex]`; a string that decodes to
 * a lone surrogate is refused, since UTF-8 cannot write it and two readers would each give it another character.
 * @param {string} s @param {number} start @returns {[string, number]}
 */
function scanString(s, start) {
  let i = start + 1;
  while (i < s.length) {
    const c = s.charCodeAt(i);
    if (c === 0x22) {
      const value = JSON.parse(s.slice(start, i + 1));
      if (!value.isWellFormed()) throw new SyntaxError('lone surrogate in string');
      return [value, i + 1];
    }
    if (c === 0x5c) i += 2;
    else if (c < 0x20) throw new SyntaxError('control character in string');
    else i++;
  }
  throw new SyntaxError('unterminated string');
}

/** Read one JSON primitive (number, true, false, null) starting at `start`. @param {string} s @param {number} start @returns {[unknown, number]} */
function scanPrimitive(s, start) {
  let i = start;
  while (i < s.length && !' \t\r\n,]}'.includes(s[i])) i++;
  return [JSON.parse(s.slice(start, i)), i];
}

/**
 * Read one JSON text strictly, as Part 1 (I.4.1, JSON read) states it of every JSON text that does not come from this
 * call: RFC 8259, at most MAX_JSON_BYTES in UTF-8, no object that names a key twice (two keys that decode to one
 * string are one key), no value nested deeper than MAX_JSON_DEPTH levels, no string that holds a lone surrogate.
 * Objects have no prototype. Any other text throws a SyntaxError. Typed as JSON.parse is: the caller checks the shape.
 * @param {string} text
 * @returns {any}
 */
export function parseStrictJson(text) {
  if (typeof text !== 'string') throw new SyntaxError('no JSON text');
  if (text.length > MAX_JSON_BYTES || Buffer.byteLength(text, 'utf8') > MAX_JSON_BYTES) throw new SyntaxError('JSON text too large');

  /** @param {number} pos @param {number} depth @returns {[unknown, number]} */
  function readValue(pos, depth) {
    const i = skipWs(text, pos);
    if (i >= text.length) throw new SyntaxError('unexpected end of JSON');
    const ch = text[i];
    if (ch === '{') return readObject(i + 1, depth + 1);
    if (ch === '[') return readArray(i + 1, depth + 1);
    if (ch === '"') return scanString(text, i);
    return scanPrimitive(text, i);
  }

  /** @param {number} pos @param {number} depth @returns {[Record<string, unknown>, number]} */
  function readObject(pos, depth) {
    if (depth > MAX_JSON_DEPTH) throw new SyntaxError('JSON nesting too deep');
    const obj = Object.create(null);
    let i = skipWs(text, pos);
    if (text[i] === '}') return [obj, i + 1];
    for (;;) {
      if (text[i] !== '"') throw new SyntaxError('expected string key');
      const [key, afterKey] = scanString(text, i);
      if (Object.hasOwn(obj, key)) throw new SyntaxError('duplicate key');
      i = skipWs(text, afterKey);
      if (text[i] !== ':') throw new SyntaxError('expected colon');
      const [val, afterVal] = readValue(i + 1, depth);
      obj[key] = val;
      i = skipWs(text, afterVal);
      if (text[i] === '}') return [obj, i + 1];
      if (text[i] !== ',') throw new SyntaxError('expected comma or }');
      i = skipWs(text, i + 1);
    }
  }

  /** @param {number} pos @param {number} depth @returns {[unknown[], number]} */
  function readArray(pos, depth) {
    if (depth > MAX_JSON_DEPTH) throw new SyntaxError('JSON nesting too deep');
    /** @type {unknown[]} */
    const arr = [];
    let i = skipWs(text, pos);
    if (text[i] === ']') return [arr, i + 1];
    for (;;) {
      const [val, afterVal] = readValue(i, depth);
      arr.push(val);
      i = skipWs(text, afterVal);
      if (text[i] === ']') return [arr, i + 1];
      if (text[i] !== ',') throw new SyntaxError('expected comma or ]');
      i = skipWs(text, i + 1);
    }
  }

  const [value, end] = readValue(0, 0);
  if (skipWs(text, end) !== text.length) throw new SyntaxError('trailing characters after JSON');
  return value;
}
