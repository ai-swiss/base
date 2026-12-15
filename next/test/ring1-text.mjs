#!/usr/bin/env node
// The release tests of the ring 1 text. Each check reads the format text, the data files of its suite and the code
// register of the program, and prints one line per finding, naming the file and what to do.
//
// Until the swap the text is the draft next/specs/format.md and its suite next/suite/; no gate runs this file. The
// checks `clauses` and `codes` fail on the draft by design: the suite gets its vectors from lot V4a, and
// data/codes.tsv gets the columns and rows of edition 2.0 at the swap. They are a gate from the freeze of ring 1.
//
// usage: node next/test/ring1-text.mjs [--text <file>] [--suite <dir>] [--codes <file>] [--only a,b]
//   checks: clauses, codes, split, files, notes
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { isStartedScript } from '../../scripts/lib/entry.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SELF = 'node next/test/ring1-text.mjs';

/** @param {string[]} argv */
function parseArgs(argv) {
  const opts = { text: 'specs/format.md', suite: 'suite', codes: 'data/codes.tsv', only: /** @type {string[] | null} */ (null) };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    if (a === '--text' && v) opts.text = v;
    else if (a === '--suite' && v) opts.suite = v;
    else if (a === '--codes' && v) opts.codes = v;
    else if (a === '--only' && v) opts.only = v.split(',');
    else throw new Error(`unknown argument ${a}. Usage: ${SELF} [--text <file>] [--suite <dir>] [--codes <file>] [--only clauses,codes,split,files,notes]`);
    i++;
  }
  return opts;
}

/** The text without fenced blocks, so that no sample inside a fence is read as prose. @param {string} text */
function prose(text) {
  const out = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = '';
      out.push('');
    } else if (m) {
      fence = m[1];
      out.push('');
    } else out.push(line);
  }
  return out;
}

/**
 * The clauses of section 3: a subsection with a number, and each paragraph or list item of it that opens with words
 * in bold. A clause is named `<number> <words>`, as the member `clause` of a vector names it.
 * @param {string} text
 */
