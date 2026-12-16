// The two conservation laws of the regeneration, read mechanically against the oracle.
//   Law 1, errors are conserved: for a vector invalid in draft 1, every finding line of the oracle is a finding line
//   of the new facts, after the line map of μ and a fixed renaming.
//   Law 2, delivery is conserved: for a vector valid in draft 1, the new facts hold, for every way of working of kind
//   `way` in draft 1, its `uses`, `candidate`, `delivered` and `replaced` lines and its `need` line of draft 1, no
//   delivery line for a former know-how, and N401, N404 and N405 at the places of draft 1; what they add is of the
//   listed kinds only.
// Each function returns the differences, each with its cause; an empty list is a vector that keeps the law.

/**
 * @typedef {string[]} Fact a facts line, parsed
 * @typedef {import('../../src/from-1/doc.mjs').LineMap} LineMap
 * @typedef {{ law: 1 | 2, line: string, cause: string }} Break
 */

/**
 * The codes a finding of draft 1 may have become wherever it stands (law 1: what each withdrawn code is now, and
 * what each new code replaces).
 */
const RENAMED = new Map([
  ['E111', ['E115', 'N409']], ['E103', ['E115']], ['E254', ['E255']], ['E303', ['E302', 'N408']], ['E410', ['N415']],
  ['E411', ['N416']], ['E231', ['N411']], ['E236', ['N411']], ['E237', ['N411']], ['E223', ['N412']], ['E114', ['N416']],
  ['E220', ['N412', 'N429']], ['E203', ['N410']], ['E109', ['N414']], ['E204', ['N414']], ['E205', ['N414']],
  ['E206', ['N414']], ['E207', ['N414', 'N428']], ['E208', ['N414']], ['E239', ['N414']], ['E260', ['N414']],
  ['E210', ['N425']], ['E211', ['N426']], ['E222', ['N429']], ['E302', ['N427']],
]);
/** The codes of draft 1 that may leave no line: the file or the line is read now. */
const GONE = new Set(['E112', 'E114', 'E238', 'E241', 'E223']);

/** @param {string} place */
function cutPlace(place) {
  const m = /^(.*):([1-9]\d*)$/s.exec(place);
  return m ? { path: m[1], line: Number(m[2]) } : null;
}

/**
 * A place of draft 1 read through the line map: the place in the converted text, or null for a line μ removed.
 * @param {string} place @param {Map<string, LineMap>} maps
 * @returns {string | null}
 */
export function mapPlace(place, maps) {
  const at = cutPlace(place);
  const map = at ? maps.get(at.path) : undefined;
  if (!at || !map || at.line > map.to.length) return place;
  const to = map.to[at.line - 1];
  return to < 0 ? null : `${at.path}:${to + 1}`;
}

/**
 * Whether a line of a face is in the description of its head: in the head, and neither its title nor a field line.
 * @param {Fact[]} facts @param {string} path @param {number} line
 */
function headDescription(facts, path, line) {
  const part = facts.find((f) => f[0] === 'part' && (f[1] === '.' ? 'AGENTS.md' : `${f[1]}/AGENTS.md`) === path);
  if (!part || line > Number(part[6])) return false;
  return !facts.some((f) => f[0] === 'field' && f[1] === part[1] && Number(f[4]) === line);
}

/**
 * Whether a line of a file is carried text in the new facts: inside a `free` run, in the description of a face's
 * head, or in an information file outside every table and record.
 * @param {Fact[]} facts @param {string} path @param {number} line
 */
function carried(facts, path, line) {
  if (facts.some((f) => f[0] === 'free' && f[1] === path && Number(f[2]) <= line && line <= Number(f[3]))) return true;
  if (headDescription(facts, path, line)) return true;
  const file = facts.find((f) => f[0] === 'file' && f[1] === path);
  if (!file || file[2] !== 'information') return false;
  // A table and a record are information objects told by their `Table:` or `Record:` field line (3.7).
  const held = new Set(facts.filter((f) => f[0] === 'field' && (f[2] === 'Table' || f[2] === 'Record')).map((f) => f[1]));
  return !facts.some((f) => f[0] === 'object' && f[4] === path && held.has(f[1]) && Number(f[5]) <= line && line <= Number(f[6]));
}

/**
 * Whether the new facts hold a dark reference at a place: a `ref` line that carries the cause of its target.
 * @param {Fact[]} facts @param {string} place
 */
function darkAt(facts, place) {
  const at = cutPlace(place);
  return at !== null && facts.some((f) => f[0] === 'ref' && f[1] === at.path && Number(f[2]) === at.line && f.length > 7);
}

/**
 * How one finding of draft 1 is found in the new facts, or null where it is not. In carried text only findings of
 * unit `file` or `entry` and notices exist, so an error of draft 1 on a line that is carried now is kept by any
 * notice there or by nothing.
 * @param {Fact} draft1 @param {string | null} place the place after the line map
 * @param {Fact[]} facts the new facts
 * @returns {string | null} the way it was found
 */
function found(draft1, place, facts) {
  const code = draft1[1];
  if (place === null) return GONE.has(code) ? 'gone' : null;
  const there = new Set(facts.filter((f) => f[0] === 'finding' && f[2] === place).map((f) => f[1]));
  if (there.has(code)) return 'same';
  if ((RENAMED.get(code) ?? []).some((c) => there.has(c))) return 'renamed';
  if (GONE.has(code)) return 'gone';
  return readNow(draft1, place, facts, there);
}

/**
 * How a finding of draft 1 is kept where the text is read now: a byte order mark, the bytes of a note, carried
 * text, or a reference that is dark; null where none of these holds.
 * @param {Fact} draft1 @param {string} place @param {Fact[]} facts @param {Set<string>} there the codes at the place
 * @returns {string | null}
 */
