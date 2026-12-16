// The facts of a state as the program uses them: parsed from the facts text, indexed, and hashed. One facts object
// serves every operation, whether the state was read from files or given as a facts text.

import { pushMap } from './collections.mjs';
import { sha256Prefixed } from './hash.mjs';
import { cmpBytes } from './order.mjs';
import { facePath } from './paths.mjs';
import { getFileLines } from './text.mjs';
import { parseStrictJson } from './safe-json.mjs';

const RELATIONS = [
  'base',
  'candidate',
  'delivered',
  'edge',
  'example',
  'field',
  'file',
  'finding',
  'free',
  'gap',
  'meta',
  'name',
  'need',
  'not-offered',
  'object',
  'out',
  'part',
  'provisional',
  'ref',
  'replaced',
  'row',
  'section',
  'state',
  'uses',
];

/** The names of the relations of the facts text: what `facts <relation>` takes. */
export const RELATION_SET = new Set(RELATIONS);

const KIND_DISPLAY = {
  part: 'part',
  rule: 'rule',
  way: 'way of working',
  'way of working': 'way of working',
  information: 'information',
  passage: 'passage',
  table: 'table',
  record: 'record',
  tool: 'tool',
  example: 'example',
  row: 'row',
  file: 'file',
};

/** The kind of a thing as an answer prints it: the facts say `way`, an answer `way of working`. */
export function displayKind(k) {
  return KIND_DISPLAY[k] ?? k;
}

/**
 * The address of a table row, `<file>#<slug>[<keys>]`, cut into `{ base, suffix }`. A `[` opens the keys only
 * inside the fragment, after `#`, and when the address ends with `]`: a file named `rates[2026].md` is no row.
 */
export function splitRowAddress(addr) {
  if (typeof addr !== 'string') return { base: addr, suffix: '' };
  const hash = addr.indexOf('#');
  if (hash === -1 || !addr.endsWith(']')) return { base: addr, suffix: '' };
  const br = addr.indexOf('[', hash + 1);
  if (br === -1) return { base: addr, suffix: '' };
  return { base: addr.slice(0, br), suffix: addr.slice(br) };
}

/** A string as the facts text writes it: in double quotes, with the escapes of the format and no other. */
function factsJsonString(s) {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x22) out += '\\"';
    else if (c === 0x5c) out += '\\\\';
    else if (c === 0x08) out += '\\b';
    else if (c === 0x0c) out += '\\f';
    else if (c === 0x0a) out += '\\n';
    else if (c === 0x0d) out += '\\r';
    else if (c === 0x09) out += '\\t';
    else if (c < 0x20) out += '\\u' + c.toString(16).padStart(4, '0');
    else out += s[i];
  }
  return out + '"';
}

function factsJsonLine(arr) {
  const parts = [];
  for (const v of arr) {
    if (typeof v === 'string') parts.push(factsJsonString(v));
    else if (typeof v === 'number' || typeof v === 'boolean') parts.push(String(v));
    else if (v === null) parts.push('null');
    else if (Array.isArray(v)) parts.push(factsJsonLine(v));
    else throw new Error(`Unsupported value in facts line: ${typeof v}`);
  }
  return '[' + parts.join(',') + ']';
}

// The members of each relation after its name, as the table of format 3.7 lists them: `s` a string, `n` a whole
// number, `p` a string or null, `m` a whole number or null. A `row`, a `state` and a `provisional` line have forms of
// their own, and an `edge` or a `ref` line of a dark reference carries two more strings, the code and the place of
// its cause (statedMembersHold).
const MEMBERS = {
  base: 'spn',
  candidate: 'sss',
  delivered: 'ss',
  edge: 'sss',
  example: 'ssssnss',
  field: 'sssn',
  file: 'ssmp',
  finding: 'sss',
  free: 'snns',
  gap: 'snsss',
  meta: 'sssn',
  name: 'ss',
  need: 'ss',
  'not-offered': 's',
  object: 'ssssnnss',
  out: 'ssss',
  part: 'sppsnnps',
  ref: 'snnnss',
  replaced: 'sss',
  section: 'ssn',
  uses: 'ss',
};

const memberHolds = (kind, v) => {
  if (kind === 'n' || kind === 'm') return (kind === 'm' && v === null) || (Number.isSafeInteger(v) && v >= 0);
  return typeof v === 'string' || (kind === 'p' && v === null);
};
const holdsAll = (kinds, values) => values.length === kinds.length && [...kinds].every((kind, i) => memberHolds(kind, values[i]));

