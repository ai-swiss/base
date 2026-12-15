// The licence of each file as REUSE.toml declares it, and the licence of a built file as the union of the
// licences of what it carries. scripts/bundle.mjs writes that union in the banner of each bundle, and
// test/verify-docs.mjs compares it with REUSE.toml for every built file.
//
// REUSE.toml is read in the subset this repository writes: blank lines, `#` comments, `version = 1`,
// `[[annotations]]` tables, and the keys `path`, `precedence`, `SPDX-FileCopyrightText` and
// `SPDX-License-Identifier`, each with one string or a one-line list of strings, and licence expressions made of
// licence ids joined by AND. Any other line or form stops the reader with its line number, so nothing is
// misread; the reference tool, `reuse lint`, reads the full format and runs in npm run test:docs.
//
// This source holds no REUSE tag written out: the tags are assembled below, so that REUSE never reads a string
// of this program as the licence of this file.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const LICENCE_TAG = ['SPDX', 'License', 'Identifier'].join('-') + ':';
export const COPYRIGHT_TAG = ['SPDX', 'FileCopyrightText'].join('-') + ':';

const KEYS = new Set(['path', 'precedence', 'SPDX-FileCopyrightText', 'SPDX-License-Identifier']);
const STRING = /^"([^"\\]*)"$/;
const LIST = /^\[\s*("[^"\\]*"\s*(?:,\s*"[^"\\]*"\s*)*)?,?\s*\]$/;

/** The ids of a licence expression made of ids joined by AND; any other form stops with `where`. */
export function licenceIds(expression, where) {
  const ids = expression.trim().split(/\s+AND\s+/);
  for (const id of ids) {
    if (!/^[A-Za-z0-9][A-Za-z0-9.+-]*$/.test(id) || id === 'OR' || id === 'WITH') {
      throw new Error(`${where}: the licence expression "${expression}" is not licence ids joined by AND, the only form scripts/licences.mjs reads. Write it that way, or teach scripts/licences.mjs the form.`);
    }
  }
  return ids;
}

