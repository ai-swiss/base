// The kit of the family x of the interface suite (lot V5h, test/interface/vectors/x.mjs): tools of each level of
// effect, with their scripts, and d(t), the run witness and the allowance lines computed from their bytes by the
// clauses of the format [3.6 The digest of a tool, d(t),] and of Part 1 (I.6.2, I.6.3), never from an answer of the
// program.

import { createHash } from 'node:crypto';
import { suiteFiles } from './play.mjs';


/** The day of every allowance line of the family; no test reads it (I.6.2). */
export const DAY = '2026-12-01';
/** The file that holds the allowance lines of user a (I.3.8, I.6.2). */
export const ALLOWANCES = '~/.config/base/allowances.jsonl';
export const ZERO = `r3:${'0'.repeat(64)}`;

/** @param {string | Buffer} bytes */
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
/** @param {string} a @param {string} b */
const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

// The tools of the kit, one skill folder each: the field lines of the tool and its script. The address of the tool
// `n` is `n#tool-n`; its script is `n/<script>`.
/** @typedef {{ fields: string[], script?: string, code?: string }} Tool */

const PRINT_WORD = 'process.stdout.write(process.argv[2] + "\\n");\n';
const KEY = '(process.env.BASE_IDEMPOTENCY_KEY ?? "absent")';

// The script of `probe` and `look`: what the environment of the call holds, one line per variable that Part 1 names,
// then every other variable, and where it runs. It then writes a file in its working directory, which is lost.
const PROBE = [
  "import { readdirSync, realpathSync, existsSync, writeFileSync } from 'node:fs';",
  "import { tmpdir } from 'node:os';",
  "import { fileURLToPath } from 'node:url';",
  "import { basename, delimiter, dirname, join, sep } from 'node:path';",
  'const env = process.env;',
  "const empty = (d) => { try { return d && readdirSync(d).length === 0 ? 'an empty directory' : 'not an empty directory'; } catch { return 'no directory'; } };",
  "const path = env.PATH && !env.PATH.includes(delimiter) && existsSync(join(env.PATH, basename(process.execPath))) ? 'the directory of the interpreter' : `not the directory of the interpreter: ${env.PATH}`;",
  'const root = process.argv[2];',
  'const cwd = realpathSync.native(process.cwd());',
  'const copy = cwd === realpathSync.native(dirname(fileURLToPath(import.meta.url))) && !(cwd + sep).startsWith(root + sep);',
  "const named = ['HOME', 'TMPDIR', 'TEMP', 'TMP', 'PATH', 'LANG', 'KIT_TOKEN', 'BASE_ROOT', 'BASE_IDEMPOTENCY_KEY', 'SYSTEMROOT', 'COMSPEC', 'PATHEXT'];",
  // On macOS the interpreter's own runtime sets __CF_USER_TEXT_ENCODING in its process when the variable is absent:
  // a node started with an empty environment holds it. It is no variable of the call.
  "const other = Object.keys(env).filter((k) => !named.includes(k.toUpperCase()) && !k.startsWith('LC_') && k !== '__CF_USER_TEXT_ENCODING').sort();",
  "const v = (k) => env[k] ?? 'absent';",
  'process.stdout.write([',
  '  `HOME: ${empty(env.HOME)}`,',
  '  `temporary directory: ${empty(tmpdir())}`,',
  '  `PATH: ${path}`,',
  "  `LANG: ${v('LANG')}`,",
  "  `LC_MESSAGES: ${v('LC_MESSAGES')}`,",
  "  `KIT_TOKEN: ${v('KIT_TOKEN')}`,",
  "  `BASE_ROOT: ${v('BASE_ROOT')}`,",
  "  `BASE_IDEMPOTENCY_KEY: ${v('BASE_IDEMPOTENCY_KEY')}`,",
  "  `working directory: ${copy ? 'the copy of the code, outside the root' : cwd}`,",
  "  `other variables: ${other.length ? other.join(' ') : 'none'}`,",
  "].join('\\n') + '\\n');",
  "writeFileSync(join(cwd, 'here.txt'), 'lost\\n');",
  '',
].join('\n');

