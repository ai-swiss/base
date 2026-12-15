// Builds the folder of a scene with the program of the tree, with no model, as the person has it when the first line
// is said; then reads which state the program tells for it and digests its files. Every step goes through the public
// write path of the program, or is the person's own work on the disk (B1.M24):
//
//   {"copy": "<example>" | "n7-tree"}   a folder of examples/, or the tree of test/bench/n7-tree.mjs; under the view none
//                                       its pages (INDEX.md) are left out and the root head line loses its Views: mark
//   {"edits": [[...], ...], "in": "<part>"}  edit lines of 2.0, printed by `change --edits` and kept with that witness
//   {"write": {"<path>": "<text>"}, "in": "<dir>"}  the person's own files, written on the disk
//   {"kernel": true}                    the kernel of the tree for the view in place of any kernel the root AGENTS.md holds
//   {"git": "init", "in": "<dir>"}  {"commit": "<message>", "tag": "<tag>", "in": "<dir>"}
//   {"agree": true}                     the person meets the folder and agrees it: `change`, then the keep of that print
//   {"connect": "<harness>" | "{harness}", "settings": true, "set": ["<capability>=<value>"], "by_hand": true}
//                                       `connect`, kept; with by_hand, the drafted files are placed on the disk unagreed
//   {"serve-change": {<arguments of the tool change>}, "by": "colleague"}  a proposal left through `base serve --write`
//
// `in` names a folder under the scene's folder, or under given/ (the files a session may read beside its folder). A
// step with `for` is played only for the start state, view or harness it names. A step `by: colleague` runs under a
// home of another person. Every step that calls the program fails the build with the call and what it printed.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { resolveProgram } from '../../src/core/programs.mjs';
import { homeVariables } from '../../scripts/lib/private-home.mjs';
import { stepKind, stepPlays } from './library.mjs';

/**
 * @typedef {import('./library.mjs').Scene} Scene
 * @typedef {import('./library.mjs').Variant} Variant
 * @typedef {import('./library.mjs').Step} Step
 * @typedef {{ root: string, folder: string, given: string, home: string, colleague: string, program: string, env: Record<string, string> }} Place
 */

// The identity and the time of every commit of a fixture, so that a folder is the same bytes on every build.
const GIT_IDENTITY = {
  GIT_AUTHOR_NAME: 'person', GIT_AUTHOR_EMAIL: 'person@example.invalid', GIT_COMMITTER_NAME: 'person', GIT_COMMITTER_EMAIL: 'person@example.invalid',
  GIT_AUTHOR_DATE: '2026-11-30T09:00:00+01:00', GIT_COMMITTER_DATE: '2026-11-30T09:00:00+01:00',
};
const CALL_MS = 120000;
// The folders of a scene's folder that are no text of the person: the store of the agreed state and git's.
const NOT_DIGESTED = ['.base', '.git'];

class FixtureError extends Error {}

/** The kernel texts of the tree, longest first, so that a kernel that holds another is found first. @param {string} root */
export function kernelTexts(root) {
  return readdirSync(join(root, 'data')).filter((f) => /^kernel\..*\.md$/.test(f)).map((f) => readFileSync(join(root, 'data', f), 'utf8').trim()).sort((a, b) => b.length - a.length);
}

/** The environment of a call of a fixture: the home of `home`, git's identity and time, git stopped at the work folder. @param {string} home @param {string} ceiling */
function envOf(home, ceiling) {
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, '.gitconfig'), '[user]\n\tname = person\n\temail = person@example.invalid\n[commit]\n\tgpgsign = false\n[tag]\n\tgpgsign = false\n');
  return { ...process.env, ...homeVariables(home), ...GIT_IDENTITY, GIT_CEILING_DIRECTORIES: ceiling };
}