export function clausesOf(text) {
  const clauses = [];
  let num = '';
  for (const line of prose(text)) {
    const h = /^#{3,4} (3\.\d+(?:\.\d+)?) (.+)$/.exec(line);
    if (h) {
      num = h[1];
      clauses.push(`${num} ${h[2].trim()}`);
      continue;
    }
    if (/^#{1,3} /.test(line) && !/^#{3,4} 3\./.test(line)) num = '';
    if (!num) continue;
    const b = /^(?:\s*(?:[-*]|\d+\.)\s+)?\*\*([^*]+?)\*\*/.exec(line);
    if (b) clauses.push(`${num} ${b[1].replace(/[.:,]+$/, '').trim()}`);
  }
  return [...new Set(clauses)];
}

/** @param {string} dir */
function readVectors(dir) {
  const plain = join(dir, 'vectors.jsonl');
  const gz = join(dir, 'vectors.jsonl.gz');
  if (existsSync(plain)) return readFileSync(plain, 'utf8');
  if (existsSync(gz)) return gunzipSync(readFileSync(gz)).toString('utf8');
  return null;
}

/** @param {{ text: string, suite: string }} ctx */
function checkClauses(ctx) {
  const clauses = clausesOf(ctx.text);
  const raw = readVectors(join(ROOT, ctx.suite));
  if (raw === null) return [`${ctx.suite} holds no vectors.jsonl(.gz), so none of the ${clauses.length} clauses of the text is named by a vector: the suite is written by lot V4a (step 4 of the migration); then run ${SELF} --only clauses`];
  const named = new Set();
  for (const line of raw.split('\n')) if (line.trim()) named.add(JSON.parse(line).clause);
  const missing = clauses.filter((c) => !named.has(c));
  return missing.map((c) => `the clause "${c}" of the text is named by no vector of ${ctx.suite}: add a vector for it, or take the clause out of ring 1`);
}

/** The rows of the register table of 3.8: code and unit. @param {string} text */
export function registerOf(text) {
  const rows = new Map();
  let inRegister = false;
  for (const line of prose(text)) {
    if (/^### 3\.8 /.test(line)) inRegister = true;
    else if (/^### /.test(line)) inRegister = false;
    const m = inRegister ? /^\| ([EN]\d{3}) \| [^|]+\| `([a-z-]+)` \|/.exec(line) : null;
    if (m) rows.set(m[1], m[2]);
  }
  return rows;
}

/** @param {string} text */
function withdrawnOf(text) {
  const m = /\*\*Withdrawn codes\.\*\* ([^.]+) are withdrawn/.exec(text);
  return new Set(m ? m[1].match(/[EN]\d{3}/g) : []);
}

/** @param {{ text: string, codesFile: string }} ctx */
function checkCodes(ctx) {
  const problems = [];
  const register = registerOf(ctx.text);
  const withdrawn = withdrawnOf(ctx.text);
  if (register.size === 0) return [`the text has no register table under "### 3.8" with a column Unit: write the register of findings (3.8)`];
  const named = new Set(prose(ctx.text).join('\n').match(/\b[EN][1-4]\d{2}\b/g));
  for (const code of named) {
    if (!register.has(code) && !withdrawn.has(code) && code !== 'N417') problems.push(`the text names ${code}, which is neither a row of the register (3.8) nor a withdrawn code: add its row or correct the name`);
  }
  const path = join(ROOT, ctx.codesFile);
  if (!existsSync(path)) return [...problems, `${ctx.codesFile} does not exist: the program's register is written from the suite (node scripts/extract-data.mjs)`];
  const lines = readFileSync(path, 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  const header = lines[0]?.split('\t') ?? [];
  const unitCol = header.indexOf('unit');
  if (unitCol < 0) problems.push(`${ctx.codesFile} has no column "unit" (its first line is not a header naming it): the register of edition 2.0 gives each code its unit (3.8)`);
  const program = new Map();
  for (const l of unitCol < 0 ? lines : lines.slice(1)) {
    const c = l.split('\t');
    if (c[header.indexOf('withdrawn-in')] ?? '') continue;
    program.set(c[0], unitCol < 0 ? '' : c[unitCol]);
  }
  for (const [code, unit] of register) {
    if (!program.has(code)) problems.push(`${code} is a row of the register of the text and not of ${ctx.codesFile}: regenerate the program's register from the suite`);
    else if (unitCol >= 0 && program.get(code) !== unit) problems.push(`${code} has the unit ${unit} in the text and ${program.get(code) || 'none'} in ${ctx.codesFile}`);
  }
  for (const code of program.keys()) if (!register.has(code)) problems.push(`${code} is a row of ${ctx.codesFile} and not of the register of the text${withdrawn.has(code) ? ' (the text withdraws it)' : ''}: remove the row, or mark it withdrawn-in`);
  return problems;
}

// Ring 1 stands alone: it cites its own clauses (3.x) and no section of the guide, which holds what moved out of the
// earlier format text (its sections 1, 2, 4, 5 and 6), nor the program text (P:), nor the earlier text (F:).
const VERSION_CONTEXT = /(RFC \d+,? |Unicode |YAML |CommonMark |BCP |edition |format |version |Node |git |`)$/;

/** @param {{ text: string }} ctx */
function checkSplit(ctx) {
  const problems = [];
  const lines = prose(ctx.text);
  lines.forEach((line, i) => {
    const bare = line.replace(/`[^`]*`/g, '``');
    // A citation stands in parentheses, as `(3.4, a face, step 4)`; a decimal number in prose (`2.5`) is none.
    for (const group of bare.matchAll(/\(([^()]*)\)/g)) {
      for (const m of group[1].matchAll(/(?<![\d.])([1-9])\.(\d{1,2})(?=[,;]|$)/g)) {
        if (m[1] === '3' || (m[1] === '2' && m[2] === '0')) continue;
        if (VERSION_CONTEXT.test(group[1].slice(0, m.index))) continue;
        problems.push(`${ctx.textPath}:${i + 1}: "(${group[1].slice(0, 40)})" cites ${m[0]}, a section outside ring 1: cite a clause of section 3, or move the sentence to docs/format-guide.md`);
      }
    }
    for (const m of bare.matchAll(/\b(?:section|sections) ([124-9])\b(?! of RFC)/g)) {
      if (/RFC \d+, $/.test(bare.slice(0, m.index))) continue;
      problems.push(`${ctx.textPath}:${i + 1}: "${m[0]}" cites a section outside ring 1`);
    }
    for (const m of bare.matchAll(/\b[FP]:\d/g)) problems.push(`${ctx.textPath}:${i + 1}: "${m[0]}" cites the earlier format or program text: state the rule here`);
  });
  return problems;
}

/** The data files that the table of 3.10 names, each with the header its clause gives. @param {{ text: string, suite: string }} ctx */
function checkFiles(ctx) {
  const problems = [];
  const named = new Set();
  for (const line of prose(ctx.text)) {
    const m = /^\| `([a-z0-9.-]+\.(?:tsv|txt))` \|/.exec(line);
    if (m) named.add(m[1]);
  }
  for (const m of ctx.text.matchAll(/`suite\/([a-z0-9.-]+\.(?:tsv|txt))`/g)) named.add(m[1]);
  const dir = join(ROOT, ctx.suite);
  for (const name of named) {
    const path = join(dir, name);
    if (!existsSync(path)) {
      problems.push(`${ctx.suite}/${name} is named by the text and does not exist: create it with its header (3.10)`);
      continue;
    }
    const head = readFileSync(path, 'utf8').split('\n');
    if (!head[0]?.startsWith('# ')) problems.push(`${ctx.suite}/${name}: its first line does not start with "# " and say what the file is (3.10)`);
    if (name.endsWith('.tsv') && !(head[1] ?? '').includes('\t')) problems.push(`${ctx.suite}/${name}: its second line does not name its columns, separated by tabs (3.10)`);
  }
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) if (/\.(tsv|txt)$/.test(f) && !named.has(f)) problems.push(`${ctx.suite}/${f} is named by no clause of the text: remove it, or name it in the table of 3.10`);
  }
  return problems;
}

