#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Browser-suite harness tests without a browser (`test/cases/instrument-e2e-harness.mjs`): waits, register, fixture calls, closes, journey list, restore, bar faults, file names.","fr":"Tests du harnais de la suite de navigateur, sans navigateur (`test/cases/instrument-e2e-harness.mjs`): attentes, registre, appels de fixtures, fermetures, liste des parcours, remise en état, fautes de la barre, noms de fichiers."}}
// The harness of the browser suite (test/e2e/), held without a browser: each check of it that a journey leans on
// fails when it should. A wait for one edit is not met by ten; a register with an identifier on two lines or a
// carriage return is refused; a fixture call to a server that never answers ends with the tool named; a close that
// throws leaves the others to run; a journey module that the list leaves out fails the list; a folder put back loses
// the directories a journey added and gets its permission bits again; a damaged package.json is a missing piece that
// names its file; the faults of the top bar are kept by their kind, not by their wording; a file name is held against
// the names the answers hold, not against any piece of their text; a capture is named by its surface, state,
// combination and mode, a list of states that would name two captures alike or say no surface fails, and the manifest
// of a capture run holds exactly the states times their matrices, in the form of test/e2e/captures.schema.json.

import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { spawn } from 'node:child_process';

import { REPO_ROOT, childHandlesPosixSignal, createSuite, endProcess, POSIX_SIGNAL_NOT_DELIVERED, track } from '../lib/harness.mjs';
import { pillHolds, snapshotFolder } from '../e2e/journeys/flow.mjs';
import { FILE_NAME, namesIn, parseRegister, readRegister } from '../e2e/lib/invariants.mjs';
import { callTool, serverEnv } from '../e2e/fixtures.mjs';
import { closeAll, journeyListFaults, keepBarFaults, settlesWithin } from '../e2e/lib/runner.mjs';
import { MissingPiece, resolveModules } from '../e2e/lib/browser.mjs';
import { barSentence } from '../e2e/journeys/j17-one-filled-whole-bar.mjs';
import { JOURNEYS, SURFACES } from '../e2e/journeys/index.mjs';
import { LANGS, SHIPPED_LANGS, STATES, THEMES, WIDTHS, combinations, combinationsSaid } from '../e2e/states.mjs';
import { captureManifest, captureName, declaredCaptures, stateFaults } from '../e2e/lib/captures.mjs';

const MATRIX = { widths: WIDTHS, themes: THEMES, langs: LANGS };
// What a matrix may name: every language Studio ships, beyond the two the sweep draws everywhere.
const ALLOWED = { ...MATRIX, langs: SHIPPED_LANGS };

/** @param {string} id */
function stateOf(id) {
  const state = STATES.find((s) => s.id === id);
  if (!state) throw new Error(`test/e2e/states.mjs declares no state ${id}`);
  return state;
}

// The type of a JSON value as JSON Schema names it.
/** @param {unknown} value */
function typeOf(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  return Number.isInteger(value) ? 'integer' : typeof value;
}

// The faults of `value` against the subset of JSON Schema that test/e2e/captures.schema.json uses: const, enum, type,
// pattern, required, properties with additionalProperties, items. One sentence each, with the path.
/** @param {any} schema @param {any} value @param {string} [path] @returns {string[]} */
function schemaFaults(schema, value, path = '$') {
  const out = [];
  const type = typeOf(value);
  if ('const' in schema && value !== schema.const) out.push(`${path} is ${JSON.stringify(value)}, not ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) out.push(`${path} is ${JSON.stringify(value)}, none of ${JSON.stringify(schema.enum)}`);
  if (schema.type && schema.type !== type) out.push(`${path} is a ${type}, not a ${schema.type}`);
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${path} ${JSON.stringify(value)} does not match ${schema.pattern}`);
  if (type === 'object') out.push(...memberFaults(schema, value, path));
  if (type === 'array' && schema.items) value.forEach((/** @type {unknown} */ v, /** @type {number} */ i) => out.push(...schemaFaults(schema.items, v, `${path}[${i}]`)));
  return out;
}