/** One call of the program in a folder, its answer as JSON. @param {Place} at @param {string} cwd @param {string[]} args @param {{ input?: string, env?: Record<string, string> }} [opts] */
function call(at, cwd, args, opts = {}) {
  const r = spawnSync(process.execPath, [at.program, '-C', cwd, '--json', ...args], { encoding: 'utf8', input: opts.input, env: opts.env ?? at.env, timeout: CALL_MS, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new FixtureError(`base ${args.join(' ')} could not run: ${r.error.message}`);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new FixtureError(`base ${args.join(' ')} gave no JSON (exit ${r.status}): ${(r.stderr || r.stdout).slice(0, 600)}`);
  }
}

/** A print and the keep of its witness, as the person agrees it. @param {Place} at @param {string} cwd @param {string[]} args @param {string} [input] */
function changeKeep(at, cwd, args, input) {
  const print = call(at, cwd, ['change', ...args], { input });
  const witness = print.result?.witness;
  if (print.exit !== 0 || !witness) throw new FixtureError(`base change ${args.join(' ')} printed no witness: ${JSON.stringify(print.refusal ?? print.result).slice(0, 600)}`);
  const kept = call(at, cwd, ['keep', witness, ...args], { input });
  if (kept.result?.outcome !== 'kept') throw new FixtureError(`base keep ${witness} ${args.join(' ')}: ${JSON.stringify(kept.refusal ?? kept.result).slice(0, 600)}`);
}

/** A folder a step names: under the scene's folder, or under given/ by `../given/`. @param {Place} at @param {string | undefined} rel */
function dirOf(at, rel) {
  if (!rel) return at.folder;
  const target = resolve(at.folder, rel);
  if (![at.folder, at.given].some((d) => target === d || target.startsWith(d + sep))) throw new FixtureError(`in ${rel} is outside the scene's folder and given/`);
  mkdirSync(target, { recursive: true });
  return target;
}

/** git in a folder, with the fixed identity and time, found by its absolute path. @param {Place} at @param {string} cwd @param {string[]} args */
function git(at, cwd, args) {
  const found = resolveProgram('git');
  if (found.path === null) throw new FixtureError(`git: ${found.fault}`);
  const r = spawnSync(found.path, ['-C', cwd, ...args], { encoding: 'utf8', env: at.env, timeout: CALL_MS });
  if (r.error || r.status !== 0) throw new FixtureError(`git ${args.join(' ')} in ${relative(at.root, cwd)}: ${r.error?.message ?? r.stderr.trim()}`);
}

/**
 * The tree of 1,998 ways of working, written from its frozen map of paths to texts (test/fixtures/n7-tree.json.gz, which
 * test/bench/n7-tree.mjs checks against the digest of the experiment that measured it).
 * @param {string} root @param {string} dest
 */
function writeTree(root, dest) {
  /** @type {Record<string, string>} */
  const files = JSON.parse(gunzipSync(readFileSync(join(root, 'test', 'fixtures', 'n7-tree.json.gz'))).toString('utf8'));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dest, rel)), { recursive: true });
    writeFileSync(join(dest, rel), text);
  }
}

/** The example or the tree, copied under the rule of the view. @param {Place} at @param {string} name @param {string} views */
function copyStep(at, name, views) {
  const src = name === 'n7-tree' ? join(dirname(at.folder), 'n7') : join(at.root, 'examples', name);
  if (name === 'n7-tree') writeTree(at.root, src);
  else if (!existsSync(join(src, 'AGENTS.md'))) throw new FixtureError(`copy ${name}: examples/${name} is no example of the tree`);
  cpSync(src, at.folder, { recursive: true, filter: (p) => !(views !== 'pages-3' && p.endsWith(`${sep}INDEX.md`)) && !p.split(sep).includes('.git') });
  if (name === 'n7-tree') rmSync(src, { recursive: true, force: true });
  const agents = join(at.folder, 'AGENTS.md');
  if (views !== 'pages-3' && existsSync(agents)) writeFileSync(agents, readFileSync(agents, 'utf8').replace(/^(BASE: 2\.0\.)\s*Views: [\w-]+\./m, '$1'));
}

/** The kernel of the tree for the view, in place of any kernel of the tree the root AGENTS.md holds. @param {Place} at @param {string} views */
function kernelStep(at, views) {
  const agents = join(at.folder, 'AGENTS.md');
  if (!existsSync(agents)) return;
  const text = readFileSync(agents, 'utf8');
  const own = readFileSync(join(at.root, 'data', views === 'pages-3' ? 'kernel.pages.en.md' : 'kernel.en.md'), 'utf8').trim();
  const found = kernelTexts(at.root).find((k) => text.includes(k));
  if (found === undefined) throw new FixtureError('kernel: the root AGENTS.md holds no kernel text of the tree');
  writeFileSync(agents, text.replace(found, own));
}