/** @param {{ text: string, textPath: string }} ctx */
function checkNotes(ctx) {
  const n = prose(ctx.text).filter((l) => /^> \*\*Draft\b/.test(l)).length;
  return n ? [`${ctx.textPath} holds ${n} draft notes: the freeze (lot V8a) does the work each names and removes it`] : [];
}

const CHECKS = { clauses: checkClauses, codes: checkCodes, split: checkSplit, files: checkFiles, notes: checkNotes };

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const textFile = join(ROOT, opts.text);
  if (!existsSync(textFile)) throw new Error(`${opts.text} does not exist: pass the format text with --text`);
  const ctx = { text: readFileSync(textFile, 'utf8'), textPath: relative(ROOT, textFile), suite: opts.suite, codesFile: opts.codes };
  let failed = 0;
  for (const [name, check] of Object.entries(CHECKS)) {
    if (opts.only && !opts.only.includes(name)) continue;
    const problems = check(ctx);
    console.log(`${problems.length ? 'FAIL' : 'ok  '}  ${name.padEnd(8)} ${problems.length}`);
    for (const p of problems.slice(0, 40)) console.log(`      ${p}`);
    if (problems.length > 40) console.log(`      ... and ${problems.length - 40} more`);
    if (problems.length) failed++;
  }
  return failed ? 1 : 0;
}

if (isStartedScript(import.meta.url)) process.exitCode = main();