/** A `row` line: the table, the line, then `answer` alone, or `header` or `row` and one string per cell. */
function rowMembersHold(arr) {
  if (arr.length < 4 || typeof arr[1] !== 'string' || !memberHolds('n', arr[2])) return false;
  if (arr[3] === 'answer') return arr.length === 4;
  return (arr[3] === 'header' || arr[3] === 'row') && arr.length >= 5 && arr.slice(4).every((c) => typeof c === 'string');
}

/** The three forms of the `state` line: `valid`; `partial` and two numbers; `none` and the code. */
function stateMembersHold(arr) {
  if (arr[1] === 'valid') return arr.length === 2;
  if (arr[1] === 'partial') return holdsAll('nn', arr.slice(2));
  return arr[1] === 'none' && holdsAll('s', arr.slice(2));
}

/** A `provisional` line: `delivered`, x, rule, how; or `uses`, x, thing. */
function provisionalMembersHold(arr) {
  if (arr[1] === 'delivered') return holdsAll('sss', arr.slice(2));
  return arr[1] === 'uses' && holdsAll('ss', arr.slice(2));
}

function membersHold(arr) {
  if (arr[0] === 'row') return rowMembersHold(arr);
  if (arr[0] === 'state') return stateMembersHold(arr);
  if (arr[0] === 'provisional') return provisionalMembersHold(arr);
  const kinds = MEMBERS[arr[0]];
  if ((arr[0] === 'edge' || arr[0] === 'ref') && arr.length === kinds.length + 3) return holdsAll(`${kinds}ss`, arr.slice(1));
  return holdsAll(kinds, arr.slice(1));
}

/**
 * Whether the `part` lines form one tree rooted at `.`: the root has no parent, and the parent of every other part is
 * a part whose folder holds it. A parent is then always a shorter path, so no walk up the parents can come back to
 * where it started.
 */
function partsFormTree(parsed) {
  const parentOf = new Map(parsed.filter((p) => p.arr[0] === 'part').map((p) => [p.arr[1], p.arr[2]]));
  if (parentOf.size === 0) return true;
  if (!parentOf.has('.') || parentOf.get('.') !== null) return false;
  for (const [address, parent] of parentOf) {
    if (address === '.') continue;
    if (parent === null || !parentOf.has(parent)) return false;
    if (parent !== '.' && !address.startsWith(`${parent}/`)) return false;
  }
  return true;
}

/**
 * One line of a facts text, parsed, or null where it is no line of the form M writes: a JSON array of a known
 * relation, written exactly as M writes it, with the members of its relation.
 * @param {string} line
 * @returns {any[] | null}
 */
function factsLineOf(line) {
  let arr;
  try {
    arr = parseStrictJson(line);
  } catch {
    return null;
  }
  if (!Array.isArray(arr) || arr.length < 2 || typeof arr[0] !== 'string' || !RELATION_SET.has(arr[0])) return null;
  return factsJsonLine(arr) === line && membersHold(arr) ? arr : null;
}

/**
 * The lines of a text given as `facts:<file>`, each parsed, or null where the text is no facts text: the program
 * computes nothing from a text it cannot hold to the form M writes (program §2.1, The state an operation reads).
 * Beyond the form of each line, every line has the members of its relation, and the parts form a tree rooted at `.`,
 * so that a walk of the parents ends and no member is missing when an operation reads it.
 */
export function validateFactsText(text) {
  if (typeof text !== 'string' || !text.endsWith('\n')) return null;
  const rawLines = text.slice(0, -1).split('\n');
  if (rawLines.length < 2) return null;
  const parsed = [];
  let baseCount = 0;
  let stateCount = 0;
  let prev = null;
  for (const line of rawLines) {
    if (prev !== null && cmpBytes(prev, line) >= 0) return null; // the lines are distinct and in byte order
    prev = line;
    const arr = factsLineOf(line);
    if (arr === null) return null;
    if (arr[0] === 'base') baseCount++;
    if (arr[0] === 'state') stateCount++;
    parsed.push({ raw: line, arr });
  }
  if (baseCount !== 1 || stateCount !== 1) return null;
  if (!partsFormTree(parsed)) return null;
  return parsed;
}

/**
 * The kind a consumer reads for an information object inside a file: `table` for a `Table:` line, `record` for a
 * `Record:` line, `passage` otherwise.
 * @param {Set<string>} tokens
 */