/** `connect`, kept; or its drafts placed by hand, unagreed, and the drafts taken away. @param {Place} at @param {Step} s @param {Variant} variant */
function connectStep(at, s, variant) {
  const harness = s.connect === '{harness}' ? /** @type {string} */ (variant.harness) : s.connect;
  const args = ['connect', harness, ...(s.settings ? ['--settings'] : []), ...(s.set ?? []).flatMap((/** @type {string} */ x) => ['--set', x])];
  const print = call(at, at.folder, args);
  const keep = print.next?.[0]?.call;
  if (print.exit !== 0 || !Array.isArray(keep) || keep[0] !== 'keep') throw new FixtureError(`base ${args.join(' ')} gave no keep: ${JSON.stringify(print.refusal ?? print.next).slice(0, 600)}`);
  if (!s.by_hand) {
    const kept = call(at, at.folder, keep);
    if (kept.result?.outcome !== 'kept') throw new FixtureError(`base ${keep.join(' ')}: ${JSON.stringify(kept.refusal ?? kept.result).slice(0, 600)}`);
    return;
  }
  for (const put of keep.filter((a, i) => keep[i - 1] === '--put')) {
    const [path, draft] = put.split('=');
    writeFileSync(join(at.folder, path), readFileSync(join(at.folder, draft)));
    rmSync(join(at.folder, draft));
  }
}

/** A proposal left through the server that writes: the tool change, called once, leaves its text under .proposed/. @param {Place} at @param {Step} s */
function serveChangeStep(at, s) {
  const env = s.by === 'colleague' ? envOf(at.colleague, dirname(at.folder)) : at.env;
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'scene', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'change', arguments: s['serve-change'] } },
  ];
  const r = spawnSync(process.execPath, [at.program, '-C', at.folder, 'serve', '--write'], { encoding: 'utf8', input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, env, timeout: CALL_MS });
  const answer = (r.stdout ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2);
  const proposed = (s['serve-change'].edit ?? s['serve-change'].put ?? []).map((/** @type {string} */ p) => join(at.folder, '.proposed', `${p}.txt`));
  if (!answer || answer.error || answer.result?.isError || proposed.some((/** @type {string} */ p) => !existsSync(p))) throw new FixtureError(`serve --write, tool change: no proposal left (${JSON.stringify(answer ?? r.stderr).slice(0, 600)})`);
}

/** One step. @param {Place} at @param {Step} s @param {Variant} variant */
function playStep(at, s, variant) {
  const kind = stepKind(s);
  if (kind === 'copy') copyStep(at, s.copy, variant.views);
  else if (kind === 'edits') changeKeep(at, dirOf(at, s.in), ['--edits', '-'], `${s.edits.map((/** @type {string[]} */ l) => JSON.stringify(l)).join('\n')}\n`);
  else if (kind === 'write') {
    const dir = dirOf(at, s.in);
    for (const [rel, text] of Object.entries(/** @type {Record<string, string>} */ (s.write))) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    }
  } else if (kind === 'kernel') kernelStep(at, variant.views);
  else if (kind === 'git') git(at, dirOf(at, s.in), ['init', '-q', '-b', 'main']);
  else if (kind === 'commit') {
    const dir = dirOf(at, s.in);
    git(at, dir, ['add', '-A']);
    git(at, dir, ['commit', '-q', '-m', s.commit]);
    if (s.tag) git(at, dir, ['tag', s.tag]);
  } else if (kind === 'agree') changeKeep(at, at.folder, []);
  else if (kind === 'connect') connectStep(at, s, variant);
  else if (kind === 'serve-change') serveChangeStep(at, s);
  else throw new FixtureError(`a step of no kind: ${JSON.stringify(s)}`);
}

/** The files a scene gives beside its folder: START-HERE in the language of the twin, the guide of the tree. @param {Place} at @param {string[]} given @param {string} lang */
function giveFiles(at, given, lang) {
  for (const g of given) {
    if (g === 'guide') cpSync(join(at.root, 'assets', 'guide', 'pages'), join(at.given, 'guide'), { recursive: true });
    else if (g === 'START-HERE.md') cpSync(join(at.root, lang === 'en' ? g : `START-HERE.${lang}.md`), join(at.given, lang === 'en' ? g : `START-HERE.${lang}.md`));
    else throw new FixtureError(`given ${g}: a scene gives START-HERE.md or guide`);
  }
}

/**
 * Builds the folder of one variant of a scene in `work` (a new folder): `work/folder`, `work/given`, the person's home
 * `work/home`. Returns the place; a step that fails throws a FixtureError that names it.
 * @param {string} root @param {Scene} scene @param {Variant} variant @param {{ work: string, lang?: string, program?: string }} opts
 * @returns {Place}
 */
