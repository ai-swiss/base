// The bind of `serve --http`: a loopback address or a Unix socket, and nothing else. The server never listens where
// another machine can reach it; the network route is a gateway that terminates TLS in front of such a bind
// (CONCEPTION 4.2, The HTTP door).

import { existsSync, lstatSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, posix } from 'node:path';
import { RefusalError, refusalWithHint } from '../core/envelope.mjs';
import { unlinkSafe } from '../core/fsport.mjs';

/**
 * @typedef {{ kind: 'port', host: string, port: number, shown: string } | { kind: 'socket', path: string, shown: string } | { kind: 'pipe', path: string, shown: string }} HttpBind
 */

/** Local-only Windows named pipe (`\\.\pipe\<name>`): never a remote host, no empty or dot-traversal segments. */
const NAMED_PIPE_RE = /^\\\\\.\\pipe\\([A-Za-z0-9._-]+(?:\\[A-Za-z0-9._-]+)*)$/;

/** Whether `text` is a valid local Windows named pipe path. */
function isLocalNamedPipe(/** @type {string} */ text) {
  const m = NAMED_PIPE_RE.exec(text);
  return Boolean(m && !m[1].split('\\').some((s) => s === '.' || s === '..'));
}

/**
 * The bind of `--http`: a port on 127.0.0.1, a loopback address with a port (`127.0.0.1:8080`, any address of
 * 127.0.0.0/8, `[::1]:8080`), the absolute path of a Unix socket (non-Windows), or a local Windows named pipe
 * (`\\.\pipe\<name>` on Windows). Any other value is refused at start with R01 `form`.
 * @param {string | number} raw @param {{ platform?: string }} [opts]
 * @returns {HttpBind}
 */
export function parseHttpBind(raw, { platform = process.platform } = {}) {
  const refuse = () => new RefusalError('R01', 'form', String(raw));
  const portOf = (/** @type {string} */ text) => {
    if (!/^[1-9]\d{0,4}$/.test(text)) throw refuse();
    const n = Number(text);
    if (n < 1024 || n > 65535) throw refuse();
    return n;
  };
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) throw refuse();
    return { kind: 'port', host: '127.0.0.1', port: portOf(String(raw)), shown: `127.0.0.1:${raw}` };
  }
  const text = String(raw);
  if (/^\d+$/.test(text)) {
    const port = portOf(text);
    return { kind: 'port', host: '127.0.0.1', port, shown: `127.0.0.1:${port}` };
  }
  const v4 = /^(127)\.(\d{1,3})\.(\d{1,3})\.(\d{1,3}):(\d+)$/.exec(text);
  if (v4) {
    if (v4.slice(1, 5).some((o) => Number(o) > 255 || (o.length > 1 && o.startsWith('0')))) throw refuse();
    const host = v4.slice(1, 5).join('.');
    const port = portOf(v4[5]);
    return { kind: 'port', host, port, shown: `${host}:${port}` };
  }
  const v6 = /^\[::1\]:(\d+)$/.exec(text);
  if (v6) {
    const port = portOf(v6[1]);
    return { kind: 'port', host: '::1', port, shown: `[::1]:${port}` };
  }
  if (platform === 'win32' && isLocalNamedPipe(text)) return { kind: 'pipe', path: text, shown: text };
  if (platform !== 'win32' && posix.isAbsolute(text) && !text.endsWith('/')) return { kind: 'socket', path: text, shown: text };
  throw refuse();
}

/**
 * The folder of a socket must be one only this user can enter, so that no other user reaches the socket while its
 * mode is being set; else the start is refused with R01 `form`.
 * @param {string} socketPath
 */
export function assertPrivateFolder(socketPath) {
  let st;
  try {
    st = lstatSync(dirname(socketPath));
  } catch {
    throw new RefusalError('R04', 'not read', dirname(socketPath));
  }
  const mine = typeof process.getuid !== 'function' || st.uid === process.getuid();
  if (!st.isDirectory() || !mine || (st.mode & 0o077) !== 0) {
    throw refusalWithHint('R01', 'form', socketPath, 'hint serve socket folder');
  }
}

/**
 * Remove the socket file a server stopped without its end left at `socketPath`, which no program listens on: the
 * system would answer the next bind that the address is in use, though nobody holds it. A socket that answers is
 * another server's and stays, and the bind then meets it; an entry that is no socket is never removed. The folder is
 * one only this user can enter (`assertPrivateFolder`), so no other user can swap the entry meanwhile.
 * @param {string} socketPath
 */
export async function clearStaleSocket(socketPath) {
  let st;
  try {
    st = lstatSync(socketPath);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return;
    throw new RefusalError('R04', 'not read', socketPath);
  }
  if (!st.isSocket()) return;
  const answered = await new Promise((done) => {
    const probe = connect(socketPath);
    probe.once('connect', () => { probe.destroy(); done(true); });
    probe.once('error', (/** @type {NodeJS.ErrnoException} */ err) => done(err.code !== 'ECONNREFUSED'));
  });
  if (answered) return;
  // Every write of the program goes through fsport; a file that stays after the unlink refuses the start.
  if (!unlinkSafe(socketPath) && existsSync(socketPath)) throw new RefusalError('R04', 'not read', socketPath);
}
