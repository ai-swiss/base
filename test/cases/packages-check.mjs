#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["pinned-external-packages"]},"title":{"en":"Package listing tests (`test/cases/packages-check.mjs`): `check --packages` and `--behind`, which asks only the hosts of `behind_hosts`.","fr":"Tests de la liste des paquets (`test/cases/packages-check.mjs`): `check --packages` et `--behind`, qui n'interroge que les hôtes de `behind_hosts`."}}
// Lot V5d: the operation `packages` leaves the command line for `check --packages` and `check --behind`, which asks
// only the origins whose host the configuration lists in `behind_hosts` (none by default) and prints every other
// origin `not asked: <host> is not in the allowed list`; the server keeps the tool `packages` as an alias over
// `check --packages`, with the properties and the members Studio reads. Each case fails on the code before the lot.

import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { jsonOf } from '../lib/cli-json.mjs';
import { createSuite, REPO_ROOT, runNode, standInGit as standInGitIn, useHermeticGit } from '../lib/harness.mjs';

const mod = (rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { loadConfig } = await mod('src/core/config.mjs');
const { createMcpCore } = await mod('src/server/core.mjs');
const { OPERATION_TABLE, SERVER_TOOLS } = await mod('src/ops/table.mjs');

const NO_POSIX_SHELL = 'the case runs a stand-in git, a POSIX shell script, which Windows lacks';
const { test, finish, skip } = createSuite({
  summary: 'PACKAGES CHECK',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
  allowedSkips: [NO_POSIX_SHELL],
});

useHermeticGit();
delete process.env.BASE_CONFIG;
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-v5d-packages-')));
const ORIGIN = 'https://forge.invalid/safety.git';

// No configuration of the machine reaches the program: each case that needs one writes its own.
const base = (args, opts = {}) => runNode(CLI, args, { timeoutMs: 120000, ...opts, env: { BASE_CONFIG: '', ...(opts.env || {}) } });
const json = jsonOf(base);
/** Edit lines given to `change --edits -` on standard input, then kept with the witness of its print. */
function applied(dir, change) {
  const preview = json(['-C', dir, 'change', '--edits', '-'], { input: change });
  assert.equal(preview.exit, 0, JSON.stringify(preview));
  const written = json(['-C', dir, 'keep', preview.result.witness, '--edits', '-'], { input: change });
  assert.deepEqual([written.exit, written.result?.outcome], [0, 'kept'], JSON.stringify(written));
}

// The hut with one package mounted and pinned at its root: the folder `safety`, which declares BASE.
const HOLDER = join(work, 'holder');
cpSync(HUT, HOLDER, { recursive: true });
mkdirSync(join(HOLDER, 'safety'));
writeFileSync(join(HOLDER, 'safety', 'AGENTS.md'), '# Safety\nBASE: 2.0.\n\nWhat keeps a guest safe.\n\n## Rules\n\n### Call the rescue first\n\nDial 1414 before anything else.\n');
applied(HOLDER, '["pin","safety"]\n');

const hutCopy = (name) => {
  const dir = join(work, name);
  cpSync(HOLDER, dir, { recursive: true });
  return dir;
};
const configFile = (name, value) => {
  const file = join(work, `${name}.json`);
  writeFileSync(file, JSON.stringify(value));
  return file;
};

/** A copy of the holder whose origin table names `ORIGIN` for its one package, `safety`, at the tag `v1`. */
function hutWithOrigin(name) {
  const dir = hutCopy(name);
  writeFileSync(join(dir, 'packages.md'), `# Packages\n\n## Origin\nTable: Path\n\n| Path | Repository | Tag | Folder |\n|---|---|---|---|\n| safety | ${ORIGIN} | v1 | . |\n`);
  return dir;
}

const standInGit = (/** @type {string} */ name) => standInGitIn(work, name);

/** The options a server is started with in `dir`, as src/cli.mjs builds them, with `extra` laid over them. */
function serverOpts(dir, extra = {}) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  return { rootDir: dir, rootsMap: null, config, catalog, packageDir: REPO_ROOT, ...extra };
}

