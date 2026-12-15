// Reads which Unicode code points a WOFF2 font can draw, and which variation axes it carries.
// A WOFF2 file is a table directory followed by one Brotli stream holding every table end to end;
// `cmap` and `fvar` are never transformed, so their bytes are the plain OpenType tables.

import { brotliDecompressSync } from "node:zlib";

// The tag a directory entry names by index (WOFF2, "Known Table Tags"); index 63 means the tag follows in full.
const KNOWN_TAGS = ("cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill").match(/.{4}(?: |$)/g).map((t) => t.slice(0, 4));

function fail(file, why) {
  throw new Error(`${file}: not a readable WOFF2 font (${why}). Restore the committed file with: git checkout -- ${file}`);
}

/** The tables of a WOFF2 font as { tag: Buffer }, for the tables stored without a transform. */
export function woff2Tables(bytes, file = "font") {
  if (bytes.length < 48 || bytes.toString("latin1", 0, 4) !== "wOF2") fail(file, "the signature is not wOF2");
  const numTables = bytes.readUInt16BE(12);
  const compressedSize = bytes.readUInt32BE(20);
  let at = 48;
  // UIntBase128 (WOFF2 5.1): at most five bytes, no leading zero byte, a value that fits in 32 bits.
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      if (at >= bytes.length) fail(file, "a table length runs past the end of the file");
      const byte = bytes[at++];
      if (i === 0 && byte === 0x80) fail(file, "a table length starts with a zero byte");
      if (value >= 2 ** 25) fail(file, "a table length does not fit in 32 bits");
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    fail(file, "a table length is longer than five bytes");
  };
  const entries = [];
  for (let i = 0; i < numTables; i++) {
    if (at >= bytes.length) fail(file, "the table directory runs past the end of the file");
    const flags = bytes[at++];
    let tag;
    if ((flags & 0x3f) === 63) { tag = bytes.toString("latin1", at, at + 4); at += 4; } else tag = KNOWN_TAGS[flags & 0x3f];
    const version = flags >> 6;
    // glyf and loca are transformed at version 0, every other table at a version other than 0.
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : version !== 0;
    const origLength = base128();
    entries.push({ tag, transformed, length: transformed ? base128() : origLength });
  }
  let stream;
  try { stream = brotliDecompressSync(bytes.subarray(at, at + compressedSize)); } catch (error) { fail(file, `Brotli: ${error.message}`); }
  const tables = {};
  let offset = 0;
  for (const entry of entries) {
    if (!entry.transformed) tables[entry.tag] = stream.subarray(offset, offset + entry.length);
    offset += entry.length;
  }
  if (offset !== stream.length) fail(file, "the tables do not fill the data stream");
  return tables;
}

/** The set of code points the font maps to a glyph (cmap subtable formats 4 and 12). */
export function woff2CodePoints(bytes, file = "font") {
  const cmap = woff2Tables(bytes, file).cmap;
  if (!cmap) fail(file, "no cmap table");
  const points = new Set();
  const seen = new Set();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const start = cmap.readUInt32BE(4 + i * 8 + 4);
    if (seen.has(start)) continue;
    seen.add(start);
    const format = cmap.readUInt16BE(start);
    if (format === 4) {
      const segCount = cmap.readUInt16BE(start + 6) / 2;
      const ends = start + 14, starts = ends + segCount * 2 + 2, deltas = starts + segCount * 2, offsets = deltas + segCount * 2;
      for (let s = 0; s < segCount; s++) {
        const first = cmap.readUInt16BE(starts + s * 2), last = cmap.readUInt16BE(ends + s * 2);
        const delta = cmap.readUInt16BE(deltas + s * 2), rangeOffset = cmap.readUInt16BE(offsets + s * 2);
        for (let c = first; c <= last && c !== 0xffff; c++) {
          const glyph = rangeOffset === 0 ? (c + delta) & 0xffff : cmap.readUInt16BE(offsets + s * 2 + rangeOffset + (c - first) * 2);
          if (glyph !== 0) points.add(c);
        }
      }
    } else if (format === 12) {
      // Each group maps first..last to startGlyphID onwards; glyph 0 is .notdef, which draws nothing.
      for (let g = 0; g < cmap.readUInt32BE(start + 12); g++) {
        const first = cmap.readUInt32BE(start + 16 + g * 12), last = cmap.readUInt32BE(start + 20 + g * 12);
        const startGlyph = cmap.readUInt32BE(start + 24 + g * 12);
        for (let c = first; c <= last; c++) if (startGlyph + (c - first) !== 0) points.add(c);
      }
    }
  }
  if (points.size === 0) fail(file, "no cmap subtable of format 4 or 12");
  return points;
}

/** The variation axes of the font as { tag: { min, default, max } }; empty for a static font. */
export function woff2Axes(bytes, file = "font") {
  const fvar = woff2Tables(bytes, file).fvar;
  const axes = {};
  if (!fvar) return axes;
  const first = fvar.readUInt16BE(4), count = fvar.readUInt16BE(8), size = fvar.readUInt16BE(10);
  for (let i = 0; i < count; i++) {
    const at = first + i * size;
    const fixed = (o) => fvar.readInt32BE(at + o) / 65536;
    axes[fvar.toString("latin1", at, at + 4)] = { min: fixed(4), default: fixed(8), max: fixed(12) };
  }
  return axes;
}

/** The characters of `text` the font cannot draw, in order of first appearance, without repeats. */
export function missingGlyphs(text, codePoints) {
  const missing = [];
  for (const ch of new Set(text)) {
    const c = ch.codePointAt(0);
    // Controls and spaces draw nothing; the font does not need a glyph for them.
    if (c < 0x20 || c === 0x20) continue;
    if (!codePoints.has(c)) missing.push(ch);
  }
  return missing;
}
