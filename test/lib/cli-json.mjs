// The answer of `base --json`, read as JSON from a runner of the command line that a suite gives.

/**
 * A reader of `base --json <args>` through `run`: the parsed answer, or an error that shows what the program printed
 * in its place, so that a case never fails on a parse error that hides the output.
 * @param {(args: string[], opts?: any) => { stdout: string, stderr: string, status: number | null }} run
 * @returns {(args: string[], opts?: any) => any}
 */
export function jsonOf(run) {
  return (args, opts) => {
    const r = run(['--json', ...args], opts);
    try {
      return JSON.parse(r.stdout);
    } catch {
      throw new Error(`\`base --json ${args.join(' ')}\` printed no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
    }
  };
}
