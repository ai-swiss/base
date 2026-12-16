// The two routing benches of line 1, read as the gate of finding reads them: the requests that have a right entry,
// their right entries, the held-out split, and the folder that is searched. The bench folders under test/fixtures/
// are kept byte for byte as line 1 wrote them (frozen inputs, left out of every rule); this module is their reader.
//
// A bench is a set of line 1 folders (one per root of the invented Groupe Arvelin) and a set of requests. The folder
// searched is written in three steps: each root is written as a 1.x folder from the JSON of its cards, exactly as
// line 1's outils/construire-terrain.mjs writes it (without the routing index and the validation that need line 1's
// engine); each 1.x folder is converted by a converter; the converted roots become parts of one folder, so that the
// right entry `groupe:rh-paie/x` of a request is the way of working at the address `groupe/rh-paie/x`.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const ROUTING = join(FIXTURES, 'routage-echelle');

/** @typedef {'request' | 'query'} Kind */
/** @typedef {{ roots: string[], kinds: Kind[], requests: number, entries: number }} Bench */
/** @typedef {{ id: string, language: string, request: string, query: string | null, right: string[], expected: string[] }} Request */

// The roots in the order line 1 writes them, with the label of each (outils/construire-terrain.mjs, LIBELLES).
const LABELS = new Map([
  ['groupe', 'Arvelin Services'],
  ['assurance', 'Arvelin Assurances'],
  ['banque', 'Banque Arvelin'],
  ['sante', 'Cliniques Arvelin'],
  ['immo', 'Arvelin Immobilier'],
  ['energie', 'Arvelin Énergies'],
]);

// The two benches: their roots, the kinds of query they hold (the raw request; the query a model wrote for it,
// resultats/requetes-opus-5-5/requetes.jsonl) and the counts stated for them.
/** @type {Map<string, Bench>} */
export const BENCHES = new Map([
  ['routage-echelle', { roots: [...LABELS.keys()], kinds: ['request'], requests: 208, entries: 1260 }],
  ['trouver-reperes', { roots: ['groupe', 'banque'], kinds: ['request', 'query'], requests: 95, entries: 420 }],
]);

/** @param {string} name */
export function benchOf(name) {
  const bench = BENCHES.get(name);
  if (!bench) throw new Error(`no bench ${name}: the benches are ${[...BENCHES.keys()].join(', ')}`);
  return bench;
}

/** @param {string} name */
export const benchDir = (name) => join(FIXTURES, name);

/** @param {string} file @returns {any[]} */
function readJsonl(file) {
  return readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l, i) => {
    try {
      return JSON.parse(l);
    } catch (err) {
      throw new Error(`${file}:${i + 1}: not a line of JSON (${err instanceof Error ? err.message : err})`, { cause: err });
    }
  });
}

/** `groupe:rh-paie/x` as an address of the folder searched. @param {string} ref */
const addressOf = (ref) => ref.replace(':', '/');

/**
 * The requests of a bench, in the order of cas/cas.jsonl: the cases whose answer is a route, with no way of working
 * already open, and (for a bench of fewer roots) whose right entries all stand in its roots. The right entries are
 * the destinations of the expected answer and of every answer also accepted, as line 1's measures count them.
 * @param {string} name @returns {Request[]}
 */
export function requestsOf(name) {
  const bench = benchOf(name);
  const queries = bench.kinds.includes('query') ? join(benchDir(name), 'resultats/requetes-opus-5-5/requetes.jsonl') : null;
  const requests = routedRequests(join(ROUTING, 'cas/cas.jsonl'), queries).filter((r) => inRoots(r, bench.roots));
  const unasked = requests.find((r) => queries !== null && r.query === null);
  if (unasked) throw new Error(`${name}: request ${unasked.id} has no query in ${queries}`);
  return requests;
}

/**
 * The cases of a file of the schema of cas/cas.jsonl whose answer is a route with no way of working already open, each
 * with its query where a file of queries (`{id, requete}` per line) is given. A case outside the schema stops the read
 * with the file, the line and the member.
 * @param {string} casesFile @param {string | null} queriesFile
 * @returns {Request[]}
 */