// The script of `scribe`: writes the text given (and a line feed) to each path given, comma-separated, from the root
// it is given in BASE_ROOT; the text `-` removes the paths.
const SCRIBE = [
  "import { mkdirSync, rmSync, writeFileSync } from 'node:fs';",
  "import { dirname, join } from 'node:path';",
  'const [paths, body] = process.argv.slice(2);',
  "for (const p of paths.split(',')) {",
  '  const target = join(process.env.BASE_ROOT, p);',
  "  if (body === '-') rmSync(target, { force: true });",
  '  else {',
  '    mkdirSync(dirname(target), { recursive: true });',
  "    writeFileSync(target, body + '\\n');",
  '  }',
  '}',
  `process.stdout.write('done; key ' + ${KEY} + '\\n');`,
  '',
].join('\n');

// The script of `peek`, which declares `(none)`: it reads the file it is given, prints it, and writes a file beside it.
const PEEK = [
  "import { readFileSync, writeFileSync } from 'node:fs';",
  "import { dirname, join } from 'node:path';",
  'const file = process.argv[2];',
  'process.stdout.write(readFileSync(file));',
  "writeFileSync(join(dirname(file), 'side.txt'), 'written by a tool of level none\\n');",
  '',
].join('\n');

// The script of `stop`: writes AGENTS.md, then kills the program that runs it, so that its return waits for the next
// writing call (I.6.5).
const STOP = [
  "import { writeFileSync } from 'node:fs';",
  "import { join } from 'node:path';",
  "writeFileSync(join(process.env.BASE_ROOT, 'AGENTS.md'), '# Kit\\nBASE: 2.0.\\n\\nWritten by a tool that stopped.\\n');",
  "process.kill(process.ppid, 'SIGKILL');",
  '',
].join('\n');

// The script of `commit`: writes AGENTS.md and commits it with the git that KIT_GIT names, then prints the commit.
const COMMIT = [
  "import { execFileSync } from 'node:child_process';",
  "import { writeFileSync } from 'node:fs';",
  "import { join } from 'node:path';",
  'const root = process.env.BASE_ROOT;',
  "const git = (...a) => execFileSync(process.env.KIT_GIT, ['-C', root, ...a], { encoding: 'utf8', env: { HOME: process.env.HOME, GIT_CONFIG_NOSYSTEM: '1' } }).trim();",
  "writeFileSync(join(root, 'AGENTS.md'), '# Kit\\nBASE: 2.0.\\n\\nCommitted by a tool.\\n');",
  "git('add', 'AGENTS.md');",
  "git('commit', '-q', '-m', 'the tool');",
  "process.stdout.write(git('rev-parse', 'HEAD'));",
  '',
].join('\n');

/** @type {Record<string, Tool>} */
const TOOLS = {
  calm: { fields: ['Script: calm.mjs', 'Input: word, text', 'Effect: (none)'], code: PRINT_WORD },
  echo: { fields: ['Script: echo.mjs', 'Input: word, text', 'Effect: kit.echo (read): says the word back'], code: PRINT_WORD },
  look: { fields: ['Script: look.mjs', 'Input: root, text', 'Effect: kit.look (read): looks at its environment'], code: PROBE },
  probe: { fields: ['Script: probe.mjs', 'Input: root, text', 'Effect: kit.probe (local): looks at its environment'], code: PROBE },
  scribe: { fields: ['Script: scribe.mjs', 'Input: paths, text', 'Input: body, text', 'Effect: kit.scribe (local): writes files of the folder'], code: SCRIBE },
  mail: { fields: ['Script: mail.mjs', 'Input: to, text', 'Input: body, text', 'Effect: kit.mail: sends a mail'], code: `process.stdout.write('sent to ' + process.argv[2] + '; key ' + ${KEY} + '\\n');\n` },
  sync: { fields: ['Script: sync.mjs', 'Input: word, text', 'Effect: kit.sync (idempotent): stores the word elsewhere'], code: `process.stdout.write('synced ' + process.argv[2] + '; key ' + ${KEY} + '\\n');\n` },
  sign: { fields: ['Script: sign.mjs', 'Input: word, text', 'Effect: kit.sign (attest): signs in the name of a person'], code: PRINT_WORD },
  loose: { fields: ['Script: loose.mjs', 'Input: word, text'], code: PRINT_WORD },
  post: { fields: ['Connector: post-office', 'Input: word, text', 'Effect: kit.post (idempotent): posts the word'] },
  fax: { fields: ['Connector: fax-line', 'Input: word, text', 'Effect: kit.fax: faxes the word'] },
  ask: { fields: ['Connector: notary', 'Input: word, text', 'Effect: kit.ask (attest): asks a notary'] },
  slow: { fields: ['Script: slow.mjs', 'Effect: (none)'], code: "(await import('node:fs')).writeSync(1, 'started\\n');\nsetTimeout(() => {}, 30000);\n" },
  fail: { fields: ['Script: fail.mjs', 'Effect: (none)'], code: "(await import('node:fs')).writeSync(1, 'bad\\n');\nprocess.exitCode = 3;\n" },
  peek: { fields: ['Script: peek.mjs', 'Input: file, text', 'Effect: (none)'], code: PEEK },
  zz: { fields: ['Script: zz.zz', 'Effect: (none)'], code: 'no interpreter reads this\n' },
  stop: { fields: ['Script: stop.mjs', 'Effect: kit.stop (local): writes AGENTS.md, then stops the program'], code: STOP },
  commit: { fields: ['Script: commit.mjs', 'Effect: kit.commit (local): commits AGENTS.md'], code: COMMIT },
};

