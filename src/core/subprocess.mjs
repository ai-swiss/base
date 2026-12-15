// A command run in a process group of its own, so that a time limit or an output past its bound stops every process
// it started and leaves no orphan; and the call of an external module, one JSON object in and one out.

import { spawn, spawnSync } from 'node:child_process';
import { RefusalError } from './envelope.mjs';
import { childEnv, programFault, resolveProgram } from './programs.mjs';
import { parseStrictJson } from './safe-json.mjs';

// What a script, a module or git may write on each stream before it is stopped (program §2.14, `run`; §7.2, The wire
// form, and failure).
const MAX_CAPTURE_BYTES = 32 * 1024 * 1024;

// How long the answer waits, once the process has ended and was stopped by this function, for the last bytes of its
// streams. A process that left the group (setsid, a daemon) can hold the pipes open after every process of the group
// is gone; the streams are then closed here, and the answer is made with what was read.
const DRAIN_AFTER_STOP_MS = 1000;

// The commands under way, each by the function that stops it: the end of the server stops them all (stopSubprocesses).
const running = new Set();
let stopping = 0;

/**
 * Stop every command under way, as its time limit would, and start none while this stop holds: each answer then comes
 * within DRAIN_AFTER_STOP_MS of the end of its process, which names the signal that stopped it, and a command asked
 * meanwhile is one that did not start. Returns an idempotent release function that lifts the stop once the caller has
 * finished draining (needed when the process continues, as in tests).
 * @returns {() => void}
 */
export function stopSubprocesses() {
  stopping++;
  for (const stopOne of [...running]) stopOne();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    stopping--;
  };
}

/**
 * Run a command in a process group of its own (detached on POSIX), so that stopping it at its time limit stops
 * every process it started and leaves no orphan.
 *
 * The answer says how the process ended, and never puts one end in the place of another: `code` is its exit
 * code, or null where it had none; `signal` is the signal that stopped it, or null; `timedOut`, `overflowed` and
 * `aborted` say that this function stopped it, for its time limit, for writing more than MAX_CAPTURE_BYTES on a
 * stream, or because `abort` was raised (the program itself was asked to stop). A process stopped by stopSubprocesses
 * has none of those, and its signal.
 *
 * The answer is made when both streams are closed, so that every byte written is in it. A process that has ended
 * while its streams stay open (a process it started still holds them) is waited for until the time limit, like one
 * that still runs; once this function has stopped it, the answer waits DRAIN_AFTER_STOP_MS more at most.
 *
 * The program `cmd[0]` is found in the caller's PATH (programs.mjs), never in the folder `root` (by default the
 * working directory `cwd`): one found there, or none found, is a command that did not start, its `error` saying which.
 * @param {string[]} cmd
 * @param {{ cwd?: string, root?: string | null, input?: string | Buffer | null, env?: Record<string, string | undefined>, timeoutMs?: number, abort?: AbortSignal | null }} [options]
 */
export function runSubprocess(cmd, { cwd, root = null, input = null, env = process.env, timeoutMs = 60000, abort = null } = {}) {
  return new Promise((resolvePromise) => {
    const isPosix = process.platform !== 'win32';
    const top = root ?? cwd ?? null;
    const roots = top ? [top] : [];
    if (stopping > 0) {
      resolvePromise(notStarted(Object.assign(new Error('the program is ending'), { code: 'EENDING' }), Buffer.alloc(0), Buffer.alloc(0)));
      return;
    }
    const program = resolveProgram(cmd[0], roots);
    if (program.path === null) {
      const code = { 'not found': 'ENOENT', 'inside the root': 'EINSIDEROOT', 'app execution alias': 'EAPPEXECLINK' }[program.fault];
      const error = Object.assign(new Error(programFault(cmd[0], program)), { code });
      resolvePromise(notStarted(error, Buffer.alloc(0), Buffer.alloc(0)));
      return;
    }
    let child;
    try {
      child = spawn(program.path, cmd.slice(1), {
        cwd,
        env: childEnv(env, roots),
        detached: isPosix,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      resolvePromise(notStarted(err, Buffer.alloc(0), Buffer.alloc(0)));
      return;
    }

    let settled = false;
    /** @type {'time' | 'output' | 'end' | 'abort' | null} */
    let stopReason = null; // first reason this function stopped the process; never overwritten once set
    /** @type {{ code: number | null, signal: NodeJS.Signals | null } | null} */
    let ended = null; // { code, signal } once the process has exited
    let drainTimer = null;

    const killTree = () => {
      if (!child.pid) return;
      if (isPosix) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          if (ended === null) {
            try { child.kill('SIGKILL'); } catch { /* the process has ended already */ }
          }
        }
        return;
      }
      if (ended !== null) return;
      const failure = stopWindowsTree(child.pid, roots);
      if (failure === null || ended !== null || !isRunning(child.pid)) return;
      // The tree was not stopped: the process itself is, and the processes it started may run on, which is said.
      try { child.kill('SIGKILL'); } catch { /* the process has ended already */ }
      process.stderr.write(`base: the processes that ${cmd[0]} started may still run: ${failure}\n`);
    };
    // Once stopped and ended, the answer waits for the streams a bounded time only.
    const drainThenSettle = () => {
      if (stopReason === null || ended === null || drainTimer !== null) return;
      const end = ended;
      drainTimer = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
        settle(end);
      }, DRAIN_AFTER_STOP_MS);
    };
    /** @param {'time' | 'output' | 'end' | 'abort'} why */
    const stop = (why) => {
      if (settled || stopReason !== null) return;
      stopReason = why;
      clearTimeout(timer);
      killTree();
      drainThenSettle();
    };
    const stopAtEnd = () => stop('end');
    running.add(stopAtEnd);

    const out = capture(child.stdout, () => stop('output'));
    const err = capture(child.stderr, () => stop('output'));
    const timer = setTimeout(() => stop('time'), timeoutMs);
    const onAbort = () => stop('abort');
    if (abort?.aborted) onAbort();
    else abort?.addEventListener('abort', onAbort, { once: true });

    const settle = ({ code, signal }) => {
      if (settled) return;
      settled = true;
      running.delete(stopAtEnd);
      clearTimeout(timer);
      abort?.removeEventListener('abort', onAbort);
      if (drainTimer !== null) clearTimeout(drainTimer);
      resolvePromise({
        started: true, error: null, code, signal: signal ?? null, stdout: out.bytes(), stderr: err.bytes(),
        timedOut: stopReason === 'time', overflowed: stopReason === 'output', aborted: stopReason === 'abort',
      });
    };

    child.on('error', (failure) => {
      if (settled) return;
      settled = true;
      running.delete(stopAtEnd);
      clearTimeout(timer);
      abort?.removeEventListener('abort', onAbort);
      if (drainTimer !== null) clearTimeout(drainTimer);
      resolvePromise(notStarted(failure, out.bytes(), err.bytes()));
    });
    child.on('exit', (code, signal) => {
      ended = { code, signal };
      drainThenSettle();
    });
    child.on('close', (code, signal) => settle({ code, signal }));

    // A process that ends before it has read its input closes the pipe: that is no failure of the call.
    child.stdin.on('error', () => {});
    if (input !== null && input !== undefined) {
      child.stdin.end(typeof input === 'string' ? Buffer.from(input, 'utf8') : input);
    } else {
      child.stdin.end();
    }
  });
}

