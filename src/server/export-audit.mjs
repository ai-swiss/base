// Pre-folded offline search index and dated audit report "what is guaranteed on this state" for
// exported Studio pages. Both derive strictly from the facts already read by exportStudioPage, with no extra facts.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getData, hasData } from '../core/data.mjs';
import { effectOfValue } from '../core/effect.mjs';
import { sha256Hex } from '../core/hash.mjs';
import { cmpBytes } from '../core/order.mjs';
import { parseManifest } from '../core/plain.mjs';
import { FORMAT_VERSION, ISSUE, PROGRAM_VERSION } from '../core/version.mjs';
import { searchFold } from '../ops/find/fold.mjs';

const TABLE_BLOCKERS = new Set(['E270', 'E271', 'E272', 'E273', 'E274', 'E277']);
const AGREEMENT_LIMIT = 50;

/** Append text for `addr` into the map of search parts. @param {Map<string, string[]>} parts @param {string} addr @param {string} text */
function addSearchText(parts, addr, text) {
  if (!addr || !text) return;
  const list = parts.get(addr) ?? [];
  list.push(text);
  parts.set(addr, list);
}

/** Add one recorded `at` result into `parts`. @param {any} r @param {Map<string, string[]>} parts */
function addAtResult(r, parts) {
  if (!r) return;
  const addr = Array.isArray(r.address) ? String(r.address[0] ?? '') : String(r.address ?? '');
  if (!addr) return;
  addSearchText(parts, addr, `${r.title ?? ''} ${r.when ?? ''}`);
  for (const t of r.texts ?? []) {
    if (t && typeof t.text === 'string') addSearchText(parts, addr, t.text);
  }
}

/** Collect text from recorded `at` calls into `parts`. @param {[string, any, any][]} recorded @param {Map<string, string[]>} parts */
function collectAtTexts(recorded, parts) {
  for (const [tool, , res] of recorded) {
    if (tool === 'at') addAtResult(res?.structuredContent?.result, parts);
  }
}

/**
 * Pre-folded search index computed at export time with the program's exact search fold: maps each thing's
 * address to its deduplicated folded words, so offline search on `file://` needs neither server nor fold tables.
 * @param {any[]} findResults
 * @param {[string, any, any][]} recorded
 * @returns {Record<string, string>}
 */
export function buildExportSearchIndex(findResults, recorded) {
  const { words } = searchFold();
  /** @type {Map<string, string[]>} */
  const parts = new Map();
  for (const res of findResults) {
    for (const row of res?.structuredContent?.result?.rows ?? []) {
      const addr = String(Array.isArray(row) ? (row[0] ?? '') : (row?.address ?? ''));
      const title = Array.isArray(row) ? (row[2] ?? '') : (row?.title ?? '');
      const when = Array.isArray(row) ? (row[3] ?? '') : (row?.when ?? '');
      addSearchText(parts, addr, `${addr} ${title} ${when}`);
    }
  }
  collectAtTexts(recorded, parts);
  /** @type {Record<string, string>} */
  const index = {};
  for (const addr of [...parts.keys()].sort(cmpBytes)) {
    const folded = [...new Set(words((parts.get(addr) ?? []).join(' ')))];
    index[addr] = folded.join(' ');
  }
  return index;
}

/** Read up to AGREEMENT_LIMIT BASE git agreements (commits carrying `Base-Kept:`) in one git log call. @param {any} repo */
function readGitAgreements(repo) {
  const args = ['log', '--grep=^Base-Kept: ', '--format=%H%x00%cI%x00%B%x1e', '-n', String(AGREEMENT_LIMIT + 1)];
  if (repo.sub) args.push('--', repo.sub);
  const r = repo.session.sync(args, { encoding: 'utf8' });
  if (r.status !== 0 || !r.stdout) return { agreements: [], agreements_truncated: false };
  /** @type {{ witness: string, date: string | null, id: string | null }[]} */
  const out = [];
  for (const raw of r.stdout.split('\x1e')) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const [id, date, body] = trimmed.split('\x00');
    const m = /^Base-Kept:\s*(\S+)/m.exec(body || '');
    if (m) out.push({ witness: m[1], date: date || null, id: id || null });
  }
  const truncated = out.length > AGREEMENT_LIMIT;
  return { agreements: truncated ? out.slice(0, AGREEMENT_LIMIT) : out, agreements_truncated: truncated };
}

