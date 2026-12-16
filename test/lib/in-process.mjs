// Helpers of the cases that run the server in this process: what it writes on the standard error, kept from the
// terminal and returned, and the end of an HTTP server with its open connections.

/**
 * What `fn` writes on the standard error of this process, kept from the terminal and returned with its value.
 * @template T
 * @param {() => Promise<T> | T} fn
 * @returns {Promise<{ value: T, text: string }>}
 */
export async function captureStderr(fn) {
  const write = process.stderr.write;
  let text = '';
  process.stderr.write = /** @type {any} */ ((/** @type {string | Uint8Array} */ chunk, /** @type {any[]} */ ...rest) => {
    text += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    const cb = rest.find((r) => typeof r === 'function');
    if (cb) cb();
    return true;
  });
  try {
    const value = await fn();
    return { value, text };
  } finally {
    process.stderr.write = write;
  }
}

/**
 * Stop an HTTP server and close every connection it holds, so that the case ends with no socket left.
 * @param {import('node:http').Server} server
 * @returns {Promise<void>}
 */
export function closeServer(server) {
  return new Promise((done) => {
    server.close(() => done());
    server.closeAllConnections();
  });
}
