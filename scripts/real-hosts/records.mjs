// The relay log of a run read back as MCP messages: what each session of the server was asked and answered. A line
// that is not JSON is kept as such and reported, never dropped.

import { existsSync, readFileSync } from 'node:fs';

/**
 * @typedef {{ pid: number, t: number, dir: string, line: string }} RelayLine
 * @typedef {{ pid: number, start: number, asked: any[], answers: Map<unknown, any>, notJson: string[], stderr: string[], exit: string | null }} Session
 */

/**
 * The sessions of the relay log, in the order they started; with `since`, only those started at or after it.
 * @param {string} file @param {number} [since]
 * @returns {Session[]}
 */
export function readSessions(file, since = 0) {
  if (!existsSync(file)) return [];
  /** @type {Map<number, Session>} */
  const byPid = new Map();
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    if (raw === '') continue;
    /** @type {RelayLine} */
    const l = JSON.parse(raw);
    if (l.dir === 'start') byPid.set(l.pid, { pid: l.pid, start: l.t, asked: [], answers: new Map(), notJson: [], stderr: [], exit: null });
    const s = byPid.get(l.pid);
    if (!s) throw new Error(`${file}: a line of the process ${l.pid} comes before its start line`);
    if (l.dir === 'err') s.stderr.push(l.line);
    else if (l.dir === 'exit') s.exit = l.line;
    else if (l.dir === 'in' || l.dir === 'out') readMessage(s, l);
  }
  return [...byPid.values()].filter((s) => s.start >= since);
}

/** @param {Session} s @param {RelayLine} l */
function readMessage(s, l) {
  let msg;
  try {
    msg = JSON.parse(l.line);
  } catch {
    s.notJson.push(`${l.dir}: ${l.line}`);
    return;
  }
  if (l.dir === 'in' && typeof msg?.method === 'string') s.asked.push(msg);
  else if (l.dir === 'out' && msg && 'id' in msg) s.answers.set(msg.id, msg);
}

/**
 * The methods the host asked in these sessions, each once, in the order first asked.
 * @param {Session[]} sessions
 */
export function methodsAsked(sessions) {
  return [...new Set(sessions.flatMap((s) => s.asked.map((m) => m.method)))];
}

/**
 * The answer to the first request of a method in these sessions, or null.
 * @param {Session[]} sessions @param {string} method
 */
export function answerTo(sessions, method) {
  for (const s of sessions) {
    const asked = s.asked.find((m) => m.method === method && 'id' in m);
    if (asked) return s.answers.get(asked.id) ?? null;
  }
  return null;
}

/**
 * The calls of tools the host made in these sessions: the name, the arguments, whether the server answered with a
 * result (a refusal of BASE is one) and whether that answer is an error.
 * @param {Session[]} sessions
 */
export function toolCalls(sessions) {
  return sessions.flatMap((s) => s.asked.filter((m) => m.method === 'tools/call').map((m) => {
    const a = s.answers.get(m.id);
    return { name: m.params?.name, arguments: m.params?.arguments, answered: Boolean(a && 'result' in a), error: !a || 'error' in a || a.result?.isError === true };
  }));
}

/**
 * The last sentence of a text: what follows the last sentence end that is not its own end.
 * @param {string} text
 */
export function lastSentence(text) {
  const trimmed = text.trimEnd();
  const ends = [...trimmed.matchAll(/[.!?]["'»)\]]?\s+/g)];
  const from = ends.length === 0 ? 0 : /** @type {number} */ (ends[ends.length - 1].index) + ends[ends.length - 1][0].length;
  return trimmed.slice(from);
}

/**
 * A quote and a sentence compared as a reader sees them: white space collapsed, the marks of code and of quotation
 * a model may drop or add taken away.
 * @param {string} quote @param {string} sentence
 */
export function sameSentence(quote, sentence) {
  const plain = (/** @type {string} */ s) => s.replace(/[`"“”«»]/g, '').replace(/\s+/g, ' ').trim();
  return plain(quote) === plain(sentence);
}