/** Read up to AGREEMENT_LIMIT plain manifest agreements from `.base/kept`, with exact SHA-256 manifest id. @param {string} root */
function readPlainAgreements(root) {
  const read = (/** @type {string} */ rel) => {
    try { return readFileSync(join(root, '.base', rel)); } catch { return null; }
  };
  /** @type {{ witness: string | null, date: string | null, id: string }[]} */
  const out = [];
  let bytes = read('kept');
  let currentId = bytes ? sha256Hex(bytes) : null;
  let truncated = false;
  let n = 0;
  while (bytes !== null && currentId !== null) {
    if (n++ >= AGREEMENT_LIMIT) { truncated = true; break; }
    const m = parseManifest(bytes);
    if (m.corrupt) break;
    out.push({ witness: m.witness || null, date: m.date || null, id: currentId });
    currentId = m.previous || null;
    bytes = currentId ? read(`objects/${currentId}`) : null;
  }
  return { agreements: out, agreements_truncated: truncated };
}

/**
 * Read the agreements list from the agreed state K without adding per-commit git calls (at most one git log call).
 * @param {any} K
 * @returns {{ agreements: { witness: string | null, date: string | null, id: string | null }[], agreements_truncated: boolean }}
 */
function readAgreements(K) {
  if (!K || K.state !== 'agreed') return { agreements: [], agreements_truncated: false };
  if (K.binding === 'git' && K.repo?.session) return readGitAgreements(K.repo);
  if (K.binding === 'plain' && typeof K.root === 'string') return readPlainAgreements(K.root);
  return { agreements: [], agreements_truncated: false };
}

/** The classes of statements.tsv that are claims about the release itself; the others are needs and promises. */
const CLAIM_CLASSES = new Set(['robustness', 'scope']);

/**
 * Read the claims of `data/statements.tsv` when shipped or present beside the program; otherwise name the missing
 * registry cleanly. A claim's level is its declared stance (limit, argued) when it has one, else its computed level.
 * @param {string | undefined} packageDir
 * @returns {{ claims_present: boolean, claims: { id: string, text: string, level: string }[], claims_missing: string | null }}
 */
function readClaimsRegister(packageDir) {
  let raw = null;
  if (hasData('statements.tsv')) {
    raw = getData('statements.tsv');
  } else if (packageDir) {
    const abs = join(packageDir, 'data', 'statements.tsv');
    if (existsSync(abs)) raw = readFileSync(abs, 'utf8');
  }
  if (raw === null) return { claims_present: false, claims: [], claims_missing: 'data/statements.tsv' };
  const lines = String(raw).split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const cols = (lines[0] ?? '').split('\t');
  const at = (/** @type {string[]} */ cells, /** @type {string} */ name) => cells[cols.indexOf(name)] ?? '';
  /** @type {{ id: string, text: string, level: string }[]} */
  const claims = [];
  for (const line of lines.slice(1)) {
    const cells = line.split('\t');
    if (!CLAIM_CLASSES.has(at(cells, 'class'))) continue;
    const declared = at(cells, 'declared');
    claims.push({ id: at(cells, 'id'), text: at(cells, 'text'), level: declared !== '-' && declared !== '' ? declared : at(cells, 'level') });
  }
  return { claims_present: true, claims, claims_missing: null };
}

/** Whether a finding's `place` belongs to table object `o` (exact address or file:line inside [o.first, o.last]).
 * @param {any} f @param {any} o
 */
