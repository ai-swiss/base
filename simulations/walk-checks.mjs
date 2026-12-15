// The checks of a protocol walk of simulations/walks.mjs, as the run store records them.

/**
 * The checks of a walk, in order, as run-store `scenario_checks` (`['assertion', label, 'holds' | 'lacks']`). The
 * first check that throws ends the walk: the error carries the checks so far, the failing one last.
 * @param {[string, () => void][]} pairs @returns {string[][]}
 */
export function runChecks(pairs) {
  /** @type {string[][]} */
  const out = [];
  for (const [label, fn] of pairs) {
    try {
      fn();
      out.push(['assertion', label, 'holds']);
    } catch (err) {
      out.push(['assertion', `${label}: ${/** @type {Error} */ (err).message}`, 'lacks']);
      throw Object.assign(/** @type {Error} */ (err), { checks: out });
    }
  }
  return out;
}