function routedRequests(casesFile, queriesFile) {
  const queries = queriesFile ? new Map(readJsonl(queriesFile).map((q) => [q.id, q.requete])) : null;
  /** @type {Request[]} */
  const requests = [];
  readJsonl(casesFile).forEach((c, i) => {
    const at = `${casesFile}:${i + 1}`;
    for (const [member, ok] of /** @type {[string, boolean][]} */ ([['id', typeof c.id === 'string'], ['langue', typeof c.langue === 'string'], ['demande', typeof c.demande === 'string'], ['attendu', typeof c.attendu?.issue === 'string']])) {
      if (!ok) throw new Error(`${at}: the member ${member} is missing or of another type; a case holds id, langue, demande and attendu.issue, as test/fixtures/routage-echelle/cas/cas.jsonl`);
    }
    if (c.contexte || c.attendu.issue !== 'route') return;
    const accepted = [c.attendu, ...(c.accepte_aussi ?? [])].flatMap((a) => a.destinations ?? []);
    if (!Array.isArray(c.attendu.destinations) || accepted.some((d) => typeof d !== 'string' || !d.includes(':'))) throw new Error(`${at}: a route names its destinations as <root>:<path>, as test/fixtures/routage-echelle/cas/cas.jsonl`);
    const query = queries ? queries.get(c.id) ?? null : null;
    requests.push({ id: c.id, language: c.langue, request: c.demande, query, right: [...new Set(accepted.map(addressOf))], expected: c.attendu.destinations.map(addressOf) });
  });
  return requests;
}

/** Whether the expected entries of a request all stand in the roots of a bench. @param {Request} r @param {string[]} roots */
export const inRoots = (r, roots) => r.expected.every((a) => roots.includes(a.split('/')[0]));

// The new held-out sets of the gate of finding, each written before any run by someone who saw neither the finders nor
// the answers of the benches, committed under test/fixtures/ (requests.jsonl, queries.jsonl), and played once, logged
// (node test/bench/replay-find.mjs --set <set> --log --finder <name>...). held-out-2 was played outside this runner (its
// void readings in data/readings.tsv), so it decides nothing more; held-out-3 replaces it.
const HELD_OUT_2 = 'held-out-2';
/** @type {Map<string, string>} the folder of each new held-out set, by its name */
export const FRESH_SETS = new Map([[HELD_OUT_2, 'jeu-neuf-n2'], ['held-out-3', 'jeu-neuf-n3']]);
/** The folder of a new held-out set. @param {string} set */
export function freshSetDir(set) {
  const dir = FRESH_SETS.get(set);
  if (dir === undefined) throw new Error(`no new held-out set ${set}: they are ${[...FRESH_SETS.keys()].join(', ')}`);
  return join(FIXTURES, dir);
}
const HELD_OUT_2_DIR = freshSetDir(HELD_OUT_2);
const PLAY_FRESH_SET = `node test/bench/replay-find.mjs --set ${[...FRESH_SETS.keys()].join('|')} --log --finder <name>...`;

/**
 * The requests of a new held-out set: `<dir>/requests.jsonl` + `<dir>/queries.jsonl` (the committed jeu-neuf-n2
 * layout), or `<dir>/cas/cas.jsonl` + `<dir>/requetes.jsonl`. A request is searched in the folder of every bench
 * whose roots hold all its right entries, and as a query where it has one.
 * @param {string} [dir] @returns {{ dir: string, requests: Request[] }}
 */
export function readHeldOut2(dir = HELD_OUT_2_DIR) {
  const nestedCases = join(dir, 'cas', 'cas.jsonl');
  const flatCases = join(dir, 'requests.jsonl');
  const cases = existsSync(nestedCases) ? nestedCases : flatCases;
  if (!existsSync(cases)) throw new Error(`${cases} is missing: the new held-out set is not in this tree. It is copied to ${dir} (requests.jsonl and queries.jsonl, or cas/cas.jsonl and requetes.jsonl), then played once: ${PLAY_FRESH_SET}`);
  const nestedQueries = join(dir, 'requetes.jsonl');
  const flatQueries = join(dir, 'queries.jsonl');
  let queries = null;
  if (existsSync(nestedQueries)) queries = nestedQueries;
  else if (existsSync(flatQueries)) queries = flatQueries;
  const requests = routedRequests(cases, queries);
  const ids = new Set();
  for (const r of requests) {
    if (ids.has(r.id)) throw new Error(`${cases}: the id ${r.id} stands twice`);
    ids.add(r.id);
  }
  return { dir, requests };
}

