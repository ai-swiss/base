// The differences between the two doors: a vector played once on the command line and once through the server, each
// call's envelope set against the other's, member by member. What a play cannot hold the same on two runs is put in
// one form first: the directory of the play, a date-time, the name of a git commit (its date is in it), the name of a
// temporary message file of git, and the sentences of the product (I.4.1, Members of a result), which two doors may
// word apart. The member `gates` of `at` says where the next call of `run` stops on the door that answers, so it
// differs between two doors by what it is (I.5.3): it is set aside.

/** @typedef {import('./play.mjs').Call} Call */

const DATE_TIME = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z?/g;
const COMMIT = /\b[0-9a-f]{40}\b/g;
const MESSAGE_FILE = /\bmessage\.\d+-[0-9a-f]+\b/g;
const show = (/** @type {any} */ v) => (v === undefined ? 'nothing' : JSON.stringify(v).slice(0, 300));
const isObject = (/** @type {any} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * An envelope with the directory of its play, the date-times and the sentences of the product each in one form.
 * @param {any} e @param {string[]} dirs
 */
function normal(e, dirs) {
  if (!e) return e;
  const text = (/** @type {string} */ s) => dirs.reduce((acc, d) => acc.split(d).join('<dir>'), s).replace(DATE_TIME, '<date-time>').replace(COMMIT, '<commit>').replace(MESSAGE_FILE, '<message file>');
  /** @type {(v: any) => any} */
  const walk = (v) => {
    if (typeof v === 'string') return text(v);
    if (Array.isArray(v)) return v.map(walk);
    if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  const out = walk(e);
  const sentence = '<sentence>';
  if (Array.isArray(out.refusal)) out.refusal[2] = sentence;
  else if (out.refusal && typeof out.refusal === 'object') out.refusal = { ...out.refusal, message: sentence };
  for (const f of Array.isArray(out.findings) ? out.findings : []) if (Array.isArray(f)) f[2] = sentence;
  for (const line of [...(Array.isArray(out.head) ? out.head : []), ...(Array.isArray(out.next) ? out.next : [])]) if (isObject(line) && line.text !== null) line.text = sentence;
  if (isObject(out.result)) out.result = resultInOneForm(out.result, sentence);
  return out;
}

/** A result with its hint and its gates in one form. @param {Record<string, any>} r @param {string} sentence */
function resultInOneForm(r, sentence) {
  const out = { ...r };
  if (typeof out.hint === 'string') out.hint = sentence;
  if (Object.hasOwn(out, 'gates')) out.gates = '<the gates of the door>';
  return out;
}

/**
 * The members where two values differ, as `[pointer, one, other]`; an object whose members are the same in another
 * order differs at its own pointer, by the names of its members.
 * @param {any} a @param {any} b @param {string} path @param {[string, any, any][]} out
 */
function walkDiff(a, b, path, out) {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (isObject(a) && isObject(b)) {
    const before = out.length;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walkDiff(a[k], b[k], `${path}/${k}`, out);
    if (out.length === before) out.push([`${path} (the order of the members)`, Object.keys(a), Object.keys(b)]);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    a.forEach((x, i) => walkDiff(x, b[i], `${path}/${i}`, out));
    return;
  }
  out.push([path === '' ? '(the envelope)' : path, a, b]);
}

/** @typedef {{ calls: Call[], faults: { at: string, message: string }[], error: Error | null }} Played one play of a vector on one door */

/**
 * The lines of difference of one vector: `<id> TAB <step> TAB <call> TAB <member> TAB <command line> TAB <server>`,
 * the calls matched by their step. A call one door made and the other did not, a fault of the answer as a server
 * answer, a step judged wrong against the vector, and a play that failed each give a line of their own.
 * @param {string} id @param {Played} cli @param {Played} server
 * @returns {string[]}
 */
export function differencesOf(id, cli, server) {
  const rows = [...callRows(cli, server), ...faultRows(cli, server)];
  if (cli.error || server.error) rows.push(['-', '-', '(the play)', ended(cli.error), ended(server.error)]);
  return rows.map((r) => [id, ...r].join('\t'));
}

/** The lines of a failure, the envelope it quotes left out, on one line. @param {string} m */
const oneLine = (m) => m.split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('the envelope:')).join(' | ').slice(0, 600);
/** @param {Error | null} e */
const ended = (e) => (e ? oneLine(e.message) : 'played to its end');

/**
 * The rows of the calls: each call of one door against the call of the same step on the other.
 * @param {Played} cli @param {Played} server
 * @returns {string[][]}
 */
function callRows(cli, server) {
  const byAt = (/** @type {Played} */ p) => new Map(p.calls.map((c) => [c.at, c]));
  const [mine, theirs] = [byAt(cli), byAt(server)];
  const rows = [];
  for (const at of new Set([...mine.keys(), ...theirs.keys()])) {
    const [c, s] = [mine.get(at), theirs.get(at)];
    // A word with white space or a quote is written as a JSON string, so that a row stays one line.
    const words = ['base', .../** @type {Call} */ (c ?? s).words.map((w) => (/[\s"]/.test(w) ? JSON.stringify(w) : w))].join(' ');
    if (!c || !s) {
      rows.push([at, words, '(the call)', c ? 'answered' : 'not made', s ? 'answered' : 'not made']);
      continue;
    }
    for (const fault of s.door) rows.push([at, words, '(the server answer)', '-', fault]);
    /** @type {[string, any, any][]} */
    const diffs = [];
    walkDiff(normal(c.envelope, c.dirs), normal(s.envelope, s.dirs), '', diffs);
    for (const [member, one, other] of diffs) rows.push([at, words, member, show(one), show(other)]);
  }
  return rows;
}

/**
 * The rows of the steps that a door played and judged wrong against the vector.
 * @param {Played} cli @param {Played} server
 * @returns {string[][]}
 */
function faultRows(cli, server) {
  const faults = (/** @type {Played} */ p) => new Map(p.faults.map((f) => [f.at, oneLine(f.message)]));
  const [mine, theirs] = [faults(cli), faults(server)];
  return [...new Set([...mine.keys(), ...theirs.keys()])].map((at) => [at, '-', '(judged against the vector)', mine.get(at) ?? 'holds', theirs.get(at) ?? 'holds']);
}
