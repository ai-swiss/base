// Tasks run a few at a time, their results in the order of the tasks: the repositories `check --behind` asks,
// and the plays of the bench tool outside the program.

/**
 * Runs the tasks, at most `concurrency` at a time, and gives their results in the order of the tasks. Once a task
 * fails no task is started any more; the call waits for the tasks already started to end, then fails with the first
 * failure, so nothing it started still runs once it has answered.
 * @template T
 * @param {Array<() => Promise<T>>} tasks
 * @param {number} concurrency
 * @returns {Promise<T[]>}
 */
export async function runWithConcurrency(tasks, concurrency) {
  const results = new Array(tasks.length);
  let nextIdx = 0;
  /** @type {{ err: unknown } | null} */
  let firstFailure = null;
  async function worker() {
    while (firstFailure === null && nextIdx < tasks.length) {
      const idx = nextIdx++;
      try {
        results[idx] = await tasks[idx]();
      } catch (err) {
        if (firstFailure === null) firstFailure = { err };
      }
    }
  }
  const workers = [];
  const count = Math.min(concurrency, tasks.length);
  for (let i = 0; i < count; i++) workers.push(worker());
  await Promise.allSettled(workers);
  if (firstFailure !== null) throw /** @type {{ err: unknown }} */ (firstFailure).err;
  return results;
}