/**
 * The set of typos: `<dir>/cas.jsonl`, one request per line, `{ id, langue, demande, dossier?, attendu: { destinations } }`
 * as the benches write a case; `dossier` names `mountain-hut` or a bench (routage-echelle when absent); a destination is
 * `<root>:<path>` in a bench and an address in the hut. Its half that tunes is `<dir>/split.tsv` (`id`, `set` tuning or
 * judging) when the set holds one, else drawn by the rule of the log: per language, in file order, odd ranks tune.
 * @param {string} dir
 */
export function readTypoSet(dir) {
  const file = dir.endsWith('.jsonl') ? dir : join(dir, 'cas.jsonl');
  if (!existsSync(file)) throw new Error(`${file} is missing: the set of typos is copied there, then played once: node test/bench/measure-variants.mjs --typos ${dir}`);
  const cases = readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l, i) => {
    let c;
    try {
      c = JSON.parse(l);
    } catch (err) {
      throw new Error(`${file}:${i + 1}: not a line of JSON (${err instanceof Error ? err.message : err})`, { cause: err });
    }
    const folder = c.dossier ?? 'routage-echelle';
    const dest = [c.attendu, ...(c.accepte_aussi ?? [])].flatMap((a) => a?.destinations ?? []);
    if (typeof c.id !== 'string' || typeof c.langue !== 'string' || typeof c.demande !== 'string' || !Array.isArray(dest) || dest.length === 0) throw new Error(`${file}:${i + 1}: a case holds id, langue, demande and attendu.destinations`);
    if (folder !== 'mountain-hut' && !BENCHES.has(folder)) throw new Error(`${file}:${i + 1}: dossier ${folder} is neither mountain-hut nor a bench (${[...BENCHES.keys()].join(', ')})`);
    return { id: c.id, language: c.langue, request: c.demande, folder, right: dest.map((/** @type {string} */ d) => (folder === 'mountain-hut' ? d : d.replace(':', '/'))) };
  });
  const splitFile = join(dirname(file), 'split.tsv');
  /** @type {Map<string, string>} */
  const half = new Map();
  if (existsSync(splitFile)) {
    for (const r of readTsv(splitFile).rows) half.set(r.id, r.set);
  } else {
    /** @type {Map<string, number>} */
    const rank = new Map();
    for (const c of cases) {
      const n = (rank.get(c.language) ?? 0) + 1;
      rank.set(c.language, n);
      half.set(c.id, n % 2 === 1 ? 'tuning' : 'judging');
    }
  }
  const missing = cases.filter((c) => half.get(c.id) !== 'tuning' && half.get(c.id) !== 'judging');
  if (missing.length > 0) throw new Error(`${splitFile}: no set tuning or judging for ${missing.map((c) => c.id).join(', ')}`);
  return cases.map((c) => ({ ...c, half: /** @type {string} */ (half.get(c.id)) }));
}

/** The check of data/readings.tsv that a logged run of the gate of finding writes. */
export const REPLAY_CHECK = 'case:bench/replay-find';

/**
 * The logged runs of the gate of finding among the lines of data/readings.tsv, each with its line and the members of
 * its environment (set, finder, code). @param {string[]} lines the lines of the file, its header among them
 */
export function heldOutRuns(lines) {
  const body = lines.filter((l) => l !== '' && !l.startsWith('#'));
  const columns = (body.shift() ?? '').split('\t');
  const [check, environment] = [columns.indexOf('check'), columns.indexOf('environment')];
  if (check < 0 || environment < 0) throw new Error(`data/readings.tsv has no column check or environment: its header is ${columns.join(', ')}`);
  return body.map((l) => l.split('\t')).filter((cells) => cells[check] === REPLAY_CHECK).map((cells, i) => ({
    line: cells.join('\t'), run: i + 1, cells: Object.fromEntries(columns.map((c, j) => [c, cells[j]])),
    env: Object.fromEntries(cells[environment].split(' ').map((kv) => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)])),
  }));
}

/**
 * What is wrong with the logged runs of the gate of finding: a run whose finder the register does not hold under the
 * digest of its constants (its subject) was not written by the runner for that finder (a changed constant gives
 * another name), or the finder left.
 * @param {string} text data/readings.tsv @param {{ name: string, constants: string }[]} finders the register
 * @returns {string[]}
 */