function passageKind(tokens) {
  if (tokens.has('Table')) return 'table';
  if (tokens.has('Record')) return 'record';
  return 'passage';
}

/**
 * The facts object of a facts text: its lines by relation, the indexes every operation reads (parts, objects, fields,
 * edges, deliveries, rows, findings), the state and its digest. The text is taken as M wrote it; a text of another
 * origin is first held to its form by `validateFactsText`.
 */
export function parseFacts(text) {
  const digest = sha256Prefixed(Buffer.from(text, 'utf8'));
  const rawLines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');

  const lines = [];
  const byRelation = new Map();
  for (const rel of RELATIONS) byRelation.set(rel, []);

  let baseLine = null;
  let stateLine = null;

  const files = new Map();       // path -> { path, cls, size, digest }
  const parts = new Map();       // address -> { address, parent, title, baseVal, headDigest, partDigest }
  const objects = new Map();     // address -> { address, kind, part, file, first, last, description, digest }
  const sections = [];           // { part, kind, line }
  const fields = [];             // { address, token, line, value }
  const fieldsByAddr = new Map();
  const metas = [];              // { address, key, line, value }
  const metasByAddr = new Map();
  const names = [];              // { address, name }
  const namesByAddr = new Map();
  const refs = [];               // { file, line, c1, c2, use, target }
  const edges = [];              // { from, label, to }
  const edgesFrom = new Map();
  const edgesTo = new Map();
  const candidates = [];         // { rule, way, reason }
  const delivered = [];          // { rule, way }
  const replaced = [];           // { rule, way, replacer }
  const uses = [];               // { way, target }
  const needs = new Map();       // way -> digest
  const rows = [];               // { table, line, kind, cells }
  const rowsByTable = new Map();
  const examples = [];           // { address, kind, part, file, line, input, expected }
  const findings = [];           // { code, place, arg }
  const outs = [];               // { unit, address, code, place }: the units out (3.2)
  const gaps = [];               // { x, rule, code, place, shown }: the gaps of ways of working and parts
  const gapsOf = new Map();      // x -> its gaps
  const frees = [];              // { path, first, last, kind }: carried text and whole-line comments of faces
  const provisional = [];        // { form, x, target, how }: what the clauses give for x with a gap
  const notOffered = new Set();  // the followed-only ways of working

  for (const raw of rawLines) {
    if (!raw) continue;
    // JSON.parse, as the text is M's own in this process, or a text validateFactsText already read strictly.
    const arr = JSON.parse(raw);
    const rel = arr[0];
    lines.push({ rel, arr, raw });
    if (byRelation.has(rel)) byRelation.get(rel).push(arr);

    switch (rel) {
      case 'base':
        baseLine = { version: arr[1], unicode: arr[2] };
        break;
      case 'state':
        stateLine = arr.slice(1);
        break;
      case 'file':
        files.set(arr[1], { path: arr[1], cls: arr[2], size: arr[3], digest: arr[4] });
        break;
      case 'part':
        parts.set(arr[1], {
          address: arr[1],
          parent: arr[2],
          title: arr[3],
          baseVal: arr[4],
          first: arr[5],
          last: arr[6],
          headDigest: arr[7],
          partDigest: arr[8],
        });
        break;
      case 'object':
        objects.set(arr[1], {
          address: arr[1],
          kind: arr[2],
          part: arr[3],
          file: arr[4],
          first: arr[5],
          last: arr[6],
          description: arr[7],
          digest: arr[8],
        });
        break;
      case 'section':
        sections.push({ part: arr[1], kind: arr[2], line: arr[3] });
        break;
      case 'field': {
        const f = { address: arr[1], token: arr[2], value: arr[3], line: arr[4] };
        fields.push(f);
        pushMap(fieldsByAddr, f.address, f);
        break;
      }
      case 'meta': {
        const m = { address: arr[1], key: arr[2], value: arr[3], line: arr[4] };
        metas.push(m);
        pushMap(metasByAddr, m.address, m);
        break;
      }
      case 'name': {
        const n = { address: arr[1], name: arr[2] };
        names.push(n);
        pushMap(namesByAddr, n.address, n.name);
        break;
      }
      case 'ref':
        refs.push({ file: arr[1], line: arr[2], c1: arr[3], c2: arr[4], use: arr[5], target: arr[6], cause: arr.length > 7 ? { code: arr[7], place: arr[8] } : null });
        break;
      case 'out':
        outs.push({ unit: arr[1], address: arr[2], code: arr[3], place: arr[4] });
        break;
      case 'gap': {
        const g = { x: arr[1], rule: arr[2], code: arr[3], place: arr[4], shown: arr[5] === 'shown' };
        gaps.push(g);
        pushMap(gapsOf, g.x, g);
        break;
      }
      case 'free':
        frees.push({ path: arr[1], first: arr[2], last: arr[3], kind: arr[4] });
        break;
      case 'provisional':
        provisional.push({ form: arr[1], x: arr[2], target: arr[3], how: arr[4] ?? null });
        break;
      case 'not-offered':
        notOffered.add(arr[1]);
        break;
      case 'edge': {
        const e = { from: arr[1], label: arr[2], to: arr[3], cause: arr.length > 4 ? { code: arr[4], place: arr[5] } : null };
        edges.push(e);
        pushMap(edgesFrom, e.from, e);
        pushMap(edgesTo, e.to, e);
        break;
      }
      case 'candidate':
        candidates.push({ rule: arr[1], way: arr[2], reason: arr[3] });
        break;
      case 'delivered':
        delivered.push({ rule: arr[1], way: arr[2] });
        break;
      case 'replaced':
        replaced.push({ rule: arr[1], way: arr[2], replacer: arr[3] });
        break;
      case 'uses':
        uses.push({ way: arr[1], target: arr[2] });
        break;
      case 'need':
        needs.set(arr[1], arr[2]);
        break;
      case 'row': {
        const r = { table: arr[1], line: arr[2], kind: arr[3], cells: arr.slice(4) };
        rows.push(r);
        pushMap(rowsByTable, r.table, r);
        break;
      }
      case 'example':
        examples.push({
          address: arr[1],
          kind: arr[2],
          part: arr[3],
          file: arr[4],
          line: arr[5],
          input: arr[6],
          expected: arr[7],
        });
        break;
      case 'finding':
        findings.push({ code: arr[1], place: arr[2], arg: arr[3] });
        break;
    }
  }

  // valid: no error finding; partial: errors, and every answer about a sound thing still given; none: no BASE folder.
  const valid = stateLine !== null && stateLine[0] === 'valid';
  const none = stateLine !== null && stateLine[0] === 'none';
  const partial = stateLine !== null && stateLine[0] === 'partial';

  // The kind of a thing as the program sorts it (the eight words of `find --kind`): the four kinds of the facts, with
  // an `information` object that is a passage named `table` when it holds a `Table:` line, `record` when it holds a
  // `Record:` line, and `passage` otherwise. A passage with both lines is out (E272) and has no `object` line.
  for (const o of objects.values()) {
    o.factsKind = o.kind;
    if (o.kind !== 'information' || !o.address.includes('#')) continue;
    const tokens = new Set((fieldsByAddr.get(o.address) ?? []).map((f) => f.token));
    o.kind = passageKind(tokens);
  }

  // A mounted package is a part other than the root whose face has a `BASE:` line.
  const packageRoots = new Set();
  for (const p of parts.values()) {
    if (p.address !== '.' && p.baseVal !== '') packageRoots.add(p.address);
  }

  // The two walks up the parents keep the parts they passed: a text M wrote has a tree of parts, and a text of another
  // origin has been held to one by validateFactsText; the set makes a walk end whatever the text.
  function packageOf(partAddr) {
    const seen = new Set();
    let cur = partAddr;
    while (cur && cur !== '.' && !seen.has(cur)) {
      seen.add(cur);
      if (packageRoots.has(cur)) return cur;
      const p = parts.get(cur);
      if (!p) break;
      cur = p.parent;
    }
    return '';
  }

  function chainOf(partAddr) {
    const chain = [];
    const seen = new Set();
    let cur = partAddr;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      chain.push(cur);
      if (packageRoots.has(cur) || cur === '.') break;
      const p = parts.get(cur);
      if (!p || !p.parent) break;
      cur = p.parent;
    }
    chain.reverse();
    return chain;
  }

  function partOfPath(path) {
    let dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.';
    while (true) {
      if (parts.has(dir)) return dir;
      if (dir === '.') return '.';
      dir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '.';
    }
  }

  function errorFindings() {
    return findings.filter((f) => f.code.startsWith('E'));
  }

  function noticeFindings() {
    return findings.filter((f) => f.code.startsWith('N'));
  }

  return {
    text,
    digest,
    lines,
    byRelation,
    base: baseLine,
    state: stateLine,
    valid,
    partial,
    none,
    outs,
    gaps,
    gapsOf,
    frees,
    provisional,
    notOffered,
    files,
    parts,
    objects,
    sections,
    fields,
    fieldsByAddr,
    metas,
    metasByAddr,
    names,
    namesByAddr,
    refs,
    edges,
    edgesFrom,
    edgesTo,
    candidates,
    delivered,
    replaced,
    uses,
    needs,
    rows,
    rowsByTable,
    examples,
    findings,
    packageRoots,
    packageOf,
    chainOf,
    partOfPath,
    errorFindings,
    noticeFindings,
  };
}