await test('V5D-01: `base packages` is no word of the command line (R01 unknown word), and `import` of 1.x hints `check`', () => {
  const r = json(['-C', HUT, 'packages']);
  assert.deepEqual([r.exit, r.refusal.code, r.refusal.cause, r.refusal.argument], [2, 'R01', 'retired word', 'packages'], JSON.stringify(r));
  assert.equal(OPERATION_TABLE.some((o) => o.name === 'packages'), false, 'the table holds no operation packages');
  const imp = json(['-C', HUT, 'import']);
  assert.deepEqual([imp.refusal.code, imp.refusal.cause], ['R01', 'retired word']);
  assert.equal(imp.result.hint, '"import" is a BASE 1.x word; in BASE 2.0 use base check (convert a 1.x folder with base-from-1).', 'the hint names an operation that exists');
});

await test('V5D-02: `check --packages` lists each mounted package with its pin and origin, and only that', () => {
  const r = json(['-C', HOLDER, 'check', '--packages']);
  assert.equal(r.exit, 0, JSON.stringify(r));
  assert.equal(r.operation, 'check');
  assert.deepEqual(Object.keys(r.result), ['packages']);
  assert.equal(r.columns, undefined);
  assert.equal(r.result.packages.length, 1);
  const { package: pkg, mounted_in: mountedIn, pin, repository: repo, tag, folder, newest, behind } = r.result.packages[0];
  assert.deepEqual([pkg, mountedIn, repo, tag, folder, newest, behind], ['safety', '.', null, null, null, null, null]);
  assert.match(pin, /^sha256:[0-9a-f]{64}$/);
});

await test('V5D-03: `check --packages` lists every pin on a partial state (CONCEPTION 3.1.9)', () => {
  const dir = hutCopy('partial');
  writeFileSync(join(dir, 'notes.md'), '# Notes\n\n```\nunclosed\n');
  assert.equal(json(['-C', dir, 'check']).exit, 1, 'the state is partial');
  const r = json(['-C', dir, 'check', '--packages']);
  assert.equal(r.exit, 0, JSON.stringify(r));
  assert.deepEqual(r.result.packages.map((row) => row.package), ['safety']);
});

await test('V5D-04: the listing takes no option of the check of findings: `--on` is refused together with it, and `--report` is no option', () => {
  for (const flag of ['--packages', '--behind']) {
    const r = json(['-C', HUT, 'check', flag, '--on', '2027-01-01']);
    assert.deepEqual([r.exit, r.refusal.code, r.refusal.cause], [2, 'R01', 'together'], `check ${flag} --on: ${JSON.stringify(r.refusal)}`);
    const report = json(['-C', HUT, 'check', flag, '--report', join(work, 'report.json')]);
    assert.deepEqual([report.exit, report.refusal.code, report.refusal.cause, report.refusal.argument], [2, 'R01', 'unknown word', '--report'], `check ${flag} --report: ${JSON.stringify(report.refusal)}`);
  }
});

await test('V5D-05: with no `behind_hosts`, `check --packages --behind` opens no connection and says `not asked:` with the host', () => {
  if (process.platform === 'win32') skip(NO_POSIX_SHELL);
  const dir = hutWithOrigin('not-asked');
  const git = standInGit('not-asked');
  for (const words of [['--packages', '--behind'], ['--behind']]) {
    const r = json(['-C', dir, 'check', ...words], { env: git.env });
    assert.equal(r.exit, 0, JSON.stringify(r));
    assert.deepEqual(r.result.packages.map((row) => [row.repository, row.tag, row.folder, row.newest, row.behind]), [[ORIGIN, 'v1', '.', null, 'not asked: forge.invalid is not in the allowed list']], words.join(' '));
  }
  assert.deepEqual(git.asked(), [], 'git ls-remote was started for a host outside the allowed list');
  // A host listed in another spelling or another host is not the host of the origin.
  const other = configFile('other-host', { behind_hosts: ['forge.example'] });
  const r = json(['-C', dir, '--config', other, 'check', '--behind'], { env: git.env });
  assert.equal(r.result.packages[0].behind, 'not asked: forge.invalid is not in the allowed list');
  assert.deepEqual(git.asked(), []);
});