// The faults of the members of an object: one required and absent, one the schema does not name, and those of each.
/** @param {any} schema @param {Record<string, unknown>} value @param {string} path @returns {string[]} */
function memberFaults(schema, value, path) {
  const out = [];
  for (const key of schema.required || []) if (!(key in value)) out.push(`${path} lacks ${key}`);
  for (const [key, v] of Object.entries(value)) {
    const sub = (schema.properties || {})[key] ?? schema.additionalProperties;
    if (sub === false) out.push(`${path} holds ${key}, which the schema does not name`);
    else if (sub && typeof sub === 'object') out.push(...schemaFaults(sub, v, `${path}.${key}`));
  }
  return out;
}

const WINDOWS_BITS = 'the permission bits of a file are not kept on Windows';
const { test, skip, finish } = createSuite({
  summary: 'INSTRUMENT E2E HARNESS',
  source: new URL(import.meta.url),
  declares: /^ {2}await test\(/gm,
  allowedSkips: [WINDOWS_BITS, POSIX_SIGNAL_NOT_DELIVERED],
});

const work = mkdtempSync(join(tmpdir(), 'base-swe2e-'));

/** @param {string} name @returns {string} */
const journeyModule = (name) => `export const journey = { id: '${name}', title: '${name}', run: async () => {} };\n`;

try {
  await test('a wait for a count of edits reads the whole number on the pill', () => {
    assert.equal(pillHolds('1', 1), true);
    assert.equal(pillHolds(' 1 edit', 1), true);
    assert.equal(pillHolds('10', 1), false, 'a pill that says 10 does not count 1');
    assert.equal(pillHolds('12 edits', 1), false);
    assert.equal(pillHolds('12 edits', 12), true);
    assert.equal(pillHolds('', 0), false);
  });

  await test('the register refuses an identifier on two lines and a carriage return, with their lines', () => {
    const good = parseRegister('# id\tscreen\tcondition\nchrome-header\tall\talways\nfolder-zone-ways\tfolder\talways\n', 'reg.tsv');
    assert.equal(good.size, 2);
    assert.equal(good.get('folder-zone-ways')?.condition, 'always');
    assert.throws(() => parseRegister('a\tx\talways\nb\tx\talways\na\tx\tper card\n', 'reg.tsv'), /reg\.tsv: data-el "a" is on line 1 and again on line 3/);
    assert.throws(() => parseRegister('a\tx\talways\r\nb\tx\talways\n', 'reg.tsv'), /line 1 ends in a carriage return/);
    assert.ok(readRegister().size > 100, 'the register of the repository reads whole');
  });

  await test('a fixture call to a server that never answers ends within its limit, with the tool named', async () => {
    const silent = createServer(() => {});
    await new Promise((done) => silent.listen(0, '127.0.0.1', () => done(undefined)));
    const refusing = createServer((_req, res) => { res.writeHead(500); res.end('down'); });
    await new Promise((done) => refusing.listen(0, '127.0.0.1', () => done(undefined)));
    const origin = (/** @type {import('node:http').Server} */ server) => `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
    try {
      const t0 = Date.now();
      await assert.rejects(callTool({ origin: origin(silent), token: 't' }, 'runs', { run_id: 'x' }, { timeoutMs: 300 }), /the tool runs \{"run_id":"x"\} at .* gave no answer within 0\.3 s/);
      assert.ok(Date.now() - t0 < 5000, `the call ended after ${Date.now() - t0} ms`);
      await assert.rejects(callTool({ origin: origin(refusing), token: 't' }, 'runs', {}, { timeoutMs: 2000 }), /the tool runs \{\} at .* answered 500: down/);
    } finally {
      silent.closeAllConnections();
      silent.close();
      refusing.close();
    }
  });

  await test('the end of a journey tries every close, whatever the ones before did', async () => {
    const closed = [];
    const faults = await closeAll([
      ['the page of device 1', async () => { throw new Error('device gone\nstack'); }],
      ['the page', async () => { closed.push('page'); }],
      ['the server', async () => { closed.push('server'); }],
    ]);
    assert.deepEqual(closed, ['page', 'server'], 'the server stops after a device that would not close');
    assert.deepEqual(faults, ['the page of device 1 did not close: device gone']);
    assert.equal(await settlesWithin(new Promise(() => {}), 50), false);
    assert.equal(await settlesWithin(Promise.reject(new Error('x')), 50), true);
  });

  await test('a server that lives on after SIGTERM is a fault that names its process, and the run goes on', async () => {
    if (!(await childHandlesPosixSignal('SIGTERM'))) skip(POSIX_SIGNAL_NOT_DELIVERED);
    const script = join(work, 'deaf-server.mjs');
    writeFileSync(script, "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); console.log('up');\n");
    const child = track(spawn(process.execPath, [script], { stdio: ['ignore', 'pipe', 'ignore'] }));
    await new Promise((done) => child.stdout.once('data', done));
    const faults = await closeAll([['the server', () => endProcess(child, { graceMs: 300 })]]);
    assert.equal(faults.length, 1, 'one fault, and closeAll returns instead of throwing');
    assert.match(faults[0], /^the server did not close: the process was still running 0\.3 s after SIGTERM: .*deaf-server\.mjs$/);
    assert.notEqual(child.signalCode ?? child.exitCode, null, 'the process was killed');
  });

  await test('the stand-in git goes to a server whose configuration names a host check --behind asks, and to no other', () => {
    const fixtures = { originEnv: { PATH: '/stand-in-bin:/usr/bin' } };
    const asks = join(work, 'asks.config.json');
    const asksNone = join(work, 'asks-none.config.json');
    writeFileSync(asks, JSON.stringify({ behind_hosts: ['forge.invalid'] }));
    writeFileSync(asksNone, JSON.stringify({ studio_views: [] }));
    assert.deepEqual(serverEnv(fixtures, ['--config', asks]), fixtures.originEnv);
    assert.deepEqual(serverEnv(fixtures, ['--config', asksNone]), {}, 'a configuration with no behind_hosts');
    assert.deepEqual(serverEnv(fixtures, []), {}, 'a server with no configuration');
    assert.deepEqual(serverEnv(fixtures), {});
    // The servers of the states of the sweep: the stand-in for those of the configuration of F4 alone.
    const f4 = join(work, 'rich.config.json');
    writeFileSync(f4, JSON.stringify({ behind_hosts: ['forge.invalid'] }));
    const given = STATES.filter((st) => Object.keys(serverEnv(fixtures, st.globals ? st.globals({ F4config: f4 }) : [])).length > 0).map((st) => st.id);
    assert.ok(given.length > 0 && given.length < STATES.length / 4, `the stand-in goes to ${given.length} of ${STATES.length} states: ${given.join(', ')}`);
  });

  await test('the list of journeys is held against the modules of its folder', async () => {
    const dir = join(work, 'journeys');
    mkdirSync(dir);
    writeFileSync(join(dir, 'a.mjs'), journeyModule('A'));
    writeFileSync(join(dir, 'b.mjs'), journeyModule('B'));
    writeFileSync(join(dir, 'c.mjs'), 'export const NOTHING = 1;\n');
    writeFileSync(join(dir, 'flow.mjs'), 'export const shared = 1;\n');
    const a = (await import(pathToFileURL(join(dir, 'a.mjs')).href)).journey;
    const faults = await journeyListFaults(dir, [a, a], { stateIds: ['A', 's', 's'] });
    assert.deepEqual(faults, [
      'journeys/b.mjs exports the journey B (journey), which journeys/index.mjs does not list',
      'journeys/c.mjs holds no journey and is not a helper (index.mjs, flow.mjs): list it as a helper in test/e2e/lib/runner.mjs or take it out',
      'the id A names 2 journeys, where --only and the log need one',
      'the id s names 2 states, where --only and the log need one',
    ]);
    const real = await journeyListFaults(join(REPO_ROOT, 'test', 'e2e', 'journeys'), [...JOURNEYS, ...SURFACES], { stateIds: STATES.map((s) => s.id) });
    assert.deepEqual(real, [], 'the list of the repository');
  });

  await test('a folder put back loses the files and directories a journey added and gets its bits again', () => {
    const dir = join(work, 'folder');
    mkdirSync(join(dir, 'part'), { recursive: true });
    writeFileSync(join(dir, 'part', 'a.md'), 'a\n');
    chmodSync(join(dir, 'part', 'a.md'), 0o644);
    const folder = snapshotFolder(dir);
    mkdirSync(join(dir, 'new', 'deeper'), { recursive: true });
    writeFileSync(join(dir, 'new', 'deeper', 'b.md'), 'b\n');
    writeFileSync(join(dir, 'part', 'a.md'), 'changed\n');
    chmodSync(join(dir, 'part', 'a.md'), 0o600);
    folder.restore();
    assert.equal(readFileSync(join(dir, 'part', 'a.md'), 'utf8'), 'a\n');
    assert.throws(() => statSync(join(dir, 'new')), /ENOENT/, 'the directory the journey added');
    if (process.platform === 'win32') skip(WINDOWS_BITS);
    assert.equal((statSync(join(dir, 'part', 'a.md')).mode & 0o777).toString(8), '644');
  });

  await test('a damaged package.json of a module is a missing piece that names its file', () => {
    const modules = join(work, 'node_modules');
    for (const name of ['playwright-core', 'axe-core']) mkdirSync(join(modules, name), { recursive: true });
    writeFileSync(join(modules, 'axe-core', 'package.json'), '{"version": "4.14.1"}\n');
    writeFileSync(join(modules, 'playwright-core', 'package.json'), '{"version": "1.6');
    assert.throws(() => resolveModules({ BASE_E2E_NODE_MODULES: modules }), (err) => {
      assert.ok(err instanceof MissingPiece, `a MissingPiece, not ${err && err.constructor.name}`);
      assert.match(err.message, /playwright-core[/\\]package\.json cannot be read as JSON .*: run `npm ci`/);
      return true;
    });
  });

  await test('the faults of the top bar are kept by their kind and said at the end', () => {
    /** @type {import('../e2e/lib/runner.mjs').BarFault[]} */
    const faults = [
      { kind: 'over', part: 'chrome-nav', other: 'chrome-tools' },
      { kind: 'over', part: 'chrome-root', other: 'chrome-nav' },
      { kind: 'cut', part: 'tab-docs', other: 'chrome-nav' },
      { kind: 'cut', part: 'tab-docs', other: 'chrome-bar-inner' },
      { kind: 'outside', part: 'btn-palette' },
    ];
    const wide = keepBarFaults(faults, { meeting: [['chrome-root', 'chrome-nav']] });
    assert.deepEqual(wide.map(barSentence), ['chrome-root stands over chrome-nav', 'tab-docs is cut by chrome-nav', 'tab-docs is cut by chrome-bar-inner', 'btn-palette lies outside the bar']);
    const narrow = keepBarFaults(faults, { meeting: [], inLine: new Set(['chrome-nav', 'tab-docs']) });
    assert.deepEqual(narrow.map(barSentence), ['tab-docs is cut by chrome-bar-inner', 'btn-palette lies outside the bar']);
    assert.equal(barSentence({ kind: 'overflow', part: 'chrome-root-title', holds: 300, shows: 200 }), 'chrome-root-title holds 300 px in 200 px');
  });

  await test('a file name the page says is held against the names the answers hold, whole', () => {
    const said = (text) => [...text.matchAll(FILE_NAME)].map((m) => m[1]);
    assert.deepEqual(said('See old.prices.md, then reception/prices.md#deposit and notes.csv.'), ['old.prices.md', 'reception/prices.md', 'notes.csv']);
    const answers = JSON.stringify({ result: { text: JSON.stringify({ at: 'reception/prices.md#half-board', note: 'a\nold.prices.md' }) } });
    const names = namesIn(answers);
    for (const name of ['reception/prices.md', 'prices.md', 'old.prices.md']) assert.ok(names.has(name), `${name} is named by the answers`);
    assert.equal(names.has('ices.md'), false, 'a piece of a name is no name');
    assert.equal(names.has('nold.prices.md'), false, 'an escaped line is no letter of a name');
  });

  await test('the line of a state that passed names the combinations states.mjs exports', () => {
    assert.equal(combinationsSaid(), `${WIDTHS.length} widths, ${THEMES.join(' and ')}, ${LANGS.join(' and ')}`);
    assert.equal(combinationsSaid({ matrix: { widths: [390, 1280], themes: ['light'] }, mode: 'zoom200' }), `390 and 1280 px, light, ${LANGS.join(' and ')}, zoom200`);
  });

  await test('a capture is named by its surface, its state, its combination and its mode', () => {
    const combo = { width: 390, theme: 'dark', lang: 'fr' };
    const named = (/** @type {string} */ id) => captureName(stateOf(id), combo);
    assert.equal(named('page0'), 'studio-page0-390-dark-fr.png', 'a state of Studio carries its surface in its name, not in its id');
    assert.equal(named('hut-tab-focus'), 'studio-hut-tab-390-dark-fr-focus.png', 'the mode ends the name, once');
    assert.equal(named('portal-article-zoom200'), 'portal-article-390-dark-fr-zoom200.png', 'a state of another surface names it once');
    assert.equal(named('sheet-proposition'), 'sheet-proposition-390-dark-fr.png');
    assert.equal(named('panel-not-ready'), 'panel-not-ready-390-dark-fr.png');
    // The states the review found missing are declared: the portal in French, the English proposition sheet, the
    // panel in its states, focus and text at 200 %, and the error states of Studio.
    const files = new Set(declaredCaptures(STATES, MATRIX).map((c) => c.file));
    for (const file of ['portal-mechanisms-390-light-fr.png', 'portal-palette-1440-dark-fr.png', 'portal-chip-1280-dark-fr-focus.png', 'portal-article-390-light-fr-zoom200.png',
      'sheet-proposition-1280-light-en.png', 'sheet-decision-390-dark-fr.png', 'panel-not-ready-1280-light-en.png', 'panel-edits-390-dark-fr.png', 'panel-unavailable-1440-light-fr.png',
      'studio-hut-1280-light-fr-zoom200.png', 'studio-unreachable-1024-light-fr.png', 'studio-refused-write-390-light-en.png', 'studio-runs-compare-1280-dark-en.png']) {
      assert.ok(files.has(file), `no state declares ${file}`);
    }
  });

  await test('the sweep draws Page 0 and Changes in German and Italian at 390 and 1280 px, in both themes', () => {
    assert.deepEqual([...SHIPPED_LANGS].sort(), ['de', 'en', 'fr', 'it'], 'Studio ships English, French, German and Italian');
    const files = new Set(declaredCaptures(STATES, MATRIX).map((c) => c.file));
    for (const [state, ready] of [['page0', 'page0-card'], ['change', 'change-compare-form']]) {
      const drawn = STATES.filter((s) => s.ready === ready && s.fixture === stateOf(state).fixture && s.fragment === stateOf(state).fragment);
      for (const lang of ['de', 'it']) {
        for (const width of [390, 1280]) {
          for (const theme of THEMES) {
            const shown = drawn.some((s) => files.has(captureName(s, { width, theme, lang })));
            assert.ok(shown, `no state draws the screen of ${state} at ${width} px, ${theme}, in ${lang}`);
          }
        }
      }
    }
  });

  await test('a list of states that would name two captures alike, or leaves its surface or its mode unsaid, fails with the state', () => {
    const studio = { axes: { surface: ['studio'] }, fixture: 'F1' };
    const draw = () => null;
    assert.deepEqual(stateFaults([
      { id: 'a', ...studio },
      { id: 'b', axes: { surface: ['studio', 'portal'] } },
      { id: 'mechanisms', axes: { surface: ['portal'] }, draw },
      { id: 'portal-list', axes: { surface: ['portal'] } },
      { id: 'a-zoom', ...studio, mode: 'zoom200' },
      { id: 'c-focus', ...studio, mode: 'focus' },
      { id: 'd', ...studio, matrix: { widths: [800] } },
      { id: 'e', ...studio, known: { widths: [390] } },
      { id: 'f', axes: { surface: ['studio'] } },
      { id: 'a', ...studio, matrix: { themes: ['light'] } },
    ], MATRIX), [
      'test/e2e/states.mjs, state b: the state b names 2 surface in its axes, where a capture needs exactly one',
      'test/e2e/states.mjs, state mechanisms: a state of the portal begins its id with "portal-"',
      'test/e2e/states.mjs, state portal-list: a state of the portal has a draw(s, combo) that opens its page',
      'test/e2e/states.mjs, state a-zoom: a state of the mode zoom200 ends its id with "-zoom200"',
      'test/e2e/states.mjs, state c-focus: a focus state says the kind of control and its selector (focus: { kind, selector })',
      'test/e2e/states.mjs, state d: its widths [800] are not some of [390,1024,1280,1440]',
      'test/e2e/states.mjs, state e: a known failure names its finding and the widths or languages it holds for (known: { widths, langs, finding })',
      'test/e2e/states.mjs, state f: a state of Studio names its fixture',
      'the capture studio-a-390-light-en.png is named by two states, a and a',
    ]);
    assert.deepEqual(stateFaults(STATES, MATRIX, ALLOWED), [], 'the states of the repository');
    assert.deepEqual(stateFaults([{ id: 'g', ...studio, matrix: { langs: ['de'] } }], MATRIX), ['test/e2e/states.mjs, state g: its langs ["de"] are not some of ["en","fr"]'], 'a language beyond the sweep needs the matrix that allows it');
  });

  await test('the manifest of a capture run holds exactly the states times their matrices, in the form of its schema', () => {
    const schema = JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'e2e', 'captures.schema.json'), 'utf8'));
    const played = STATES.filter((s) => ['hut', 'hut-tab-focus', 'sheet-proposition', 'panel-alone'].includes(s.id));
    const all = declaredCaptures(played, MATRIX).map((c) => c.file);
    assert.equal(all.length, played.reduce((n, s) => n + combinations(s).length, 0), 'one capture per state and combination');
    const whole = captureManifest(played, MATRIX, new Set(all));
    assert.equal(whole.complete, true);
    assert.equal(whole.captures.length, all.length);
    assert.deepEqual(schemaFaults(schema, whole), [], 'the manifest of a whole run against test/e2e/captures.schema.json');
    const first = whole.captures[0];
    assert.deepEqual([first.state, first.check, first.kind, first.surface, first.mode], ['hut', 'state:hut', 'state', 'studio', null]);
    assert.deepEqual(whole.captures.find((c) => c.state === 'hut-tab-focus')?.axes, stateOf('hut-tab-focus').axes, 'a capture carries the axes of its state');
    const short = captureManifest(played, MATRIX, new Set([...all.filter((f) => f !== 'sheet-proposition-390-dark-en.png'), 'sheet-proposition-800-light-en.png']));
    assert.equal(short.complete, false, 'a capture missing, or one no state declares, leaves the manifest incomplete');
    assert.deepEqual(short.missing, [{ file: 'sheet-proposition-390-dark-en.png', state: 'sheet-proposition' }]);
    assert.deepEqual(short.extra, ['sheet-proposition-800-light-en.png']);
    assert.deepEqual(schemaFaults(schema, short), [], 'the manifest of a short run against the schema');
    assert.deepEqual(schemaFaults(schema, { ...whole, more: 1 }), ['$ holds more, which the schema does not name'], 'the schema is held: a member it does not name is a fault');
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
