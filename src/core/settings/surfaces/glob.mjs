// The globs of a harness rule as regular expressions, for the reading models of src/core/settings/surfaces/. Each
// surface says which characters its harness reads as wildcards; every other character stands for itself.

const esc = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
const WILDCARDS = /** @type {Record<string, string>} */ ({ '**/': '(?:.*/)?', '/**': '/.*', '**': '.*', '*': '[^/]*' });

/**
 * A path glob as the body of a regular expression: `**` spans segments, `*` stays within one, a bracket is the set of
 * the characters written in it where `brackets` holds, and every other character is itself.
 * @param {string} glob @param {boolean} brackets
 */
export function pathGlobBody(glob, brackets) {
  let body = '';
  for (let i = 0; i < glob.length;) {
    const rest = glob.slice(i);
    const wild = Object.keys(WILDCARDS).find((w) => rest.startsWith(w));
    const close = rest.indexOf(']');
    if (wild !== undefined) {
      body += WILDCARDS[wild];
      i += wild.length;
    } else if (brackets && rest.startsWith('[') && close > 1) {
      body += `[${[...rest.slice(1, close)].map(esc).join('')}]`;
      i += close + 1;
    } else {
      const ch = String.fromCodePoint(/** @type {number} */ (rest.codePointAt(0)));
      body += esc(ch);
      i += ch.length;
    }
  }
  return body;
}

/** A command glob as a whole-command expression: `*` stands for any characters, every other character for itself. @param {string} glob */
export const commandGlob = (glob) => new RegExp(`^${[...glob].map((c) => (c === '*' ? '.*' : esc(c))).join('')}$`, 's');

/**
 * The rules of a list written `<tool>(<pattern>)` for one of `tools`, each as a test.
 * @param {unknown} list @param {string[]} tools @param {(pattern: string) => (s: string) => boolean} compile
 */
export function toolRules(list, tools, compile) {
  if (!Array.isArray(list)) return [];
  return list.flatMap((r) => {
    if (typeof r !== 'string' || !r.endsWith(')')) return [];
    const tool = tools.find((t) => r.startsWith(`${t}(`));
    return tool === undefined ? [] : [compile(r.slice(tool.length + 1, -1))];
  });
}
