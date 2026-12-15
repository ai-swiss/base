// The calls of one HTTP server, its response drain and its end (program §4.5, The end). A call reads the folder
// synchronously, so a signal is seen only once that reading ends: one call starts per turn of the event loop, after
// the signals and the requests that came while the previous one read, and once the server stops every waiting call is
// refused in the same turn and no later call starts.

// Once the server is ending, a stalled reader that stops pulling a large response gets at most this long to flush
// before its connection is closed; an in-flight write itself has already finished before `written` runs.
const DRAIN_AFTER_STOP_MS = 1000;

/** One turn of the event loop: what the system has signalled meanwhile (a signal, a request) is handled first. */
export const nextTurn = () => new Promise((done) => setImmediate(done));

/** Track `p` inside `admitted` until it settles, returning `p` unchanged. */
function trackIn(/** @type {Set<Promise<void>>} */ admitted, /** @type {Promise<void>} */ p) {
  const settled = p.catch(() => {});
  admitted.add(settled);
  settled.then(() => admitted.delete(settled));
  return p;
}

/** Drain every waiting callback in `queue`. @param {Array<() => void>} queue */
function drainAll(queue) {
  while (queue.length > 0) /** @type {() => void} */ (queue.shift())();
}

export function createCallGate({ maxInFlight = Infinity } = {}) {
  let stopped = false;
  let scheduled = false;
  /** @type {Array<() => void>} */
  const queue = [];
  /** @type {Set<Promise<void>>} */
  const admitted = new Set();
  /** @type {Set<() => void>} */
  const stopListeners = new Set();

  const pump = () => {
    scheduled = false;
    if (stopped) { drainAll(queue); return; }
    const next = queue.shift();
    if (next) next();
    if (queue.length > 0 && !scheduled) { scheduled = true; setImmediate(pump); }
  };

  return {
    /** Register a callback invoked once when `stop()` runs; returns an unsubscribe function. @param {() => void} fn */
    onStop(fn) {
      if (stopped) { fn(); return () => {}; }
      stopListeners.add(fn);
      return () => stopListeners.delete(fn);
    },
    /** On its turn, `call`, or `refuse` once the server has stopped or reached `maxInFlight`. @param {() => Promise<void>} call @param {() => Promise<void>} refuse */
    run(call, refuse) {
      if (stopped || admitted.size >= maxInFlight) return trackIn(admitted, Promise.resolve().then(refuse));
      /** @type {() => void} */
      let start = () => {};
      const ran = new Promise((resolve, reject) => {
        start = () => Promise.resolve().then(() => (stopped ? refuse() : call())).then(resolve, reject);
      });
      queue.push(start);
      if (!scheduled) { scheduled = true; setImmediate(pump); }
      return trackIn(admitted, ran);
    },
    /** No call starts any more: every call waiting is refused in this turn, and every later call at once. */
    stop() {
      if (stopped) return;
      stopped = true;
      for (const fn of [...stopListeners]) fn();
      stopListeners.clear();
      drainAll(queue);
    },
    /** Resolves once every call admitted has answered, run or refused. */
    async drained() {
      while (admitted.size > 0) await Promise.all([...admitted]);
    },
  };
}

/**
 * Resolves once the answer is handed to the system, its connection is gone, or `DRAIN_AFTER_STOP_MS` passes after the
 * server starts ending.
 * @param {import('node:http').ServerResponse} res @param {ReturnType<typeof createCallGate>} calls
 */
export function written(res, calls) {
  if (res.writableFinished || res.destroyed) return Promise.resolve();
  return /** @type {Promise<void>} */ (new Promise((done) => {
    /** @type {ReturnType<typeof setTimeout> | null} */
    let timer = null;
    const armDrain = () => {
      if (timer !== null) return;
      timer = setTimeout(finish, DRAIN_AFTER_STOP_MS);
      timer.unref();
    };
    const finish = () => {
      res.off('finish', finish);
      res.off('close', finish);
      unsub();
      if (timer !== null) clearTimeout(timer);
      done();
    };
    res.once('finish', finish);
    res.once('close', finish);
    const unsub = calls.onStop(armDrain);
  }));
}