function readNow(draft1, place, facts, there) {
  const code = draft1[1];
  if (code === 'E111' && draft1[3] === 'U+FEFF' && place.endsWith(':1')) return 'byte order mark';
  const at = cutPlace(place);
  const file = facts.find((f) => f[0] === 'file' && f[1] === (at ? at.path : place));
  if (['E109', 'E111', 'E260'].includes(code) && file?.[2] === 'information') return 'note';
  if (at && carried(facts, at.path, at.line) && ![...there].some((c) => c.startsWith('E'))) return 'carried';
  return darkAt(facts, place) ? 'dark' : null;
}

/**
 * The cause of a break of law 1: where the finding was looked for, and what stands there.
 * @param {string | null} place @param {Fact[]} facts
 */
function missing(place, facts) {
  if (place === null) return 'its line was removed by mu';
  const there = facts.filter((g) => g[0] === 'finding' && g[2] === place).map((g) => g[1]);
  return there.length > 0 ? `not in the new facts at ${place} (there: ${there.join(' ')})` : `not in the new facts at ${place}`;
}

/**
 * Law 1 on one vector invalid in draft 1.
 * @param {Fact[]} draft1 @param {Fact[]} facts @param {Map<string, LineMap>} maps
 * @returns {Break[]}
 */
export function lawOne(draft1, facts, maps) {
  /** @type {Break[]} */
  const breaks = [];
  for (const f of draft1) {
    if (f[0] !== 'finding' || !f[1].startsWith('E')) continue;
    const place = mapPlace(f[2], maps);
    if (found(f, place, facts) === null) breaks.push({ law: 1, line: JSON.stringify(f), cause: missing(place, facts) });
  }
  return breaks;
}

const DELIVERY = new Set(['uses', 'candidate', 'delivered', 'replaced']);
const KEPT_NOTICES = new Set(['N401', 'N404', 'N405']);

/**
 * The target of a delivery line (`uses`, `need`: member 1; `candidate`, `delivered`, `replaced`: member 2).
 * @param {Fact} f
 */
const targetOf = (f) => (f[0] === 'uses' || f[0] === 'need' ? f[1] : f[2]);

/**
 * What the new facts may add on a valid vector: a line whose target is a part, the files of a code closure in `uses`,
 * N407, `not-offered`.
 * @param {Fact} f @param {Set<string>} parts @param {Set<string>} closure
 */
function addedAllowed(f, parts, closure) {
  if (parts.has(targetOf(f))) return true;
  return f[0] === 'uses' && closure.has(f[2]);
}

/**
 * What law 2 asks of the lines of draft 1: each delivery line and need of a way of working, and N401, N404, N405,
 * are in the new facts.
 * @param {Fact[]} draft1 @param {Fact[]} facts @param {(x: string) => boolean} isWay
 * @returns {Array<[string, string]>} each missing line with its cause
 */
function lost(draft1, facts, isWay) {
  const have = new Set(facts.map((f) => JSON.stringify(f)));
  const needs = new Set(facts.filter((f) => f[0] === 'need').map((f) => f[1]));
  /** @type {Array<[string, string]>} */
  const out = [];
  for (const f of draft1) {
    const line = JSON.stringify(f);
    if (DELIVERY.has(f[0]) && isWay(targetOf(f)) && !have.has(line)) out.push([line, 'a delivery line of a way of working in draft 1 is missing']);
    if (f[0] === 'need' && isWay(f[1]) && !needs.has(f[1])) out.push([line, 'the need of a way of working is missing']);
    if (f[0] === 'finding' && KEPT_NOTICES.has(f[1]) && !have.has(line)) out.push([line, `${f[1]} is not at its place of draft 1`]);
  }
  return out;
}

/**
 * The cause of a line the new facts add that law 2 does not allow, or null for an allowed one.
 * @param {Fact} f @param {{ kinds: Map<string, string>, parts: Set<string>, closure: Set<string> }} at
 * @returns {string | null}
 */
function addedCause(f, { kinds, parts, closure }) {
  const delivery = DELIVERY.has(f[0]) || f[0] === 'need';
  if (delivery && kinds.get(targetOf(f)) === 'know-how') return 'a delivery line for a former know-how';
  if (DELIVERY.has(f[0]) && !addedAllowed(f, parts, closure)) return 'a delivery line draft 1 did not hold';
  if (f[0] !== 'finding') return null;
  if (KEPT_NOTICES.has(f[1]) || f[1] === 'N419') return `${f[1]} where draft 1 had none`;
  return f[1].startsWith('E') ? `${f[1]}: an error on a vector valid in draft 1` : null;
}

/**
 * Law 2 on one vector valid in draft 1, read after the step `repin`.
 * @param {Fact[]} draft1 @param {Fact[]} facts
 * @returns {Break[]}
 */
export function lawTwo(draft1, facts) {
  const kinds = new Map(draft1.filter((f) => f[0] === 'object').map((f) => [f[1], f[2]]));
  const old = new Set(draft1.map((f) => JSON.stringify(f)));
  const at = {
    kinds, parts: new Set(facts.filter((f) => f[0] === 'part').map((f) => f[1])),
    closure: new Set(facts.filter((f) => f[0] === 'edge' && (f[2] === 'runs' || f[2] === 'beside')).map((f) => f[3])),
  };
  /** @type {Array<[string, string]>} */
  const added = [];
  for (const f of facts) {
    const cause = old.has(JSON.stringify(f)) ? null : addedCause(f, at);
    if (cause) added.push([JSON.stringify(f), cause]);
  }
  return [...lost(draft1, facts, (x) => kinds.get(x) === 'way'), ...added].map(([line, cause]) => ({ law: /** @type {const} */ (2), line, cause }));
}