/**
 * Stop the process `pid` and every process it started, on Windows: `taskkill /T /F`, found as every program is (the
 * runtime offers no Job object). Null when taskkill stopped them, else why it did not.
 * @param {number} pid @param {string[]} roots @returns {string | null}
 */
function stopWindowsTree(pid, roots) {
  const taskkill = resolveProgram('taskkill', roots);
  if (taskkill.path === null) return taskkill.fault === 'app execution alias' ? programFault('taskkill', taskkill) : `taskkill ${taskkill.fault}`;
  const r = spawnSync(taskkill.path, ['/PID', String(pid), '/T', '/F'], {
    stdio: 'ignore', env: childEnv(process.env, roots), timeout: 30000, windowsHide: true,
  });
  const error = /** @type {NodeJS.ErrnoException | undefined} */ (r.error);
  if (error) return `taskkill could not start (${error.code ?? error.message})`;
  return r.status === 0 ? null : `taskkill exited ${r.status ?? r.signal}`;
}

/**
 * Whether the process `pid` still runs (signal 0 tests it and sends nothing).
 * @param {number} pid @returns {boolean}
 */
function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The answer for a command that did not start, with what its streams held, if anything. */
function notStarted(error, stdout, stderr) {
  return { started: false, error, code: null, signal: null, stdout, stderr, timedOut: false, overflowed: false, aborted: false };
}

/**
 * What a stream of the process writes, kept up to MAX_CAPTURE_BYTES. The chunk that would pass the bound is not kept,
 * and `onOverflow` is called, once for each such chunk. `bytes()` gives what was kept.
 */
function capture(stream, onOverflow) {
  const chunks = [];
  let length = 0;
  stream.on('data', (chunk) => {
    if (length + chunk.length > MAX_CAPTURE_BYTES) {
      onOverflow();
      return;
    }
    length += chunk.length;
    chunks.push(chunk);
  });
  // A stream closed by this function after the process was stopped may report the close as an error: what was read
  // stands, and the answer says why the process was stopped.
  stream.on('error', () => {});
  return { bytes: () => Buffer.concat(chunks) };
}

/**
 * Invoke a BASE external module (`finding`, `conversation`, `verifier:<id>`) and return its answer, one JSON object.
 * Every failure is a refusal R08 with the cause of program §7.2. What the module wrote on its standard error is
 * passed to the program's own, whatever the end.
 */
export async function invokeModule(moduleName, cmd, payloadObj, { cwd, root = null, timeoutMs }) {
  const inputStr = JSON.stringify(payloadObj) + '\n';
  const res = await runSubprocess(cmd, { cwd, root, input: inputStr, timeoutMs });

  if (res.stderr.length > 0) {
    process.stderr.write(res.stderr);
  }

  if (!res.started) {
    throw new RefusalError('R08', 'not started', moduleName);
  }
  if (res.timedOut) {
    const secs = Math.max(1, Math.round(timeoutMs / 1000));
    throw new RefusalError('R08', 'time limit', `${moduleName} ${secs}`);
  }
  // An output stopped at its bound is no JSON object the program has read (program §7.2).
  if (res.overflowed) {
    throw new RefusalError('R08', 'answer not JSON', moduleName);
  }
  // A module stopped by a signal has no exit code: the argument names the signal in its place.
  if (res.code !== 0) {
    throw new RefusalError('R08', 'code', `${moduleName} ${res.code ?? res.signal}`);
  }

  let parsed;
  try {
    parsed = parseStrictJson(res.stdout.toString('utf8'));
  } catch {
    throw new RefusalError('R08', 'answer not JSON', moduleName);
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new RefusalError('R08', 'answer not JSON', moduleName);
  }

  return parsed;
}