export function heldOutLogProblems(text, finders) {
  return heldOutRuns(text.split('\n')).flatMap(({ run, env, cells }) => {
    const row = finders.find((f) => f.name === env.finder);
    return row && row.constants === cells.subject ? [] : [`data/readings.tsv, run ${run} of ${REPLAY_CHECK}: ${env.finder} ${cells.subject} is no finder of data/finders.tsv under that digest`];
  });
}

/**
 * The earlier logged run of a set, as its line of data/readings.tsv, or null; the member set of its environment
 * names the set. @param {string[]} lines the lines of the file, its header among them @param {string} set
 */
export function earlierRunOf(lines, set) {
  return heldOutRuns(lines).find((r) => r.env.set === set)?.line ?? null;
}

/**
 * The held-out split, one set per request for both benches, so that no request is tuned on in one bench and held out
 * in the other: the requests of routage-echelle (which holds those of trouver-reperes) are grouped by language and
 * kept in file order; within each language the odd ranks form the tuning set, the even ranks the held-out set.
 * @returns {Map<string, 'tuning' | 'held-out'>}
 */
export function splitRule() {
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Map<string, 'tuning' | 'held-out'>} */
  const split = new Map();
  for (const r of requestsOf('routage-echelle')) {
    const rank = (seen.get(r.language) ?? 0) + 1;
    seen.set(r.language, rank);
    split.set(r.id, rank % 2 === 1 ? 'tuning' : 'held-out');
  }
  return split;
}

/**
 * Reads a TSV of the benches: lines starting with `#` say what the file is and how it was written; the first other
 * line names the columns. @param {string} file
 */
export function readTsv(file) {
  const lines = readFileSync(file, 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const columns = (lines.shift() ?? '').split('\t');
  return {
    columns,
    rows: lines.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [columns[i] ?? `column ${i + 1}`, v]))),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The folder searched.

/** A JSON string is a YAML scalar. @param {unknown} s */
const q = (s) => JSON.stringify(String(s ?? ''));
/** @param {unknown} v @returns {string[]} */
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);

/** @param {string} root @param {string} rel @param {string[]} lines */
function write(root, rel, lines) {
  const file = join(root, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, lines.join('\n'));
}

/** @param {any} a @param {string} label */
function agentLines(a, label) {
  return [
    '---', 'schema_version: base.resource.v1', `id: ${a.id}`, 'type: agent', `title: ${q(a.title)}`, `description: ${q(a.description || a.title)}`,
    'scope: team', 'status: active', 'sensitivity: internal', `use_when: ${q(a.use_when)}`, 'keywords:', ...(list(a.keywords).length ? list(a.keywords) : [a.id]).map((k) => `  - ${q(k)}`), '---', '',
    `# ${a.title}`, '', `**Quand ce fichier est chargé, agis comme l'assistant «${a.title}» de ${label}.**`, '', a.description || '', '',
    '## Ce que tu ne fais jamais', '', '- Décider à la place de la personne responsable: tu prépares, elle valide.', '',
  ];
}

/** @param {any} p @param {string} id */
function processLines(p, id) {
  const ex = list(p.examples);
  const ev = list(p.avoid_when);
  const kw = list(p.keywords).length ? list(p.keywords) : [id.split('-')[0]];
  return [
    '---', 'schema_version: base.resource.v1', `id: ${id}`, 'type: process', `title: ${q(p.title)}`, `description: ${q(p.description || p.title)}`,
    'scope: team', 'status: active', 'sensitivity: internal', `use_when: ${q(p.use_when)}`,
    'keywords:', ...kw.map((k) => `  - ${q(k)}`),
    ...(ex.length || ev.length ? ['routing:'] : []),
    ...(ex.length ? ['  examples:', ...ex.map((e) => `    - ${q(e)}`)] : []),
    ...(ev.length ? ['  avoid_when:', ...ev.map((e) => `    - ${q(e)}`)] : []),
    '---', '', `# ${p.title}`, '', p.description || '', '', '## Étapes', '',
    ...list(p.etapes).map((e, i) => `${i + 1}. ${e}`), '',
    '## Ce que tu ne fais jamais', '', '- Exécuter sans validation de la personne responsable.', '',
  ];
}

/**
 * Writes one root as a 1.x folder at `dest`, as line 1 writes it. An id held by two trades of the root takes the
 * trade as a suffix, in every trade that holds it. Returns the number of ways of working written.
 * @param {string} root @param {string} dest
 */
