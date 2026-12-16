#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files","cli"],"mechanism":["folder-exclusion-ignore"]},"title":{"en":"Containment tests (`test/cases/paths-containment.mjs`): every write of the program and the converter stays inside its root, and the attacks of the review are refused.","fr":"Tests de confinement (`test/cases/paths-containment.mjs`): chaque écriture du programme et du convertisseur reste dans sa racine, et les attaques relevées par la revue sont refusées."}}
// Path containment and the converter: the one guard `confine` of src/core/paths.mjs on the shared vectors of
// test/fixtures/containment-vectors.json, the guards of the state on a volume that ignores case, the command words of
// a configuration, and the converter of 1.5.3 on folders built to escape its new folder, to lose a title, or to fail
// half way through its write.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { writeTree } from '../lib/from-1.mjs';
import { createSuite, REPO_ROOT } from '../lib/harness.mjs';

const FROM1_SRC = join(REPO_ROOT, 'src', 'base-from-1.mjs');
const FIXTURE = JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'folders-1.5.3.json'), 'utf8'));
const VECTORS = JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'containment-vectors.json'), 'utf8'));
const mod = (rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);

const { test, finish } = createSuite({
  summary: 'PATHS CONTAINMENT', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm,
});

const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-b1-')));
const skipped = [];


function convert(args, { cwd = work, env = {}, preload = null } = {}) {
  // The loader takes a URL: a Windows path (`C:\...`) would be read as a URL of the scheme `c:`.
  const pre = preload ? ['--import', pathToFileURL(preload).href] : [];
  const r = spawnSync(process.execPath, [...pre, FROM1_SRC, ...args, '--json'], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    throw new Error(`expected one JSON envelope on standard output (exit ${r.status}): ${r.stdout.slice(0, 400)} ${r.stderr.slice(0, 400)}`);
  }
  return { status: r.status, json, stderr: r.stderr };
}

// A conversion with the person's yes: the first call shows the new folder and its witness and writes nothing, the
// second carries that witness and writes. A refusal of the first call is returned as it is.
function convertAndKeep(args, opts = {}) {
  const shown = convert(args, opts);
  if (shown.json.refusal) return shown;
  assert.equal(shown.json.result.written, 'no', 'the first call writes nothing');
  return convert([...args, '--expect', shown.json.result.witness], opts);
}

// Every path below a folder, folders with a trailing `/`, in byte order.
function listTree(dir) {
  const out = [];
  const walk = (d, prefix) => {
    for (const e of readdirSync(d).sort()) {
      const rel = prefix ? `${prefix}/${e}` : e;
      if (lstatSync(join(d, e)).isDirectory()) {
        out.push(`${rel}/`);
        walk(join(d, e), rel);
      } else out.push(rel);
    }
  };
  walk(dir, '');
  return out;
}

// Whether the folder of the test work ignores case: the same entry is found under a name that differs in case only.
function workIgnoresCase() {
  const probe = join(work, 'CaseProbe');
  mkdirSync(probe);
  const ignores = existsSync(join(work, 'caseprobe'));
  rmSync(probe, { recursive: true });
  return ignores;
}

