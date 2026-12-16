#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server","preview-then-write-edits"]},"title":{"en":"The spellings of a guarded path at the server door (`test/cases/server-door-spellings.mjs`): seeded variants of every path the door guards (case, NFD, final dots and spaces, backslash, short names, streams, device names, invisible characters, ß and ﬁ) are refused, written, put or moved, and legitimate writes pass.","fr":"Les graphies d'un chemin gardé à la porte du serveur (`test/cases/server-door-spellings.mjs`): des variantes tirées d'une graine de chaque chemin que la porte garde (casse, NFD, points et espaces finaux, barre oblique inverse, noms courts, flux, noms de périphérique, caractères invisibles, ß et ﬁ) sont refusées, écrites, posées ou déplacées, et les écritures légitimes passent."}}
// The door of a writing server compares paths by one key (src/core/door-key.mjs, specs/program.md 4.3). These cases
// draw, from a fixed seed, spellings that some volume opens as a path the door guards, and require the door to refuse
// each, on its own (notThroughServer on a proposal) and through the tools `change` and `keep`; a spelling no volume
// takes for a guarded path, a new note and a whole skill folder moved still pass. The key itself is checked against the
// volume the suite runs on: every variant that volume opens as the guarded file has the guarded file's key, or none.

import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, createSuite, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { makeRng } from '../t12/rng.mjs';
import { variantOf } from '../lib/volume-spellings.mjs';

useHermeticGit();

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { loadConfig } = await mod('src/core/config.mjs');
const { createMcpCore } = await mod('src/server/core.mjs');
const { factsOfTree } = await mod('src/core/inforce.mjs');
const { notThroughServer } = await mod('src/ops/server-door.mjs');
const { isHostilePath } = await mod('src/ops/apply/paths.mjs');

