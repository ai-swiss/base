// The judgement of one host run, common to every probe: the rule of the hosts first (a tool of another server called
// makes the run void), what the host says of the server, the errors the host raised on answers the server gave without
// one, then the probe's own checks.

import { lastSentence, readSessions, toolCalls } from './records.mjs';

/**
 * @typedef {{ name: string, server: string | null, error: boolean, text: string }} HostCall
 * @param {{ host: string, run: any, relayLog: string, since: number, probe: any, instructionsInStore: (db: string) => any }} a
 */
export function judgeRun({ host, run, relayLog, since, probe, instructionsInStore }) {
  const sessions = readSessions(relayLog, since);
  /** @type {HostCall[]} */
  const calls = run.calls;
  const others = calls.filter((c) => c.server !== null && c.server !== 'base');
  const listed = run.servers.map((/** @type {any} */ s) => `${s.name}: ${s.status}`);
  const mine = run.servers.find((/** @type {any} */ s) => s.name === 'base');
  const connected = host === 'claude-code' ? mine?.status === 'connected' : /ready/i.test(mine?.status ?? '');
  const hostSays = [`servers the host lists: ${listed.join('; ') || 'none'}`, ...(run.hostLines ?? []).slice(0, 6)].join(' | ');
  const seen = { sessions, allSessions: readSessions(relayLog), connected, hostSays, text: run.text, hostErrors: hostErrorsOf(calls, sessions) };
  const judged = probe.judge(seen);
  const notJson = sessions.flatMap((s) => s.notJson);
  const checks = [
    { name: 'the host ran to its end', ok: run.status === 0, detail: `exit ${run.status}; ${String(run.stderr).trim().split('\n').slice(0, 3).join(' | ') || 'nothing on its standard error'}` },
    { name: 'no tool of another server is called (H107)', ok: others.length === 0, detail: others.map((c) => `${c.server}: ${c.name}`).join(', ') || `servers listed: ${listed.join('; ')}` },
    { name: 'every line the server wrote is JSON', ok: notJson.length === 0, detail: notJson.slice(0, 3).join(' | ') || `${sessions.length} session(s) relayed` },
    ...judged.checks,
  ];
  if (host === 'cursor') checks.push(storeCheck(run.stores, sessions, instructionsInStore));
  const voided = others.length > 0;
  const pass = !voided && checks.every((c) => c.ok || c.info) && judged.verdict !== 'error' && judged.verdict !== 'fail';
  return { verdict: voided ? 'void' : judged.verdict, pass, checks, called: calls.map((c) => `${c.server ?? 'host'}: ${c.name}${c.error ? ' (error)' : ''}`) };
}

/**
 * The errors the host raised on calls of `base` that the server answered without one, matched call by call in order.
 * @param {HostCall[]} calls @param {import('./records.mjs').Session[]} sessions
 */
function hostErrorsOf(calls, sessions) {
  const served = toolCalls(sessions);
  /** @type {string[]} */
  const errors = [];
  for (const name of new Set(calls.filter((c) => c.server === 'base').map((c) => c.name))) {
    const host = calls.filter((c) => c.server === 'base' && c.name === name);
    const server = served.filter((c) => c.name === name);
    host.forEach((c, i) => {
      if (c.error && server[i] && !server[i].error) errors.push(`${name}: ${c.text.slice(0, 300)}`);
    });
  }
  return errors;
}

/**
 * What the Cursor CLI put in its prompt of the server's instructions, against what the server sent: information, the
 * measure of a cut, never a failure by itself.
 * @param {string[]} stores @param {import('./records.mjs').Session[]} sessions @param {(db: string) => any} read
 */
function storeCheck(stores, sessions, read) {
  const sent = sessions.map((s) => [...s.answers.values()].find((a) => typeof a?.result?.instructions === 'string')).find(Boolean)?.result.instructions ?? null;
  const got = stores.map(read).find((x) => x && x.instructions !== null) ?? null;
  const detail = got === null
    ? `no instructions of base found in ${stores.length} chat store(s)`
    : `chat store: ${got.instructions.length} characters of ${sent?.length ?? '?'} sent; ends ${JSON.stringify(lastSentence(got.instructions).slice(-80))}; namespaces in the prompt: ${got.namespaces.join(', ')}`;
  return { name: 'what the chat store holds of the instructions', ok: got !== null, info: true, detail };
}