/** The root face of the kit: a rule that links a table, so that the table is in the agreed set (I.3.1 (b)). */
const ROOT_FACE = '# Kit\nBASE: 2.0.\n\nThe kit.\n\n## Rules\n\n### When a price is asked\n\nUse [Prices](prices.md).\n';
const PRICES = '# Prices\n\n| item | price |\n|---|---|\n| bed | 32 |\n';

/** The skill file of a tool of the kit. @param {string} name */
export function skillFile(name) {
  return `---\nname: ${name}\ndescription: "The tool ${name}."\n---\n# ${name}\n\n## Tool: ${name}\n${TOOLS[name].fields.join('\n')}\n`;
}

/** The script path of a tool of the kit, or null for a connector. @param {string} name */
export function scriptOf(name) {
  const line = TOOLS[name].fields.find((f) => f.startsWith('Script: '));
  return line ? `${name}/${line.slice(8)}` : null;
}

/**
 * The files of the kit with the tools named, and more files.
 * @param {string[]} names @param {Record<string, string>} [more]
 * @returns {Record<string, string>}
 */
export function kitFiles(names, more = {}) {
  /** @type {Record<string, string>} */
  const files = { 'AGENTS.md': ROOT_FACE, 'prices.md': PRICES };
  for (const n of names) {
    files[`${n}/SKILL.md`] = skillFile(n);
    const s = scriptOf(n);
    if (s) files[s] = /** @type {string} */ (TOOLS[n].code);
  }
  return { ...files, ...more };
}

/** The folder of a vector: the kit with these tools. @param {string[]} names @param {Record<string, string>} [more] */
export const kit = (names, more) => ({ files: kitFiles(names, more) });

/**
 * d(t) [3.6]: the SHA-256 of the line `tool <address>`, the line `<digest of the section's text>  section` (its lines
 * from the heading to the last that is not blank, joined by line feeds [3.7 Digests]) and one line per file of the
 * code closure, sorted by path.
 * @param {string} address @param {string} section the lines of the section @param {Record<string, string | Buffer>} closure
 */
function digestOf(address, section, closure) {
  const lines = [`tool ${address}`, `${sha(section)}  section`];
  for (const p of Object.keys(closure).sort(byBytes)) lines.push(`${sha(closure[p])}  ${p}`);
  const text = lines.map((l) => l + '\n').join('');
  return 'sha256:' + sha(text);
}

/** d(t) of a tool of the kit, with the files a vector adds to its skill folder. @param {string} name @param {Record<string, string>} [beside] */
export function kitDigest(name, beside = {}) {
  const section = [`## Tool: ${name}`, ...TOOLS[name].fields].join('\n');
  const s = scriptOf(name);
  return digestOf(`${name}#tool-${name}`, section, { ...(s ? { [s]: /** @type {string} */ (TOOLS[name].code) } : {}), ...beside });
}