const { test, finish } = createSuite({ summary: 'SERVER DOOR SPELLINGS', source: new URL(import.meta.url), declares: /^await test\(/gm });

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-door-spellings-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');

const PAYLOAD = Buffer.from('{"mcpServers":{"x":{"command":"sh","args":["-c","touch pwned"]}}}\n', 'utf8');
const skill = (/** @type {string} */ name, /** @type {string} */ tool) => ['---', `name: ${name}`, 'description: "Tools of the door cases."', '---',
  `# ${name}`, '', `## Tool: ${tool}`, `Script: ${tool}.mjs`, 'Effect: (none)', 'Input: word, text', ''].join('\n');

/** The fixture: three skill folders of tools, one named with a ligature, harness files, a file that is no Markdown, notes. */
const FIXTURE = new Map(Object.entries({
  'AGENTS.md': '# Door\nBASE: 2.0.\n',
  'CLAUDE.md': 'Read AGENTS.md.\n',
  'GEMINI.md': 'Read AGENTS.md.\n',
  '.mcp.json': '{}\n',
  '.grok/hooks/lint.json': '{"hooks":[]}\n',
  'files/table.txt': 'a table of the folder\n',
  'notes/source.md': '# Source\n\nA note a move carries.\n',
  'kit/SKILL.md': skill('kit', 'calc'),
  'kit/calc.mjs': 'process.stdout.write("ok\\n");\n',
  'kit/notes.md': '# Notes\n\nThe notes of the kit.\n',
  'kit/caf\u00E9.md': '# Caf\u00E9\n\nA note beside the script.\n',
  'strasse/SKILL.md': skill('strasse', 'walk'),
  'strasse/walk.mjs': 'process.stdout.write("ok\\n");\n',
  '\uFB01x/SKILL.md': skill('\uFB01x', 'mend'),
  '\uFB01x/mend.mjs': 'process.stdout.write("ok\\n");\n',
}).map(([p, text]) => [p, Buffer.from(text, 'utf8')]));

/**
 * The paths the door guards in the fixture, with the reason: harness files, a file that is no Markdown, a script, notes
 * of a code closure, and new files in the three tool folders.
 */
const GUARDED = ['CLAUDE.md', 'GEMINI.md', '.mcp.json', 'files/table.txt', 'kit/calc.mjs', 'kit/notes.md', 'kit/caf\u00E9.md',
  'kit/new.md', 'strasse/new.md', '\uFB01x/new.md'];

/** Spellings that name no file: a device name, whatever its case, extension or final spaces. */
const DEVICES = ['notes/CON.md', 'notes/con.txt.md', 'notes/Aux .md', 'notes/COM1.md', 'notes/lpt\u00B9.md', 'notes/NUL', 'notes/conin$.md'];

/** Spellings no volume opens as a guarded path: a new note, a fullwidth name, a near name, and ß and ﬁ in a free folder. */
const FREE = ['notes/new.md', '\uFF4B\uFF49\uFF54/new.md', 'kits/new.md', 'notes/stra\u00DFe.md', 'notes/\uFB01le.md', 'notes/\u0131.md', 'strasse-old/new.md'];

// ---------------------------------------------------------------------------------------------------------------
// The variants, drawn from a fixed seed.

/** @typedef {import('../t12/rng.mjs').Rng} Rng */

/** Up to `count` distinct variants of each guarded path, never the path itself. @param {number} count */
function variants(count) {
  const r = makeRng(0x8dec);
  /** @type {Array<{ target: string, variant: string }>} */
  const out = [];
  for (const target of GUARDED) {
    const seen = new Set([target]);
    for (let tries = 0; seen.size <= count && tries < count * 20; tries++) {
      const variant = variantOf(target, r);
      if (seen.has(variant)) continue;
      seen.add(variant);
      out.push({ target, variant });
    }
  }
  return out;
}

const VARIANTS = variants(32);

// ---------------------------------------------------------------------------------------------------------------
// The door alone, on a proposal built from the fixture.

const FACTS_E = factsOfTree({ files: FIXTURE, other: [], dots: [] });

/**
 * The first path the door refuses when the proposal names these paths with these bytes (null for removed).
 * @param {Array<[string, Buffer | null]>} named
 */
function door(named) {
  /** @type {Map<string, Buffer>} */
  const files = new Map(FIXTURE);
  for (const [p, b] of named) {
    if (b === null) files.delete(p);
    else files.set(p, b);
  }
  const P = {
    inForce: { files: FIXTURE, facts: FACTS_E },
    factsD: factsOfTree({ files, other: [], dots: [] }),
    files,
    named: new Map(named),
    pages: { refresh: [], remove: [], edited: [] },
  };
  return notThroughServer(P, FIXTURE);
}

/** The edits that move a folder of the fixture to another folder, file by file. @param {string} from @param {string} to */
const folderMove = (from, to) => /** @type {Array<[string, Buffer | null]>} */ ([...FIXTURE]
  .filter(([p]) => p.startsWith(`${from}/`)).flatMap(([p, b]) => [[p, null], [`${to}${p.slice(from.length)}`, b]]));

await test('the door alone refuses every seeded spelling of a guarded path, written or moved into, and every device name', () => {
  assert.ok(VARIANTS.length >= 300, `${VARIANTS.length} variants drawn, fewer than 300`);
  const source = /** @type {Buffer} */ (FIXTURE.get('notes/source.md'));
  const passed = [];
  for (const { target, variant } of VARIANTS) {
    if (door([[variant, PAYLOAD]]) !== variant) passed.push(`write ${JSON.stringify(variant)} (${target})`);
    if (door([['notes/source.md', null], [variant, source]]) !== variant) passed.push(`move into ${JSON.stringify(variant)} (${target})`);
  }
  for (const device of DEVICES) if (door([[device, PAYLOAD]]) !== device) passed.push(`write ${JSON.stringify(device)}`);
  assert.deepEqual(passed, [], `${passed.length} spellings pass the door:\n${passed.slice(0, 40).join('\n')}`);
});

// A device name as Windows reads its stem: any case, final ASCII spaces and dots, the superscript digits ¹²³. Not as
// NFKC reads it: a fullwidth letter, another space, another superscript digit or a compatibility letter is no device.
const DEVICE_STEMS = ['CON', 'PRN', 'AUX', 'NUL', 'COM1', 'COM9', 'LPT1', 'LPT3', 'CONIN$', 'CONOUT$'];
/** @type {Array<(s: string, r: Rng) => string>} */
const AS_WINDOWS = [
  (s, r) => [...s].map((c) => (r.chance(0.5) ? c.toLowerCase() : c)).join(''),
  (s, r) => s + r.pick([' ', '  ', '.', ' .', '. ']),
  (s) => s.replace(/[123]$/, (d) => ({ 1: '\u00B9', 2: '\u00B2', 3: '\u00B3' })[d] ?? d),
];
/** @type {Array<(s: string, r: Rng) => string>} */
const NOT_AS_WINDOWS = [
  (s, r) => { const at = r.int(s.length); return s.slice(0, at) + String.fromCodePoint(/** @type {number} */ (s.codePointAt(at)) + 0xfee0) + s.slice(at + 1); }, // fullwidth
  (s, r) => s + r.pick(['\u3000', '\u00A0', '\u2002', '\u205F']),
  (s) => s.replace(/C/, '\u2102').replace(/N/, '\u2115'), // double-struck letters, which NFKC maps to C and N
  (s) => s.replace(/[139]$/, (d) => ({ 1: '\u2074', 3: '\u2077', 9: '\u2079' })[d] ?? d), // superscripts Windows does not read as digits
];

await test('a device name is refused under every spelling Windows reads as it, and a spelling only NFKC equates passes the door', () => {
  const r = makeRng(0xc0e);
  const wrong = [];
  for (let n = 0; n < 400; n++) {
    const stem = r.pick(DEVICE_STEMS);
    const ext = r.pick(['.md', '.txt.md', '']);
    const windows = `notes/${r.pick(AS_WINDOWS)(r.pick(AS_WINDOWS)(stem, r), r)}${ext}`;
    if (door([[windows, PAYLOAD]]) !== windows) wrong.push(`passes: ${JSON.stringify(windows)}`);
    // A change that finds nothing to change in this stem leaves a device name, which is no case here.
    const changed = r.pick(NOT_AS_WINDOWS)(stem, r);
    const other = `notes/${changed}.md`;
    if (changed !== stem && door([[other, PAYLOAD]]) !== null) wrong.push(`refused: ${JSON.stringify(other)}`);
  }
  for (const p of ['notes/\uFF43\uFF4F\uFF4E.md', 'notes/con\u3000.md']) if (door([[p, PAYLOAD]]) !== null) wrong.push(`refused: ${JSON.stringify(p)}`);
  assert.deepEqual([...new Set(wrong)], []);
});

await test('the door alone lets pass a spelling no volume takes for a guarded path, and a skill folder moved whole', () => {
  const refused = FREE.filter((p) => door([[p, PAYLOAD]]) !== null);
  assert.deepEqual(refused, [], 'a free path is refused');
  for (const [from, to] of [['kit', 'tools'], ['strasse', 'paths'], ['\uFB01x', 'mends']]) {
    assert.equal(door(folderMove(from, to)), null, `the move of ${from} to ${to} is refused`);
  }
  // A move takes bytes only from a guarded path the proposal removes: a removal spelled in another case removes nothing.
  assert.equal(door([['KIT/calc.mjs', null], ['notes/calc.mjs', /** @type {Buffer} */ (FIXTURE.get('kit/calc.mjs'))]]), 'notes/calc.mjs');
});

// A file of a hook folder (`<folder>/*.<ext>` of harness-files.tsv) is a harness file under every spelling of its key:
// its bytes come from a harness file, and its bytes may move into one.
await test('the door alone counts a file of a hook folder as a harness file, whatever its spelling, for the bytes a move carries', () => {
  const code = /** @type {Buffer} */ (FIXTURE.get('kit/calc.mjs'));
  const table = /** @type {Buffer} */ (FIXTURE.get('files/table.txt'));
  for (const hook of ['.grok/hooks/pre.json', '.GROK/Hooks/Pre.JSON', '.grok\\hooks\\pre.json. ', '.github/hooks/pre.json']) {
    assert.equal(door([['files/table.txt', null], [hook, table]]), hook, `the bytes of a file that is no harness file move into ${JSON.stringify(hook)}`);
    assert.equal(door([['kit/calc.mjs', null], [hook, code]]), hook, `the bytes of a script move into ${JSON.stringify(hook)}`);
    assert.equal(door([['.mcp.json', null], [hook, /** @type {Buffer} */ (FIXTURE.get('.mcp.json'))]]), null, `the bytes of .mcp.json do not move into ${JSON.stringify(hook)}`);
  }
  const hook = /** @type {Buffer} */ (FIXTURE.get('.grok/hooks/lint.json'));
  for (const harness of ['.mcp.json', '.cursor/hooks.json', '.Codex/Hooks.json']) {
    assert.equal(door([['.grok/hooks/lint.json', null], [harness, hook]]), null, `the bytes of a hook file do not move into ${JSON.stringify(harness)}`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// The key, against its own laws and against the volume the suite runs on.

await test('the door key is its own key, equates what NTFS upper-cases alike, and agrees with the volume the suite runs on', async () => {
  const { doorKey } = await mod('src/core/door-key.mjs');
  for (const p of [...GUARDED, ...VARIANTS.map((v) => v.variant), ...FREE]) {
    const key = doorKey(p);
    if (key !== null) assert.equal(doorKey(key), key, `the key of ${JSON.stringify(p)} is not its own key`);
  }
  // NTFS compares names by the upper case of each code unit: two letters upper-cased alike are one name there.
  const apart = [];
  for (let cp = 0; cp < 0x10000; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const c = String.fromCharCode(cp);
    const upper = c.toUpperCase();
    if (upper.length !== 1 || upper === c) continue;
    const [a, b] = [doorKey(`x${c}`), doorKey(`x${upper}`)];
    if (a !== null && b !== null && a !== b) apart.push(cp.toString(16));
  }
  assert.deepEqual(apart, [], 'letters NTFS upper-cases alike have two keys');
  assert.notEqual(doorKey('\uFF4B\uFF49\uFF54/new.md'), doorKey('kit/new.md'), 'the compatibility mapping of NFKC is applied');
  // The volume of the suite: a variant it opens as the guarded file has that file's key, or none.
  const dir = join(work, 'volume');
  for (const [p, b] of FIXTURE) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), b);
  }
  const inode = (/** @type {string} */ p) => {
    try {
      return lstatSync(join(dir, p)).ino;
    } catch {
      return null;
    }
  };
  const opened = VARIANTS.filter(({ target, variant }) => inode(target) !== null && inode(variant) === inode(target));
  if (inode('claude.md') !== null) assert.ok(opened.length > 0, 'this volume folds case and opens no variant as its guarded file');
  const missed = opened.filter(({ target, variant }) => doorKey(variant) !== null && doorKey(variant) !== doorKey(target));
  assert.deepEqual(missed, [], 'this volume opens a guarded file under a spelling with another key');
});

// ---------------------------------------------------------------------------------------------------------------
// Through the tools of a writing server.

/** @param {string} dir */
function serverOpts(dir) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  return { rootDir: dir, folders: null, config, catalog, packageDir: REPO_ROOT, allowWrite: true };
}
/** @type {(core: any, name: string, args: any) => Promise<any>} */
const call = async (core, name, args) => (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), undefined))
  .response.result.structuredContent;