/** A REUSE glob as a regular expression: `*` stays within one folder, `**` crosses folders. */
function globToRegExp(glob) {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${escaped}$`);
}

/**
 * The annotations of REUSE.toml, in their order.
 * @returns {{ line: number, paths: string[], regexes: RegExp[], copyrights: string[], licences: string[], expression: string, precedence: string }[]}
 */
export function readReuseToml(root) {
  const text = readFileSync(join(root, 'REUSE.toml'), 'utf8');
  const annotations = [];
  let current = null;
  let sawVersion = false;
  text.split('\n').forEach((raw, index) => {
    const line = raw.trim();
    const where = `REUSE.toml:${index + 1}`;
    if (line === '' || line.startsWith('#')) return;
    if (line === '[[annotations]]') {
      current = { line: index + 1, values: new Map() };
      annotations.push(current);
      return;
    }
    const m = /^([A-Za-z-]+)\s*=\s*(.+)$/.exec(line);
    if (!m) throw new Error(`${where}: "${line}" is not a form scripts/licences.mjs reads (a comment, version = 1, [[annotations]], or a key = value line). Rewrite it, or teach scripts/licences.mjs the form.`);
    const [, key, value] = m;
    if (current === null) {
      if (key !== 'version' || value !== '1' || sawVersion) throw new Error(`${where}: before the first [[annotations]], REUSE.toml holds only "version = 1".`);
      sawVersion = true;
      return;
    }
    if (!KEYS.has(key)) throw new Error(`${where}: the key "${key}" is not one scripts/licences.mjs reads (${[...KEYS].join(', ')}).`);
    if (current.values.has(key)) throw new Error(`${where}: "${key}" is given twice in the annotation that starts at line ${current.line}.`);
    let values;
    if (STRING.test(value)) values = [STRING.exec(value)[1]];
    else if (LIST.test(value)) values = [...value.matchAll(/"([^"\\]*)"/g)].map((s) => s[1]);
    else throw new Error(`${where}: the value of "${key}" is neither one string nor a one-line list of strings without backslashes.`);
    current.values.set(key, values);
  });
  if (!sawVersion) throw new Error('REUSE.toml: "version = 1" is missing before the first [[annotations]].');
  return annotations.map(({ line, values }) => {
    const where = `REUSE.toml:${line}`;
    for (const key of ['path', 'SPDX-FileCopyrightText', 'SPDX-License-Identifier']) {
      if (!values.has(key)) throw new Error(`${where}: the annotation has no "${key}".`);
    }
    const expressions = values.get('SPDX-License-Identifier');
    if (expressions.length !== 1) throw new Error(`${where}: "SPDX-License-Identifier" must be one expression.`);
    const precedence = values.has('precedence') ? values.get('precedence')[0] : 'closest';
    if (!['closest', 'aggregate', 'override'].includes(precedence)) throw new Error(`${where}: precedence "${precedence}" is not closest, aggregate or override.`);
    const paths = values.get('path');
    return {
      line,
      paths,
      regexes: paths.map(globToRegExp),
      copyrights: values.get('SPDX-FileCopyrightText'),
      licences: licenceIds(expressions[0], where),
      expression: expressions[0],
      precedence,
    };
  });
}

/** The annotations of REUSE.toml whose paths match `rel` (a path relative to the root, with `/`). */
export function annotationsOf(annotations, rel) {
  return annotations.filter((a) => a.regexes.some((re) => re.test(rel)));
}

/** The canonical expression of a set of licence ids: sorted, joined by AND. */
export function expressionOf(licences) {
  return [...new Set(licences)].sort().join(' AND ');
}

/**
 * The union of the licences and the copyright notices of what a built file carries. An input is a path relative
 * to the root, whose licence REUSE.toml gives, or a part of a file with its own licence:
 * `{ what, licence, copyright }`.
 * @returns {{ expression: string, licences: string[], copyrights: string[], carriers: Map<string, string[]> }}
 *   carriers maps each licence id to the inputs that bring it, in the order of the inputs
 */
export function unionOf(annotations, inputs, builtFile) {
  const carriers = new Map();
  const copyrights = [];
  for (const input of inputs) {
    let name;
    let licences;
    let notices;
    if (typeof input === 'string') {
      const found = annotationsOf(annotations, input);
      if (found.length === 0) throw new Error(`REUSE.toml: no annotation covers ${input}, which ${builtFile} carries. Add it to the annotation of its licence, then run npm run test:docs.`);
      const last = found[found.length - 1];
      name = input;
      licences = last.licences;
      notices = last.copyrights;
    } else {
      name = input.what;
      licences = licenceIds(input.licence, `${builtFile}, part "${input.what}"`);
      notices = [input.copyright];
    }
    for (const id of licences) {
      if (!carriers.has(id)) carriers.set(id, []);
      carriers.get(id).push(name);
    }
    for (const notice of notices) if (!copyrights.includes(notice)) copyrights.push(notice);
  }
  const licences = [...carriers.keys()].sort();
  return { expression: expressionOf(licences), licences, copyrights, carriers };
}

// What a bundle says of each licence it falls under, after the inputs that bring that licence. The full texts are
// in LICENSES/, which the package ships.
const NOTICES = {
  'Apache-2.0': ['Under the Apache License 2.0 (LICENSES/Apache-2.0.txt, https://www.apache.org/licenses/LICENSE-2.0).'],
  'CC-BY-4.0': [
    'Under the Creative Commons Attribution 4.0 International license (LICENSES/CC-BY-4.0.txt,',
    'https://creativecommons.org/licenses/by/4.0/). Attribution: BASE, Build Assistants with a Structure of',
    'Expertise, by AI Swiss, https://a-i.swiss.',
  ],
  'OFL-1.1': ['The Inter font, under the SIL Open Font License 1.1 (LICENSES/OFL-1.1.txt).'],
  'Unicode-3.0': [
    'Unicode 16.0.0 / 17.0.0 character tables (exact per-table versions in suite/MANIFEST), distributed under the Unicode License v3 (https://www.unicode.org/license.txt):',
    'permission is granted, free of charge, to deal in the Data Files or Software without restriction, provided',
    'that this copyright and permission notice appear with all copies or in associated documentation. Provided',
    '"AS IS" without warranty.',
  ],
};

/** The inputs that bring a licence, in a short form: a folder that brings more than twenty is counted. */
function shortList(names) {
  const groups = new Map();
  for (const name of names) {
    const slash = name.indexOf('/');
    const key = slash > 0 && !name.includes(' ') ? name.slice(0, slash + 1) : name;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(name);
  }
  const parts = [];
  for (const [key, members] of groups) {
    if (members.length > 20) parts.push(`${key} (${members.length} files)`);
    else parts.push(...members);
  }
  return parts;
}

/** The words, a comma after each and a full stop after the last, in lines of at most `width` characters that
 *  start with `first`, then with `rest`. */
function wrap(first, rest, words, width) {
  const lines = [];
  let line = first;
  words.forEach((word, i) => {
    const piece = i < words.length - 1 ? `${word},` : `${word}.`;
    const blank = line === first || line === rest ? '' : ' ';
    if (line !== first && line !== rest && line.length + 1 + piece.length > width) {
      lines.push(line);
      line = rest + piece;
    } else {
      line += blank + piece;
    }
  });
  lines.push(line);
  return lines;
}

/** The comment lines that open a bundle: its licence, its copyright notices, and one notice per licence. */
export function bannerLines(union) {
  const lines = [`// ${LICENCE_TAG} ${union.expression}`];
  for (const notice of union.copyrights) lines.push(`// ${COPYRIGHT_TAG} ${notice}`);
  for (const id of union.licences) {
    const notice = NOTICES[id];
    if (!notice) throw new Error(`scripts/licences.mjs: no notice for the licence ${id}, which a bundle falls under. Add one to NOTICES.`);
    lines.push(...wrap(`// ${id}: `, '//   ', shortList(union.carriers.get(id)), 116));
    for (const text of notice) lines.push(`//   ${text}`);
  }
  return lines;
}

/** The licence expression and copyright notices a file states in its own text. */
export function inFileTags(text) {
  const licences = [];
  const copyrights = [];
  for (const line of text.split('\n')) {
    const l = line.indexOf(LICENCE_TAG);
    if (l >= 0) licences.push(line.slice(l + LICENCE_TAG.length).trim());
    const c = line.indexOf(COPYRIGHT_TAG);
    if (c >= 0) copyrights.push(line.slice(c + COPYRIGHT_TAG.length).trim());
  }
  return { licences, copyrights };
}

// The markers between which REUSE reads no tag, assembled for the same reason as the tags.
export const IGNORE_START = ['REUSE', 'IgnoreStart'].join('-');
export const IGNORE_END = ['REUSE', 'IgnoreEnd'].join('-');

/** The text with every part between the two markers blanked, line numbers kept. */
export function withoutIgnored(text) {
  let out = '';
  let rest = text;
  for (;;) {
    const start = rest.indexOf(IGNORE_START);
    if (start < 0) return out + rest;
    const end = rest.indexOf(IGNORE_END, start);
    const cut = end < 0 ? rest.length : end + IGNORE_END.length;
    out += rest.slice(0, start) + rest.slice(start, cut).replace(/[^\n]/g, '');
    rest = rest.slice(cut);
  }
}