function writeRoot1(root, dest) {
  const label = LABELS.get(root) ?? '';
  const profiles = JSON.parse(readFileSync(join(ROUTING, 'terrain/profils.json'), 'utf8'));
  const trades = Object.keys(profiles).filter((k) => k.startsWith(`${root}:`)).map((k) => k.split(':')[1]);
  const sources = trades.map((t) => [t, JSON.parse(readFileSync(join(ROUTING, 'terrain/fiches', root, `${t}.json`), 'utf8'))]);
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const [, s] of sources) for (const p of s.fiches) count.set(p.id, (count.get(p.id) ?? 0) + 1);
  let written = 0;
  for (const [trade, s] of sources) {
    if (s.agent?.id !== trade) throw new Error(`${ROUTING}/terrain/fiches/${root}/${trade}.json: the agent is not ${trade}`);
    write(dest, `.ai/agents/${trade}/AGENT.md`, agentLines(s.agent, label));
    for (const p of s.fiches) {
      const id = (count.get(p.id) ?? 0) > 1 ? `${p.id}-${trade}` : p.id;
      write(dest, `.ai/agents/${trade}/skills/processes/${id}/SKILL.md`, processLines(p, id));
      written++;
    }
  }
  write(dest, 'README.md', [`# ${label}: dossier BASE synthétique`, '', 'Entité inventée du Groupe Arvelin, construite pour le banc de routage à grande échelle.', '']);
  return written;
}

/**
 * Writes the folder searched for a bench at `dest` (which must not exist). `convert(from, to)` converts the 1.x folder
 * `from` into the new folder `to`. The root of `dest` is the root that the converter writes for the first root of the
 * bench, retitled `Groupe Arvelin`; every converted root is a part named by its root id, whose face keeps its title
 * line only (its `BASE:` line and the head text belong to the root of `dest`) and whose `CLAUDE.md` is left out.
 * `work` is a folder for the 1.x folders and the conversions; the caller removes it.
 * @param {string} name @param {string} dest @param {string} work @param {(from: string, to: string) => void} convert
 */
