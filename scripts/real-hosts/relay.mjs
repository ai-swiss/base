// The stdio relay a host starts in place of `base serve`: it starts the server, passes every line both ways unchanged,
// and appends each line to a log with its direction, so that a run reads what the host asked and what the server
// answered without trusting the host's own account. The server's standard error is logged and never passed on.

import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

/** The longest a relayed server may live: a host that never ends its session cannot hold the server longer. */
const RELAY_LIMIT_MS = 30 * 60 * 1000;

/**
 * Relay standard input and output between this process and the command, logging each line to `logFile` as
 * `{"pid", "t", "dir": "in" | "out" | "err" | "exit", "line"}`; the process ends with the code of the command.
 * @param {string} logFile @param {string[]} command
 */
export function relay(logFile, command) {
  const log = (/** @type {string} */ dir, /** @type {string} */ line) => appendFileSync(logFile, `${JSON.stringify({ pid: process.pid, t: Date.now(), dir, line })}\n`);
  log('start', command.join(' '));
  const child = spawn(command[0], command.slice(1), { stdio: ['pipe', 'pipe', 'pipe'], timeout: RELAY_LIMIT_MS });
  createInterface({ input: process.stdin }).on('line', (line) => {
    log('in', line);
    child.stdin.write(`${line}\n`);
  }).on('close', () => child.stdin.end());
  createInterface({ input: child.stdout }).on('line', (line) => {
    log('out', line);
    process.stdout.write(`${line}\n`);
  });
  createInterface({ input: child.stderr }).on('line', (line) => log('err', line));
  child.on('error', (err) => {
    log('exit', `the server could not start: ${err.message}`);
    process.exit(2);
  });
  child.on('exit', (code, signal) => {
    log('exit', signal === null ? `code ${code}` : `signal ${signal}`);
    // The callback runs once every line written before it has left, so the host receives the last answer.
    process.stdout.write('', () => process.exit(code ?? 1));
  });
}