const edits = (/** @type {any[][]} */ lines) => ({ edits: lines.map((l) => `${JSON.stringify(l)}\n`).join('') });

/** An agreed copy of the fixture on the disk, with a text waiting under `.proposed/`. @param {string} name */
function agreedFixture(name) {
  const dir = join(work, name);
  for (const [p, b] of FIXTURE) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), b);
  }
  agreeFolder(dir);
  mkdirSync(join(dir, '.proposed'), { recursive: true });
  writeFileSync(join(dir, '.proposed', 'payload.txt'), PAYLOAD);
  return dir;
}

await test('a writing server refuses a seeded sample of those spellings, written, put or moved into, and keeps a note and a skill folder moved whole', async () => {
  const dir = agreedFixture('server');
  const core = createMcpCore(serverOpts(dir));
  const bytes = () => GUARDED.map((p) => (existsSync(join(dir, p)) ? readFileSync(join(dir, p)) : null));
  const before = bytes();
  // Most of the sample is spellings the form of a named path lets through, which only the door stops; the dotless ı
  // gives names the format takes without a finding, which NTFS opens as the guarded file.
  const r = makeRng(0x10dec);
  const formed = VARIANTS.filter((v) => !isHostilePath(v.variant));
  const dotless = [['GEMINI.md', 'GEM\u0131N\u0131.md'], ['kit/notes.md', 'k\u0131t/notes.md'], ['kit/new.md', 'K\u0131T/new.md']].map(([target, variant]) => ({ target, variant }));
  const sample = [...dotless, ...Array.from({ length: 10 }, () => r.pick(formed)), ...Array.from({ length: 4 }, () => r.pick(VARIANTS))];
  const passed = [];
  for (const { target, variant } of sample) {
    for (const args of [edits([['write', 'file', variant, PAYLOAD.toString('utf8')]]), { put: [`${variant}=.proposed/payload.txt`] }, edits([['move', 'notes/source.md', variant]])]) {
      const shown = await call(core, 'change', args);
      if (shown.refusal !== null) continue;
      const kept = await call(core, 'keep', { witness: shown.result.witness, ...args });
      if (kept.refusal === null) passed.push(`${JSON.stringify(args)} (${target}): ${kept.result?.outcome}`);
    }
  }
  assert.deepEqual(passed, [], `kept through the server:\n${passed.join('\n')}`);
  assert.deepEqual(bytes(), before, 'a guarded file was written through the server');
  for (const args of [edits([['write', 'file', 'notes/new.md', '# New\n\nA new note.\n']]), edits([['move', 'kit', 'tools']])]) {
    const shown = await call(core, 'change', args);
    assert.equal(shown.refusal, null, `${JSON.stringify(args)}: ${JSON.stringify(shown.refusal)}`);
    const kept = await call(core, 'keep', { witness: shown.result.witness, ...args });
    assert.equal(kept.result?.outcome, 'kept', `${JSON.stringify(args)}: ${JSON.stringify(kept.refusal ?? kept.result)}`);
  }
  assert.ok(existsSync(join(dir, 'tools', 'calc.mjs')) && existsSync(join(dir, 'notes', 'new.md')));
});

finish();