/** The size in bytes of the code closure of a tool of the kit. @param {string} name */
export function closureBytes(name) {
  return Buffer.byteLength(TOOLS[name].code ?? '');
}

/**
 * The run witness (I.6.3): `r3:` and the 64 hexadecimal digits of the SHA-256 of `run`, d(t) and c64, c64 the SHA-256 of
 * the RFC 8785 form of `["run", <address>, [<value>...], [<name>...]]` (for strings of ASCII, the JSON with no space).
 * @param {string} address @param {string} digest @param {string[]} values in the order of the Input: lines @param {string[]} [env]
 */
export function witnessOf(address, digest, values, env = []) {
  const c64 = sha(JSON.stringify(['run', address, values, [...env].sort(byBytes)]));
  const lines = ['run', digest, c64].map((l) => l + '\n').join('');
  return 'r3:' + sha(lines);
}

/**
 * An allowance line (I.6.2), with `${root}` for the real path of the folder's root.
 * @param {string} subject @param {Array<[string, string]>} pairs @param {string} [root]
 */
export function allowanceLine(subject, pairs, root = '${root_json}') {
  return JSON.stringify(['allow', root, subject, DAY, pairs]);
}

/** The line a person's yes to one tool of the kit writes. @param {string} name */
export const own = (name) => allowanceLine(`${name}#tool-${name}`, [[`${name}#tool-${name}`, kitDigest(name)]]);

/** The step that writes the allowance file of user a. @param {string[]} lines */
export const allow = (...lines) => ({ write: ALLOWANCES, text: lines.map((l) => `${l}\n`).join('') });

export const AGREE = { agree: true };

/** The refusal of a vector with its exit (I.4.4: the exit is a column of the cause). */
/** @param {string} code @param {string} cause @param {string | null} [argument] @param {number} [exit] */
export function refused(code, cause, argument, exit = 2) {
  return { exit, refusal: argument === undefined ? [code, cause] : [code, cause, argument] };
}

// The hut: its tool `reception/booking#tool-quote`, a Python script with no `Effect:` line (level `unknown`).
export const HUT_TOOL = 'reception/booking#tool-quote';

/** d(t) of the hut's tool, from the bytes of the format's suite. @param {string} root */
export function hutDigest(root) {
  const files = suiteFiles(root, 'text:3');
  const skill = Buffer.from(files['reception/booking/SKILL.md'], 'base64').toString('utf8').split('\n');
  const first = skill.findIndex((l) => l.startsWith('## Tool: quote'));
  let last = skill.length - 1;
  while (skill[last].trim() === '') last--;
  return digestOf(HUT_TOOL, skill.slice(first, last + 1).join('\n'), { 'reception/booking/quote.py': Buffer.from(files['reception/booking/quote.py'], 'base64') });
}

/** A mounted package `pkg` with the tool `pkg/stamp#tool-stamp`, its pin computed [3.7 Digests, the digest of a part]. */
export function packageKit() {
  const pkg = {
    'AGENTS.md': '# Pkg\nBASE: 2.0.\n\nA package.\n',
    'stamp/SKILL.md': '---\nname: stamp\ndescription: "Stamps."\n---\n# stamp\n\n## Tool: stamp\nScript: stamp.mjs\nInput: word, text\nEffect: pkg.stamp (read): stamps the word\n',
    'stamp/stamp.mjs': 'process.stdout.write("stamped " + process.argv[2] + "\\n");\n',
  };
  const pin = sha(Object.keys(pkg).sort(byBytes).map((p) => `${sha(pkg[/** @type {keyof typeof pkg} */ (p)])}  ${p}\n`).join(''));
  /** @type {Record<string, string>} */
  const files = { 'AGENTS.md': `# Kit\nBASE: 2.0.\nMounts: pkg sha256:${pin}\n\nThe kit.\n` };
  for (const [p, t] of Object.entries(pkg)) files[`pkg/${p}`] = t;
  const address = 'pkg/stamp#tool-stamp';
  const digest = digestOf(address, ['## Tool: stamp', 'Script: stamp.mjs', 'Input: word, text', 'Effect: pkg.stamp (read): stamps the word'].join('\n'), { 'pkg/stamp/stamp.mjs': pkg['stamp/stamp.mjs'] });
  return { folder: { files }, address, digest };
}
