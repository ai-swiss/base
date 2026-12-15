// The one way the simulation bench calls the program: `node dist/base.mjs -C <folder> --json <args>`, within a time
// limit, its answer read as JSON. A call that runs past the limit, or that prints no JSON, fails with a sentence that
// names the command, its exit and the first line it printed: a bare `Unexpected end of JSON input` names nothing.

import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const BASE_PROGRAM = join(ROOT, 'dist/base.mjs');

// `base` is a local deterministic program that bounds its own children; a call that takes a minute is stuck.
export const CALL_TIMEOUT_MS = 60000;

function commandOf(args) {
  return `base ${args.join(' ')}`;
}

function firstLine(stdout, stderr) {
  return `${stderr || ''}${stdout || ''}`.split('\n').find((l) => l.trim()) || 'nothing printed';
}

/** The answer of one call: `{ status, json, stdout, stderr }`, or an Error whose message names the call. */
function answerOf(args, { status, signal, stdout, stderr, error }, timeoutMs) {
  if (error && error.code === 'ETIMEDOUT') throw new Error(`${commandOf(args)} did not end within ${timeoutMs / 1000} s`);
  if (error) throw new Error(`${commandOf(args)} could not be started: ${error.message}`);
  try {
    return { status, json: JSON.parse(stdout), stdout, stderr };
  } catch {
    throw new Error(`${commandOf(args)} gave no JSON (exit ${status ?? signal}): ${firstLine(stdout, stderr)}`);
  }
}

/**
 * The client of the program on one folder. `program` is the file that Node runs, dist/base.mjs unless a test puts a
 * stand-in there.
 */
export function baseClient(cwd, { program = BASE_PROGRAM, timeoutMs = CALL_TIMEOUT_MS } = {}) {
  const argv = (args) => [program, '-C', cwd, '--json', ...args];

  /** One call, waited for. */
  function call(args, { input } = {}) {
    const r = spawnSync(process.execPath, argv(args), { encoding: 'utf8', input, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
    return answerOf(args, r, timeoutMs);
  }

  /** One call that runs beside others (two writers in a race). It settles once, whatever the child does. */
  function callAsync(args, { input } = {}) {
    return new Promise((settleOk, settleFail) => {
      const child = spawn(process.execPath, argv(args), { stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
      child.stdout.on('data', (c) => { stdout += c.toString('utf8'); });
      child.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
      child.on('error', (error) => { clearTimeout(timer); settleFail(new Error(`${commandOf(args)} could not be started: ${error.message}`)); });
      child.on('close', (status, signal) => {
        clearTimeout(timer);
        try {
          settleOk(answerOf(args, { status, signal, stdout, stderr, error: timedOut ? { code: 'ETIMEDOUT' } : null }, timeoutMs));
        } catch (err) {
          settleFail(err);
        }
      });
      child.stdin.on('error', () => {});
      child.stdin.end(input ?? '');
    });
  }

  /**
   * A change of edit lines, shown by `change --edits -` then kept with the witness of that print and the same edits;
   * a print or a keep that does not exit 0 fails.
   */
  function changeKeep(lines) {
    const input = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
    const preview = call(['change', '--edits', '-'], { input });
    if (preview.json.exit !== 0 || !preview.json.result?.witness) throw new Error(`base change --edits - (print): ${preview.stdout}`);
    const committed = call(['keep', preview.json.result.witness, '--edits', '-'], { input });
    if (committed.json.exit !== 0) throw new Error(`base keep <witness> --edits -: ${committed.stdout}`);
    return { preview: preview.json, committed: committed.json };
  }

  return { cwd, call, callAsync, changeKeep, json: (args, opts) => call(args, opts).json };
}