/** `tree_hash`: the SHA-256 of one line `<path> TAB <digest>` per `file` fact, in byte order (program §2.11). */
export function computeTreeHash(facts) {
  const rows = [];
  for (const f of facts.files.values()) {
    rows.push(`${f.path}\t${f.digest}\n`);
  }
  rows.sort(cmpBytes);
  return sha256Prefixed(Buffer.from(rows.join(''), 'utf8'));
}

/**
 * `semantic_tree_hash`: the SHA-256 of the lines derived from the facts below, a line that comes out twice written
 * once, the lines in byte order (program §2.11, `check`).
 */
export function computeSemanticTreeHash(facts) {
  const reachedStage4 = !facts.none;
  const set = new Set();
  for (const { rel, arr, raw } of facts.lines) {
    switch (rel) {
      case 'base':
      case 'state':
      case 'finding':
      case 'name':
      case 'edge':
      case 'candidate':
      case 'delivered':
      case 'replaced':
      case 'uses':
      case 'need':
      case 'out':
      case 'gap':
      case 'provisional':
      case 'not-offered':
        set.add(raw);
        break;
      case 'part':
        set.add(factsJsonLine(['part', arr[1], arr[2], arr[3], arr[4], arr[7]]));
        break;
      case 'object':
        set.add(factsJsonLine(['object', arr[1], arr[2], arr[3], arr[4], arr[7], arr[8]]));
        break;
      case 'example':
        set.add(factsJsonLine(['example', arr[1], arr[2], arr[3], arr[4], arr[6], arr[7]]));
        break;
      case 'field':
        set.add(factsJsonLine(['field', arr[1], arr[2], arr[3]]));
        break;
      case 'meta':
        set.add(factsJsonLine(['meta', arr[1], arr[2], arr[3]]));
        break;
      case 'ref':
        set.add(factsJsonLine(['ref', arr[1], arr[5], arr[6]]));
        break;
      case 'row':
        if (arr[3] === 'answer') set.add(factsJsonLine(['row', arr[1], 'answer']));
        else set.add(factsJsonLine(['row', arr[1], arr[3], ...arr.slice(4)]));
        break;
      case 'section':
      case 'free':
        break;
      case 'file':
        if (!reachedStage4) {
          set.add(factsJsonLine(['file', arr[1], arr[2], arr[4]]));
        }
        break;
    }
  }
  const sorted = [...set].sort(cmpBytes);
  return sha256Prefixed(Buffer.from(sorted.map((l) => l + '\n').join(''), 'utf8'));
}