export function writeFolder(name, dest, work, convert) {
  if (existsSync(dest)) throw new Error(`${dest} exists: the folder searched is written into a new folder`);
  const { roots, entries } = benchOf(name);
  let written = 0;
  for (const root of roots) {
    written += writeRoot1(root, join(work, '1', root));
    convert(join(work, '1', root), join(work, 'converted', root));
  }
  if (written !== entries) throw new Error(`${name}: ${written} ways of working written, the bench holds ${entries}`);
  mkdirSync(dest, { recursive: true });
  const head = readFileSync(join(work, 'converted', roots[0], 'AGENTS.md'), 'utf8').split('\n');
  writeFileSync(join(dest, 'AGENTS.md'), ['# Groupe Arvelin', ...head.slice(1)].join('\n'));
  // A converter writes a CLAUDE.md only where the folder it read held a generated one: that of draft 1 does, this tree's does not
  // (program 9.2, a harness file is `connect`'s). Either way it is a harness file, never a thing searched.
  const claude = join(work, 'converted', roots[0], 'CLAUDE.md');
  if (existsSync(claude)) renameSync(claude, join(dest, 'CLAUDE.md'));
  for (const root of roots) {
    const part = join(work, 'converted', root);
    rmSync(join(part, 'CLAUDE.md'), { force: true });
    const face = join(part, 'AGENTS.md');
    writeFileSync(face, `${readFileSync(face, 'utf8').split('\n')[0]}\n`);
    renameSync(part, join(dest, root));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The two files the gate of finding reads in each bench folder: split.tsv and baseline-draft-1.tsv.

export const WRITE_COMMAND = 'node test/bench/baseline-draft-1.mjs --write';
// The three modes of the find of draft 1, each run with `--all` on the same words: `--rank` is the comparator of the gate of
// finding; `--any` and the Boolean mode (every word held) are kept beside it as history.
/** @type {[string, string[]][]} */
export const MODES = [['', ['--rank', '--all']], ['-any', ['--any', '--all']], ['-boolean', ['--all']]];
export const BASELINE_COLUMNS = ['id', 'set', 'language', 'kind', 'right', ...MODES.flatMap(([m]) => [`rows${m}`, `rank${m}`])];

/** The text of split.tsv for a bench: its requests in file order, each with its set. @param {string} name */
export function splitText(name) {
  const split = splitRule();
  return [
    '# The held-out split of the gate of finding, fixed before the first tuning run. One set per request for both benches:',
    '# the requests of routage-echelle, grouped by language and kept in the order of cas/cas.jsonl; in each language the odd',
    '# ranks are tuning and the even ranks held-out. trouver-reperes, whose requests are among them, takes the set of each.',
    `# Written by: ${WRITE_COMMAND}`,
    ['id', 'language', 'set'].join('\t'),
    ...requestsOf(name).map((r) => [r.id, r.language, split.get(r.id)].join('\t')),
    '',
  ].join('\n');
}

/** The ways of working of a bench, counted in the JSON of its cards. @param {string} name */
function entriesOf(name) {
  const profiles = JSON.parse(readFileSync(join(ROUTING, 'terrain/profils.json'), 'utf8'));
  let n = 0;
  for (const root of benchOf(name).roots) {
    for (const key of Object.keys(profiles).filter((k) => k.startsWith(`${root}:`))) {
      n += JSON.parse(readFileSync(join(ROUTING, 'terrain/fiches', root, `${key.split(':')[1]}.json`), 'utf8')).fiches.length;
    }
  }
  return n;
}

/**
 * What is wrong with the recorded files of a bench, each problem a sentence naming the file and the command. It reads
 * the files and the bench, and runs no program: split.tsv must be the split of the rule, and baseline-draft-1.tsv must hold
 * one row per request and kind of query, in order, with the right entries of the bench and places that are numbers.
 * @param {string} name @returns {string[]}
 */
export function recordedProblems(name) {
  const dir = benchDir(name);
  if (!existsSync(dir)) return [`${dir} is missing: the bench of line 1 is not in the repository`];
  const bench = benchOf(name);
  /** @type {string[]} */
  const problems = [];
  const requests = requestsOf(name);
  if (requests.length !== bench.requests) problems.push(`${name}: ${requests.length} requests with a route, the bench holds ${bench.requests}`);
  const entries = entriesOf(name);
  if (entries !== bench.entries) problems.push(`${name}: ${entries} ways of working, the bench holds ${bench.entries}`);
  const splitFile = join(dir, 'split.tsv');
  if (!existsSync(splitFile) || readFileSync(splitFile, 'utf8') !== splitText(name)) problems.push(`${splitFile} is not the split of the rule. Run: ${WRITE_COMMAND}`);
  return [...problems, ...baselineProblems(name, requests)];
}

/** @param {string} name @param {Request[]} requests @returns {string[]} */
function baselineProblems(name, requests) {
  const file = join(benchDir(name), 'baseline-draft-1.tsv');
  if (!existsSync(file)) return [`${file} is missing. Run: ${WRITE_COMMAND}`];
  if (!/^# Program: draft 1, commit [0-9a-f]{40}/m.test(readFileSync(file, 'utf8'))) return [`${file} does not name the commit of the program that wrote it`];
  const { columns, rows } = readTsv(file);
  if (columns.join('\t') !== BASELINE_COLUMNS.join('\t')) return [`${file}: the columns are ${columns.join(', ')}, not ${BASELINE_COLUMNS.join(', ')}`];
  const split = splitRule();
  const want = benchOf(name).kinds.flatMap((kind) => requests.map((r) => ({ kind, r })));
  if (rows.length !== want.length) return [`${file}: ${rows.length} rows, ${want.length} expected (one per request and kind of query). Run: ${WRITE_COMMAND}`];
  /** @type {string[]} */
  const problems = [];
  want.forEach(({ kind, r }, i) => {
    const row = rows[i];
    const head = [r.id, split.get(r.id), r.language, kind, r.right.join(',')].join('\t');
    if (BASELINE_COLUMNS.slice(0, 5).map((c) => row[c]).join('\t') !== head) problems.push(`${file}: row ${i + 1} is not ${head}`);
    for (const [m] of MODES) {
      const [n, place] = [row[`rows${m}`], row[`rank${m}`]];
      if (/^\d+$/.test(n) && (place === '-' || (/^[1-9]\d*$/.test(place) && Number(place) <= Number(n)))) continue;
      problems.push(`${file}: row ${i + 1} (${r.id}, ${kind}): rank${m} ${place} is no place among rows${m} ${n}`);
    }
  });
  return problems;
}