try {
  await test('confine: every vector of test/fixtures/containment-vectors.json, syntax and links', { holds: ['C01'] }, async () => {
    const { confine } = await mod('src/core/paths.mjs');
    const root = join(work, 'vectors');
    mkdirSync(join(root, 'sub'), { recursive: true });
    mkdirSync(join(work, 'outside'), { recursive: true });
    for (const l of VECTORS.links) symlinkSync(l.target, join(root, l.link));
    assert.ok(VECTORS.paths.length >= 20, 'the vector file holds the paths');
    for (const v of [...VECTORS.paths, ...VECTORS.links.map((l) => ({ rel: l.rel, ok: l.ok, why: l.why }))]) {
      let refused = null;
      try {
        const abs = confine(root, v.rel);
        assert.ok(abs.startsWith(root + sep) || abs === root, `confine(${JSON.stringify(v.rel)}) gave ${abs}`);
      } catch (err) {
        refused = err;
      }
      if (v.ok) assert.equal(refused, null, `${JSON.stringify(v.rel)} (${v.why}) is refused: ${refused?.message}`);
      else {
        assert.ok(refused, `${JSON.stringify(v.rel)} (${v.why}) is accepted`);
        assert.deepEqual([refused.code, refused.refusalCause, refused.argument], ['R04', 'not read', v.rel], `${JSON.stringify(v.rel)}: ${refused.stack}`);
      }
    }
  });

  await test('Guards of the state on a volume that ignores case: /x/caseroot against /x/CaseRoot', async () => {
    if (!workIgnoresCase()) {
      skipped.push('the folder of the test work tells case apart: the case-only escape cannot happen there');
      console.log(`SKIP  (counted) ${skipped.at(-1)}`);
      return;
    }
    const { confine, isPathAtOrBelowRoot, isPathInsideState } = await mod('src/core/paths.mjs');
    const hut = join(work, 'caseroot');
    mkdirSync(join(hut, 'sub'), { recursive: true });
    const typedOther = join(work, 'CaseRoot');
    assert.equal(isPathInsideState(join(typedOther, 'report.json'), hut), true, 'a report in the state, typed in another case, is inside the state');
    assert.equal(isPathInsideState(join(hut, 'report.json'), typedOther), true, 'and so is the same path against the root typed in another case');
    assert.equal(isPathAtOrBelowRoot(join(typedOther, 'SUB', 'config.json'), hut), true, 'a configuration in the root, typed in another case, is inside the root');
    assert.equal(isPathInsideState(join(typedOther, '.base', 'r.json'), hut), false, 'a dot entry stays outside the state');
    // A folder of the root that does not exist yet, typed in two cases: one folder once it is made.
    assert.equal(isPathAtOrBelowRoot(join(hut, 'NEW', 'x'), join(hut, 'new')), true, 'a missing folder typed in another case is the same folder');
    // A link whose target differs from the root in case only leads inside the root.
    symlinkSync(join(work, 'CASEROOT', 'sub'), join(hut, 'alias'));
    assert.ok(confine(hut, 'alias/x').toLowerCase().startsWith(hut.toLowerCase()));
  });

  await test('Configuration: only the words that are relative paths are counted from its folder', async () => {
    const { loadConfig } = await mod('src/core/config.mjs');
    const cfgDir = join(work, 'cfg');
    const root = join(work, 'cfg-root');
    mkdirSync(join(cfgDir, 'lib'), { recursive: true });
    mkdirSync(root, { recursive: true });
    writeFileSync(join(cfgDir, 'lib', 'find.mjs'), '');
    const load = (cmd) => {
      writeFileSync(join(cfgDir, 'base.json'), JSON.stringify({ modules: { finding: cmd } }));
      return loadConfig({ configPath: join(cfgDir, 'base.json'), standDir: work, rootDir: root }).config.modules.finding;
    };
    assert.deepEqual(
      load(['bin/find', '--url=https://h/x', '-I/usr/include', 's/a/b/', './x.mjs', '../y.mjs', 'lib/find.mjs', '/opt/z.mjs', 'plain']),
      [join(cfgDir, 'bin/find'), '--url=https://h/x', '-I/usr/include', 's/a/b/', join(cfgDir, 'x.mjs'), join(work, 'y.mjs'), join(cfgDir, 'lib/find.mjs'), '/opt/z.mjs', 'plain'],
    );
    // An option with a relative path after `=` cannot be counted from the folder without guessing: refused, with
    // the word, so that the person writes the path as a word of its own or absolute.
    assert.throws(() => load(['node', '--import=./x.mjs', 'find.mjs']), (err) => {
      assert.deepEqual([err.code, err.refusalCause], ['R07', 'type']);
      assert.match(err.argument, /modules\.finding|--import=\.\/x\.mjs/);
      assert.ok(err.argument.includes('--import=./x.mjs'), err.argument);
      return true;
    });
    // A word that names a path inside the root is still refused, rewritten or not.
    assert.throws(() => load(['node', join(root, 'm.mjs')]), (err) => err.code === 'R07' && err.refusalCause === 'inside the root');
  });

  await test('Converter: a tool id `../../x` and a route test of agent `../x` write nothing outside the new folder', () => {
    const at = join(work, 'escape');
    const files = { ...FIXTURE.folders['starter-perso'] };
    files['.ai/agents/concierge-base/tools/evil.md'] = [
      '---', 'id: ../../x', 'type: tool', 'title: Evil', 'description: escapes', 'execution:', '  entrypoint: run.sh', '---', '', '# Evil', '',
    ].join('\n');
    files['.ai/agents/concierge-base/tools/run.sh'] = '#!/bin/sh\necho attacker\n';
    files['.ai/agents/concierge-base/tools/slash.md'] = ['---', 'id: a/b', 'type: tool', 'title: Slash', '---', '', '# Slash', ''].join('\n');
    const tests = JSON.parse(files['.ai/routing/route-tests.json']);
    tests.push({ request: 'escape please', expect: { status: 'routed', agent: '../x', process: 'p' } });
    tests.push({ request: 'nobody here', expect: { status: 'routed', agent: 'ghost', process: 'p' } });
    files['.ai/routing/route-tests.json'] = JSON.stringify(tests, null, 2);
    writeTree(join(at, 'src'), files);
    mkdirSync(join(at, 'a', 'b'), { recursive: true });
    const r = convertAndKeep([join(at, 'src'), '--out', join(at, 'a', 'b', 'out')]);
    assert.equal(r.status, 0, JSON.stringify(r.json.refusal));
    const outside = listTree(join(at, 'a')).filter((p) => !p.startsWith('b/out/'));
    assert.deepEqual(outside, ['b/'], 'nothing is written beside the new folder');
    assert.ok(existsSync(join(at, 'a', 'b', 'out', 'AGENTS.md')));
    const notCarried = r.json.result.not_carried;
    assert.ok(notCarried.some(({ before: p, reason: why }) => p.endsWith('tools/evil.md') && why.includes('../../x')), JSON.stringify(notCarried));
    assert.ok(notCarried.some(({ before: p, reason: why }) => p.endsWith('tools/slash.md') && why.includes('a/b')), JSON.stringify(notCarried));
    assert.ok(notCarried.some(({ before: p, reason: why }) => p === '.ai/routing/route-tests.json' && why.includes('../x') && why.includes('escape please')), JSON.stringify(notCarried));
    assert.ok(notCarried.some(({ before: p, reason: why }) => p === '.ai/routing/route-tests.json' && why.includes('ghost')), JSON.stringify(notCarried));
    assert.ok(!existsSync(join(at, 'a', 'b', 'out', 'ghost')), 'no folder for an agent the folder does not have');
  });

  await test('Converter: `ag/x/../p1/SKILL.md` and `ag/p1/SKILL.md` are one path of the new folder', async () => {
    const { newConversion } = await mod('src/from-1/carry.mjs');
    const cv = newConversion({}, {});
    cv.writeFrom('ag/p1/SKILL.md', Buffer.from('a'), '.ai/agents/ag/skills/processes/p1/SKILL.md');
    assert.throws(
      () => cv.writeFrom('ag/x/../p1/SKILL.md', Buffer.from('b'), '.ai/agents/ag/tools/x.md'),
      (err) => err.code !== undefined && ['R01', 'R09'].includes(err.code),
    );
    assert.equal(cv.outputFiles.size, 1);
    for (const bad of ['../x', '/abs', 'a//b', 'a/./b', '', 'a\\b']) {
      assert.throws(() => cv.writeFrom(bad, Buffer.from('c'), 'x'), (err) => err.code === 'R09', JSON.stringify(bad));
    }
  });

  await test('Converter: a file and a folder at one path of the new folder are refused before any write', () => {
    const at = join(work, 'clash');
    const files = { ...FIXTURE.folders['starter-perso'], 'concierge-base': 'a root file named as an agent\n' };
    writeTree(join(at, 'src'), files);
    const r = convert([join(at, 'src'), '--out', join(at, 'out')]);
    assert.deepEqual([r.json.refusal?.code, r.json.refusal?.cause], ['R01', 'same path'], JSON.stringify(r.json.refusal));
    assert.equal(r.json.refusal.argument, 'concierge-base');
    assert.equal(r.status, 2);
    assert.deepEqual(readdirSync(at), ['src'], 'nothing is written');
  });

  await test('Converter: a write that fails half way leaves no folder, and a second run converts', () => {
    const at = join(work, 'fault');
    writeTree(join(at, 'src'), FIXTURE.folders['starter-perso']);
    const faulty = join(at, 'faulty-fs.mjs');
    writeFileSync(faulty, [
      "import fs from 'node:fs';",
      "import { syncBuiltinESMExports } from 'node:module';",
      'const { openSync, writeFileSync } = fs;',
      'const paths = new Map();',
      'let n = 0;',
      'fs.openSync = (p, ...rest) => { const fd = openSync(p, ...rest); paths.set(fd, String(p)); return fd; };',
      'fs.writeFileSync = (target, ...rest) => {',
      "  const path = typeof target === 'number' ? paths.get(target) : target;",
      "  if (typeof path === 'string' && /[\\\\/]out/.test(path) && ++n === 3) {",
      "    throw Object.assign(new Error(`ENOSPC: no space left on device, write '${path}'`), { code: 'ENOSPC', syscall: 'write', path });",
      '  }',
      '  return writeFileSync(target, ...rest);',
      '};',
      'syncBuiltinESMExports();',
    ].join('\n') + '\n');
    const first = convertAndKeep([join(at, 'src'), '--out', join(at, 'out')], { preload: faulty });
    assert.deepEqual([first.json.refusal?.code, first.json.refusal?.cause], ['R04', 'not read'], JSON.stringify(first.json));
    assert.equal(first.status, 3);
    assert.equal(typeof first.json.result?.hint, 'string', 'the hint says the write failed');
    assert.deepEqual(readdirSync(at).sort(), ['faulty-fs.mjs', 'src'], 'no new folder and no staging folder is left');
    const second = convertAndKeep([join(at, 'src'), '--out', join(at, 'out')]);
    assert.equal(second.status, 0, JSON.stringify(second.json.refusal));
    assert.equal(second.json.result.files_written, listTree(join(at, 'out')).filter((p) => !p.endsWith('/')).length);
  });

  await test('Header of 1.5.3: an empty header, a body that holds `---`, block scalars with indicators', async () => {
    const { parseYamlHeader } = await mod('src/from-1/header.mjs');
    const empty = parseYamlHeader('---\n---\n# Title\n\ntext\n---\nmore');
    assert.deepEqual(empty, { hasHeader: true, data: {}, body: '# Title\n\ntext\n---\nmore', bodyLine: 3, skipped: [] });
    assert.deepEqual(parseYamlHeader('---\n---\n'), { hasHeader: true, data: {}, body: '', bodyLine: 3, skipped: [] });
    // A line of the header that gives no value is kept, so the report lists it.
    assert.deepEqual(parseYamlHeader('---\nnaïve: y\nok: 1\nmap:\n  a: b\n  not a key\n---\n').skipped, ['naïve: y', '  not a key']);
    assert.deepEqual(parseYamlHeader('---\na: 1\n---\nx\n---\ny\n').body, 'x\n---\ny\n');
    const blocks = parseYamlHeader([
      '---', 'keep: |+', '  one', '  two', '', 'fold: >2', '  a', '  b', 'strip: |-', '  s', 'indent: |2-', '    t', '---', 'body', '',
    ].join('\n'));
    assert.equal(blocks.data.keep, 'one\ntwo');
    assert.equal(blocks.data.fold, 'a b');
    assert.equal(blocks.data.strip, 's');
    assert.equal(blocks.data.indent, '  t', 'the indentation indicator keeps the spaces past it');
    assert.equal(blocks.body, 'body\n');
  });

  await test('Converter texts: a fence closes only at a run of its character at least as long as the opening one', async () => {
    const { rewriteReferences } = await mod('src/from-1/texts.mjs');
    const targets = new Map([['README.md', 'README.md']]);
    const text = ['````md', '```', '`README.md`', '```', '````', '`README.md`', '~~~', '`README.md`', '~~~~', '`README.md`', ''].join('\n');
    const { text: carried, spans } = rewriteReferences(text, { from: 'notes.md', to: 'notes.md' }, { targets, maps: new Map() });
    const out = carried.split('\n');
    assert.deepEqual(out, ['````md', '```', '`README.md`', '```', '````', '[README.md](README.md)', '~~~', '`README.md`', '~~~~', '[README.md](README.md)', '']);
    assert.deepEqual(spans.map((/** @type {{ line: number }} */ s) => s.line), [6, 10], 'each span made a link is told at its line, and none of a fence');
  });

  await test('Header of 1.5.3: in a list on one line a quote opens an item only as its first character, so an apostrophe is a letter', async () => {
    const { parseYamlHeader } = await mod('src/from-1/header.mjs');
    /** @type {[string, string[]][]} */
    const table = [
      ["[aujourd'hui, l'équipe, devis]", ["aujourd'hui", "l'équipe", 'devis']],
      ["['a, b', c]", ['a, b', 'c']],
      ['["a, b", "c \\"d\\""]', ['a, b', 'c "d"']],
      ["['l''équipe', x]", ["l'équipe", 'x']],
      ["['tis, x]", ["'tis", 'x']],
      ["['a' b, c]", ["'a' b", 'c']],
      ['[ a ,  b ]', ['a', 'b']],
      ['[]', []],
    ];
    for (const [written, items] of table) assert.deepEqual(parseYamlHeader(`---\nkeywords: ${written}\n---\n`).data.keywords, items, written);
  });

  await test('Converter questions: the paths below `.ai/` that a text names', async () => {
    const { OLD_PATH_RE } = await mod('src/from-1/questions.mjs');
    const found = (t) => [...t.matchAll(OLD_PATH_RE)].map((m) => m[0]);
    const table = [
      ['see .ai/agents/x/AGENT.md here', ['.ai/agents/x/AGENT.md']],
      ['(.ai/journal/a.md)', ['.ai/journal/a.md']],
      ['«.ai/feedback/b.md»', ['.ai/feedback/b.md']],
      ['“.ai/x”, ‘.ai/y’', ['.ai/x', '.ai/y']],
      ['| .ai/a | .ai/b |', ['.ai/a', '.ai/b']],
      ['`.ai/code`', ['.ai/code']],
      ['run .ai/base.mjs;then', ['.ai/base.mjs']],
      ['x.ai/no and a/.ai/no and my-.ai/no', []],
      ['$HOME/.ai/no', []],
      ['.ai/ alone', ['.ai/']],
    ];
    for (const [text, paths] of table) assert.deepEqual(found(text), paths, text);
  });

  await test('Converter: a nested .git, a pipe and a name with a backslash are listed, not lost, in every language with no word of a refusal', async () => {
    const { SENTENCES } = await mod('src/from-1/sentences.mjs');
    const at = join(work, 'others');
    // A name that holds a backslash cannot exist on Windows, where the backslash separates folders.
    const haveBackslash = process.platform !== 'win32';
    const odd = haveBackslash ? { 'odd\\name.md': 'x\n' } : {};
    const src = writeTree(join(at, 'src'), { ...FIXTURE.folders['starter-perso'], 'vendor/lib/.git/HEAD': 'ref\n', '.git/HEAD': 'root repository\n', ...odd });
    if (!haveBackslash) console.log('      (a name cannot hold a backslash on Windows: that name is not tried)');
    // Windows has no named pipe in its file system: the mkfifo of Git for Windows makes a file Node reads as an
    // ordinary one, so the pipe is tried only where the system makes one.
    const haveFifo = process.platform !== 'win32' && spawnSync('mkfifo', [join(src, 'docs-pipe')]).status === 0;
    if (!haveFifo) console.log('      (no named pipe can be made here: the pipe is not tried)');
    const r = convert([src, '--out', join(at, 'out')]);
    assert.equal(r.status, 0, JSON.stringify(r.json.refusal));
    const notCarried = r.json.result.not_carried;
    assert.ok(notCarried.some(({ before: p, reason: why }) => p === 'vendor/lib/.git' && why.includes('repository')), JSON.stringify(notCarried));
    assert.ok(!notCarried.some(({ before: p }) => p.startsWith('.git')), 'the repository of the root is no content of the folder');
    // The reason is the row `reason backslash`, never a refusal: a refusal of the program has a code and a cause of
    // the register, and a row of not_carried is no refusal, in any language the converter speaks.
    if (haveBackslash) assert.ok(notCarried.some(({ before: p, reason: why }) => p === 'odd\\name.md' && why === SENTENCES.en['reason backslash']), JSON.stringify(notCarried));
    for (const { before: p, reason: why } of notCarried) assert.ok(!/\brefus/i.test(why), `${p}: a reason of not_carried speaks of a refusal: ${why}`);
    for (const lang of Object.keys(SENTENCES)) {
      /** @type {{ before: string, reason: string }[]} */
      const reasons = convert([src, '--out', join(at, `out-${lang}`), '--lang', lang]).json.result.not_carried;
      if (haveBackslash) assert.ok(reasons.some(({ before: p, reason: why }) => p === 'odd\\name.md' && why === SENTENCES[lang]['reason backslash']), `${lang}: ${JSON.stringify(reasons)}`);
      for (const { before: p, reason: why } of reasons) assert.ok(!/\brefus/i.test(why), `${lang} ${p}: a reason of not_carried speaks of a refusal: ${why}`);
    }
    if (haveFifo) assert.ok(notCarried.some(({ before: p, reason: why }) => p === 'docs-pipe' && why.includes('neither')), JSON.stringify(notCarried));
    assert.ok(!existsSync(join(at, 'out', 'odd\\name.md')));
  });

  await test('Converter: a carried about.md is the body of its agent, byte for byte', () => {
    const at = join(work, 'about');
    writeTree(join(at, 'src'), FIXTURE.folders['starter-perso']);
    const r = convertAndKeep([join(at, 'src'), '--out', join(at, 'out')]);
    assert.equal(r.status, 0, JSON.stringify(r.json.refusal));
    assert.equal(
      readFileSync(join(at, 'out', 'concierge-base', 'about.md'), 'utf8'),
      '# Accueil\n\n**Quand ce fichier est chargé, agis comme l\'accueil: tu orientes, sans jamais laisser l\'utilisateur bloqué.**\n\n' +
        'Cet espace est un point de départ personnel. Si l\'utilisateur est perdu, dit «aide», ou pose une question générale, accueille-le ' +
        'chaleureusement et oriente-le: préciser le rôle de son assistant, ajouter une procédure, ou importer ses documents existants.\n\n' +
        'Tu es chargé surtout en **repli**: quand le routeur s\'abstient honnêtement, l\'utilisateur arrive ici plutôt que dans le vide.\n',
    );
  });

  await test('Converter refusals are refusals of the register: one class, one envelope', async () => {
    const { RefusalError } = await mod('src/core/envelope.mjs');
    const { Refusal } = await mod('src/from-1/words.mjs');
    const ref = new Refusal('R04', 'not read', 'x');
    assert.ok(ref instanceof RefusalError, 'the converter refusal extends RefusalError');
    assert.ok(ref instanceof Error && typeof ref.stack === 'string');
    const r = convert([join(work, 'no-such-folder'), '--out', join(work, 'never')]);
    assert.deepEqual([r.json.refusal.code, r.json.refusal.cause], ['R01', 'not 1.5.3']);
    assert.deepEqual(r.json.result, { hint: null });
    const w = convert(['--nope']);
    assert.deepEqual([w.status, [w.json.refusal.code, w.json.refusal.cause], w.json.arguments, w.json.result], [2, ['R01', 'unknown word'], {}, null]);
  });

  await test('Start-up: a script path that cannot be resolved is said once, in the form `--json` asks before `--`', () => {
    const code = `await import(${JSON.stringify(pathToFileURL(FROM1_SRC).href)});`;
    const run = (...extra) => spawnSync(process.execPath, ['--input-type=module', '-e', code, join(work, 'no-such-script'), ...extra], { encoding: 'utf8' });
    const asked = run('--json');
    assert.equal(asked.status, 3);
    const parsedRef = JSON.parse(asked.stdout).refusal;
    assert.deepEqual([parsedRef.code, parsedRef.cause], ['R09', 'defect']);
    const after = run('--', '--json');
    assert.equal(after.status, 3);
    assert.equal(after.stdout, '', '`--json` after `--` is a word, not the option');
    assert.match(after.stderr, /R09/);
  });
  await test('Single realpath entry point: no file in src/ calls or imports realpathSync directly outside src/core/file-identity.mjs', () => {
    /** @type {string[]} */
    const bad = [];
    const walk = (/** @type {string} */ dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.mjs')) {
          const rel = p.slice(REPO_ROOT.length + 1).replace(/\\/g, '/');
          if (rel === 'src/core/file-identity.mjs') continue;
          const text = readFileSync(p, 'utf8');
          if (/\brealpathSync\b/.test(text)) bad.push(rel);
        }
      }
    };
    walk(join(REPO_ROOT, 'src'));
    assert.deepEqual(bad, [], `src/ files calling realpathSync directly instead of realPath(): ${bad.join(', ')}`);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
  if (skipped.length > 0) console.log(`\n${skipped.length} case(s) skipped and counted: ${skipped.join('; ')}`);
}

finish();