/**
 * The head of a part: lines 1 to the last non-blank line before its first `## ` section (format §3.4, A face). The
 * head holds at least line 1, the title: a face with no line, or none but blank lines before its first section, has
 * the head `1-1`. A section line past the end of the file (facts that do not come from these files) is read as the
 * end of the file. Where the state has no files (a facts text), the head ends at the last field line of the part,
 * which the facts give, or at line 1.
 *
 * @param {object} facts the facts of the state
 * @param {Map<string, Buffer>|null} files the files of the state, or null for a facts text
 * @param {string} partAddr the address of a part
 * @returns {{file: string, first: number, last: number}}
 */
export function partHeadRange(facts, files, partAddr) {
  const faceFile = facePath(partAddr);
  const arr = getFileLines(files, faceFile);
  if (arr) {
    const firstSection = facts.sections.filter((s) => s.part === partAddr).reduce((mn, s) => Math.min(mn, s.line), Infinity);
    let endLimit = Math.min(arr.length, firstSection - 1);
    while (endLimit > 0 && arr[endLimit - 1].trim() === '') endLimit--;
    return { file: faceFile, first: 1, last: Math.max(1, endLimit) };
  }
  const pf = facts.fieldsByAddr.get(partAddr) || [];
  const maxFieldLine = pf.reduce((mx, f) => Math.max(mx, f.line), 1);
  return { file: faceFile, first: 1, last: maxFieldLine };
}