await test('V5D-06: a host of `behind_hosts` is asked once, and its newest tag says whether the package is behind', () => {
  if (process.platform === 'win32') skip(NO_POSIX_SHELL);
  const dir = hutWithOrigin('asked');
  const git = standInGit('asked');
  const cfg = configFile('allowed', { behind_hosts: ['forge.invalid'] });
  const r = json(['-C', dir, '--config', cfg, 'check', '--packages', '--behind'], { env: git.env });
  assert.equal(r.exit, 0, JSON.stringify(r));
  assert.deepEqual(r.result.packages.map((row) => [row.newest, row.behind]), [['v9', 'yes']]);
  assert.equal(git.asked().length, 1, git.asked().join('; '));
  assert.ok(git.asked()[0].endsWith(ORIGIN), git.asked()[0]);
  // Without --behind no git is asked, whatever the configuration lists.
  json(['-C', dir, '--config', cfg, 'check', '--packages'], { env: git.env });
  assert.equal(git.asked().length, 1);
});

await test('V5D-07: `behind_hosts` is a list of hosts; a value of another form is refused whole (R07 type), never read as no host', () => {
  assert.deepEqual(loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: null }).config.behind_hosts, [], 'none by default');
  for (const [name, value, at] of [
    ['url', ['https://forge.invalid'], 'behind_hosts[0]'],
    ['upper', ['Forge.invalid'], 'behind_hosts[0]'],
    ['twice', ['forge.invalid', 'forge.invalid'], 'behind_hosts[1]'],
    ['string', 'forge.invalid', 'behind_hosts'],
  ]) {
    const cfg = configFile(`bad-${name}`, { behind_hosts: value });
    const r = json(['-C', HUT, '--config', cfg, 'check', '--packages']);
    assert.deepEqual([r.exit, r.refusal.code, r.refusal.cause, r.refusal.argument], [2, 'R07', 'type', `${cfg} ${at}`], `${name}: ${JSON.stringify(r.refusal)}`);
  }
});

// The server offers the tools of CONCEPTION 6.3 (lot V10a): the listing is the tool `check` with `packages`, and the
// tool `packages` of the build is gone.
await test('V5D-08: the server lists the packages through the tool `check` with `packages`, with its members; it has no tool `packages`', async () => {
  const core = createMcpCore(serverOpts(HOLDER));
  const listed = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }));
  const tools = new Map(listed.response.result.tools.map((t) => [t.name, t]));
  assert.equal(tools.has('packages'), false, 'the server offers the tool packages of the build');
  assert.deepEqual(Object.keys(tools.get('check').inputSchema.properties), ['on', 'pin', 'packages', 'behind', 'state'], 'the tool check takes the listing, and the pin of the declared binding (I.3.7)');
  const { result } = await core.callTool('check', { packages: true });
  const env = result.structuredContent;
  assert.equal(env.exit, 0, JSON.stringify(env));
  // The answer is that of `check --packages`, the one implementation of the listing.
  assert.deepEqual([env.operation, env.arguments.packages, env.arguments.behind], ['check', true, false]);
  assert.deepEqual(Object.keys(env.result), ['packages']);
  assert.equal(env.columns, undefined);
  assert.deepEqual(env.result.packages.map((row) => row.package), ['safety']);
  // Asking the origins needs the permission to run, as before.
  const refused = (await core.callTool('check', { packages: true, behind: true })).result.structuredContent;
  assert.deepEqual([refused.refusal.code, refused.refusal.cause, refused.refusal.argument], ['R06', 'no permission', 'run']);
});

await test('V5D-09: Studio prints the call of `check` with `packages` as `base check --packages`, which the command line reads', () => {
  Object.assign(globalThis, { COMPILED_OPERATIONS: { operations: OPERATION_TABLE, tools: SERVER_TOOLS } });
  return mod('ui/studio/src/cli-command.js').then(({ formatBaseCommand }) => {
    assert.equal(formatBaseCommand('check', { packages: true }), 'base check --packages');
    assert.equal(formatBaseCommand('check', { packages: true, behind: true }), 'base check --packages --behind');
    assert.equal(formatBaseCommand('check', {}), 'base check');
    assert.equal(formatBaseCommand('packages', {}), null, 'Studio prints a command for the tool packages of the build');
    const r = json(['-C', HOLDER, ...formatBaseCommand('check', { packages: true }).split(' ').slice(1)]);
    assert.equal(r.exit, 0, JSON.stringify(r));
    assert.deepEqual(r.result.packages.map((row) => row.package), ['safety']);
  });
});

finish();