function findingTouchesTable(f, o) {
  const place = String(f.place ?? '');
  if (place === o.address) return true;
  if (!o.file) return false;
  if (place === o.file) return !o.address.includes('#');
  if (!place.startsWith(`${o.file}:`)) return false;
  const lineNum = Number(place.slice(o.file.length + 1).split(':')[0]);
  if (!Number.isInteger(lineNum) || typeof o.first !== 'number' || typeof o.last !== 'number') return true;
  return lineNum >= o.first && lineNum <= o.last;
}

/** @param {any} facts @param {any} o */
function tableAuditRow(facts, o) {
  const fields = facts.fieldsByAddr?.get(o.address) || [];
  const decides = fields.some((/** @type {any} */ f) => f.token === 'Decides');
  const relFindings = (facts.findings || []).filter((/** @type {any} */ f) => findingTouchesTable(f, o));
  const hasBlocker = relFindings.some((/** @type {any} */ f) => TABLE_BLOCKERS.has(f.code));
  const checked = decides && !hasBlocker;
  const complete = checked && !relFindings.some((/** @type {any} */ f) => f.code === 'E275');
  const nonOverlapping = checked && !relFindings.some((/** @type {any} */ f) => f.code === 'E276');
  return { address: o.address, title: o.description || o.address, file: o.file || '', decides, checked, complete, nonOverlapping };
}

/** @param {any} facts @param {any} o */
function toolAuditRow(facts, o) {
  const fields = facts.fieldsByAddr?.get(o.address) || [];
  const effRaw = fields.find((/** @type {any} */ f) => f.token === 'Effect')?.value ?? null;
  const eff = effectOfValue(effRaw);
  return { address: o.address, title: o.description || o.address, effect: effRaw ?? 'unknown', level: eff.level };
}

/** @param {any} facts @param {any[]} objs */
function deliveriesByWay(facts, objs) {
  /** @type {Map<string, string[]>} */
  const byWay = new Map();
  for (const d of facts?.delivered ?? []) {
    const list = byWay.get(d.way) ?? [];
    list.push(d.rule);
    byWay.set(d.way, list);
  }
  return objs
    .filter((o) => o.kind === 'way')
    .sort((a, b) => cmpBytes(a.address, b.address))
    .map((o) => ({ way: o.address, title: o.description || o.address, rules: [...new Set(byWay.get(o.address) ?? [])].sort(cmpBytes) }));
}

/**
 * Build the dated audit section "what is guaranteed on this state" from the state already read.
 * @param {any} fixedDiskState
 * @param {{ packageDir?: string, date?: string }} [opts]
 */
export function buildExportAudit(fixedDiskState, opts = {}) {
  const facts = fixedDiskState.facts;
  const objs = facts?.objects ? [...facts.objects.values()] : [];
  const tables = objs.filter((o) => o.kind === 'table').sort((a, b) => cmpBytes(a.address, b.address)).map((o) => tableAuditRow(facts, o));
  const tools = objs.filter((o) => o.kind === 'tool').sort((a, b) => cmpBytes(a.address, b.address)).map((o) => toolAuditRow(facts, o));
  const deliveries = deliveriesByWay(facts, objs);
  const { agreements, agreements_truncated } = readAgreements(fixedDiskState.heldInForce?.K);
  const claims = readClaimsRegister(opts.packageDir);

  return {
    date: opts.date || new Date().toISOString().slice(0, 10),
    digest: facts?.digest ?? null,
    program: PROGRAM_VERSION,
    format: FORMAT_VERSION,
    issue: ISSUE,
    valid: Boolean(facts?.valid),
    errors: facts?.errorFindings ? facts.errorFindings().length : 0,
    notices: facts?.noticeFindings ? facts.noticeFindings().length : 0,
    tables,
    tools,
    deliveries,
    agreements,
    agreements_truncated,
    ...claims,
  };
}