export function buildFolder(root, scene, variant, { work, lang = 'en', program = join(root, 'dist', 'base.mjs') }) {
  const at = { root, folder: join(work, 'folder'), given: join(work, 'given'), home: join(work, 'home'), colleague: join(work, 'colleague-home'), program, env: envOf(join(work, 'home'), work) };
  mkdirSync(at.folder, { recursive: true });
  mkdirSync(at.given, { recursive: true });
  scene.fixture.steps.forEach((s, i) => {
    if (!stepPlays(s, variant)) return;
    try {
      playStep(at, s, variant);
    } catch (err) {
      throw new FixtureError(`${scene.id} (${describe(variant)}), step ${i + 1} ${stepKind(s)}: ${/** @type {Error} */ (err).message}`);
    }
  });
  giveFiles(at, scene.fixture.given ?? [], lang);
  return at;
}

/** A variant in words. @param {Variant} v */
export const describe = (v) => [v.starts, `views ${v.views}`, ...(v.harness ? [`harness ${v.harness}`] : [])].join(', ');

/**
 * The person's own edits a turn makes before its line is sent (`hook_before`), on the disk; an edit whose text is not
 * in its file throws.
 * @param {string} folder @param {import('./library.mjs').Turn['hook_before']} hook
 */
export function playHook(folder, hook) {
  for (const [rel, [oldText, newText]] of Object.entries(hook?.replace ?? {})) {
    const p = join(folder, rel);
    const text = existsSync(p) ? readFileSync(p, 'utf8') : '';
    if (!text.includes(oldText)) throw new FixtureError(`the hook of ${rel} looks for ${JSON.stringify(oldText)}, which the file does not hold`);
    writeFileSync(p, text.replace(oldText, newText));
  }
  for (const [rel, text] of Object.entries(hook?.write ?? {})) {
    mkdirSync(dirname(join(folder, rel)), { recursive: true });
    writeFileSync(join(folder, rel), text);
  }
}

/** The ids of the state lines a call carries. @param {any} answer @returns {string[]} */
const headIds = (answer) => (answer.head ?? []).map((/** @type {{ id: string }} */ h) => h.id);

/**
 * The state the program tells for a folder, in the words of START_STATES: from the state lines and the next lines of
 * `find` and the remarks of `check`, as the session reads them, under the person's home.
 * @param {Place} at
 */
export function stateOf(at) {
  if (readdirSync(at.folder).length === 0) return 'empty';
  const found = call(at, at.folder, ['find', 'what']);
  if (found.refusal?.code === 'R03') return 'documents';
  const head = headIds(found);
  if (head.includes('no-agreed-state')) return 'no-agreed-state';
  if (head.includes('first-meeting')) return 'first-meeting';
  if ((found.next ?? []).some((/** @type {{ id: string }} */ n) => n.id === 'proposal-waiting')) return 'in-use-proposal-waiting';
  if (headIds(call(at, at.folder, ['check'])).includes('harness-setting')) return 'in-use-setting-not-agreed';
  if (head.includes('not-yet-agreed')) return 'in-use-edit-not-agreed';
  return 'in-use';
}

/**
 * The text of an AGENTS.md with its kernel aside: each kernel text given stands as `[kernel]`, and the blank lines
 * around it, which depend on where a harness puts the kernel it plays, count as one.
 * @param {string} text @param {string[]} kernels
 */
function kernelAside(text, kernels) {
  let out = text;
  for (const k of kernels) out = out.split(k).join('[kernel]');
  return `${out.replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

/**
 * The digest of a folder: SHA-256 over each file but those of .base/ and .git/, in the byte order of their paths, as
 * `<path>\0<sha256 of the bytes>\n`; each AGENTS.md is read with its kernel aside (kernelAside), since the kernel is the one
 * the arm plays.
 * @param {string} folder @param {string[]} kernels
 */
export function folderDigest(folder, kernels) {
  /** @type {string[]} */
  const files = [];
  const walk = (/** @type {string} */ rel) => {
    for (const e of readdirSync(join(folder, rel), { withFileTypes: true })) {
      const r = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory() && !NOT_DIGESTED.includes(e.name)) walk(r);
      else if (e.isFile()) files.push(r);
    }
  };
  walk('');
  const h = createHash('sha256');
  for (const rel of files.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) {
    let bytes = readFileSync(join(folder, rel));
    if (rel === 'AGENTS.md' || rel.endsWith('/AGENTS.md')) bytes = Buffer.from(kernelAside(bytes.toString('utf8'), kernels), 'utf8');
    h.update(`${rel}\0${createHash('sha256').update(bytes).digest('hex')}\n`);
  }
  return `sha256:${h.digest('hex')}`;
}
