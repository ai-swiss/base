#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["pinned-external-packages","generated-navigation-maps"]},"title":{"en":"Mounted packages and `change --from` pages (`test/cases/packages-change-from.mjs`): pin verification, tag-moved notices, and page comparison.","fr":"Paquets montés et pages `change --from` (`test/cases/packages-change-from.mjs`): vérification d'épinglage, avis d'étiquette déplacée et comparaison de pages."}}
// C1 Phase 1 (H54, X2, X2c, X229): `change --from` emitting `pages`, safe HTTPS `.tar.gz` archive extraction
// (B2.V23), pure-JS Git tree hash verification (AR4 D), and strict `fetch` protocol/integrity discipline.

import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { createSuite, git, giveAgreement, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { computeGitTreeHash, extractTarGz, fetchHttpsArchive, verifyArchiveTree } from '../../src/core/archive.mjs';
import { fetchTagTree, observeGitCalls } from '../../src/core/git.mjs';

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'PACKAGES CHANGE FROM', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

useHermeticGit();
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c1-pkg-')));

/** Run CLI from source with JSON output. @param {string[]} args @param {{ input?: string, env?: Record<string, string> }} [opts] */
function call(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], { timeoutMs: 120000, input: opts.input, env: { BASE_CONFIG: '', ...(opts.env ?? {}) } });
  return JSON.parse(r.stdout);
}

/** Build a USTAR tar buffer from entries `{ name, type, mode, data, linkname, pax }`. @param {any[]} entries */
function makeTar(entries) {
  const blocks = [];
  const oct = (/** @type {number} */ n, /** @type {number} */ width) => n.toString(8).padStart(width - 1, '0') + '\0';
  const pushHeader = (/** @type {any} */ e) => {
    const h = Buffer.alloc(512, 0);
    Buffer.from(e.name, 'utf8').copy(h, 0, 0, 100);
    Buffer.from(oct(e.mode ?? 0o644, 8)).copy(h, 100);
    Buffer.from(oct(0, 8)).copy(h, 108);
    Buffer.from(oct(0, 8)).copy(h, 116);
    const data = e.data ? Buffer.from(e.data) : Buffer.alloc(0);
    Buffer.from(oct(data.length, 12)).copy(h, 124);
    Buffer.from(oct(1700000000, 12)).copy(h, 136);
    h.fill(0x20, 148, 156);
    h[156] = (e.type ?? '0').charCodeAt(0);
    if (e.linkname) Buffer.from(e.linkname, 'utf8').copy(h, 157, 0, 100);
    Buffer.from('ustar\0').copy(h, 257);
    Buffer.from('00').copy(h, 263);
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += h[i];
    Buffer.from(sum.toString(8).padStart(6, '0') + '\0 ').copy(h, 148);
    blocks.push(h);
    if (data.length > 0) {
      blocks.push(data);
      const pad = (512 - (data.length % 512)) % 512;
      if (pad) blocks.push(Buffer.alloc(pad, 0));
    }
  };
  for (const e of entries) {
    if (e.paxPath) {
      const rec = `path=${e.paxPath}\n`;
      const len = Buffer.byteLength(rec);
      let total = len + String(len).length + 1;
      while (String(total).length + 1 + len !== total) total = String(total).length + 1 + len;
      pushHeader({ name: 'PaxHeader', type: 'x', data: Buffer.from(`${total} ${rec}`, 'utf8') });
    }
    pushHeader(e);
  }
  blocks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(blocks);
}

try {
  await test('H54: change --from rev:HEAD~1 and dir: list pages that would refresh or be removed', () => {
    const dir = join(work, 'h54-repo');
    cpSync(HUT, dir, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', dir);
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'v1');
    const snap = join(work, 'h54-snap');
    cpSync(dir, snap, { recursive: true });

    // Add a new rule to reception/AGENTS.md so reception/INDEX.md would refresh.
    const facePath = join(dir, 'reception', 'AGENTS.md');
    writeFileSync(facePath, `${readFileSync(facePath, 'utf8')}\n### Bivouac\n\nPoint guests to the meadow.\n`);
    git(dir, 'add', 'reception/AGENTS.md');
    git(dir, 'commit', '-q', '-m', 'v2');

    const byRev = call(['-C', dir, 'change', '--from', 'rev:HEAD~1']);
    assert.equal(byRev.exit, 0, JSON.stringify(byRev));
    assert.ok(byRev.result.pages.refresh.includes('reception/INDEX.md'), `expected reception/INDEX.md in pages.refresh: ${JSON.stringify(byRev.result.pages)}`);

    const byDir = call(['-C', dir, 'change', '--from', `dir:${snap}`]);
    assert.equal(byDir.exit, 0, JSON.stringify(byDir));
    assert.ok(byDir.result.pages.refresh.includes('reception/INDEX.md'), `dir: expected reception/INDEX.md in pages.refresh: ${JSON.stringify(byDir.result.pages)}`);

    // Removing a part removes its page in pages.remove.
    rmSync(join(dir, 'kitchen'), { recursive: true, force: true });
    const removed = call(['-C', dir, 'change', '--from', 'rev:HEAD']);
    assert.ok(removed.result.pages.remove.includes('kitchen/INDEX.md'), `expected kitchen/INDEX.md in pages.remove: ${JSON.stringify(removed.result.pages)}`);
  });

  await test('X2: trapped .tar.gz archives are each refused with their explicit cause', () => {
    /** @type {Array<[string, Buffer, RegExp]>} */
    const traps = [
      ['outside root', makeTar([{ name: 'pkg/../escape.md', data: 'x\n' }]), /traversal|outside/i],
      ['absolute path', makeTar([{ name: '/etc/passwd', data: 'x\n' }]), /absolute/i],
      ['symlink', makeTar([{ name: 'pkg/link.md', type: '2', linkname: 'a.md' }]), /symlink/i],
      ['hardlink', makeTar([{ name: 'pkg/hard.md', type: '1', linkname: 'a.md' }]), /hardlink|link/i],
      ['device', makeTar([{ name: 'pkg/dev', type: '3' }]), /device|unsupported/i],
      ['fifo', makeTar([{ name: 'pkg/pipe', type: '6' }]), /fifo|unsupported/i],
      ['duplicate', makeTar([{ name: 'pkg/a.md', data: '1\n' }, { name: 'pkg/a.md', data: '2\n' }]), /duplicate/i],
      ['case collision', makeTar([{ name: 'pkg/Guide.md', data: '1\n' }, { name: 'pkg/guide.md', data: '2\n' }]), /collision|case/i],
    ];
    for (const [label, tar, pattern] of traps) {
      assert.throws(() => extractTarGz(gzipSync(tar)), pattern, `trap ${label} must be refused`);
    }
    // Truncated gzip and truncated tar.
    const goodGz = gzipSync(makeTar([{ name: 'pkg/a.md', data: 'hello\n' }]));
    assert.throws(() => extractTarGz(goodGz.subarray(0, goodGz.length - 8)), /truncated|gzip/i, 'truncated gzip must be refused');
    const shortTar = makeTar([{ name: 'pkg/a.md', data: 'hello world\n' }]).subarray(0, 515);
    assert.throws(() => extractTarGz(gzipSync(shortTar)), /truncated/i, 'truncated tar must be refused');
    // Decompression bomb / size limit.
    const big = Buffer.alloc(64 * 1024, 0x41);
    assert.throws(() => extractTarGz(gzipSync(makeTar([{ name: 'pkg/big.md', data: big }])), { maxBytes: 4096 }), /size|bomb|limit/i, 'size limit must refuse');
    // Safe PAX long path > 100 chars passes cleanly.
    const longPath = `pkg/${'segment/'.repeat(14)}deep-file.md`;
    assert.ok(longPath.length > 100);
    const paxTar = makeTar([{ name: 'truncated-name', paxPath: longPath, data: '# Deep\n' }]);
    const extracted = extractTarGz(gzipSync(paxTar));
    const rel = longPath.slice('pkg/'.length);
    assert.equal(extracted.files.get(rel)?.toString('utf8'), '# Deep\n');
  });

  await test('X2: fetchHttpsArchive refuses HTTP, cleartext redirects, and timeouts', async () => {
    const clearHttp = `${'http'}://example.invalid`;
    await assert.rejects(fetchHttpsArchive({ url: `${clearHttp}/a.tar.gz`, fetchFn: async () => new Response() }), /https/i);
    await assert.rejects(
      fetchHttpsArchive({
        url: 'https://example.invalid/a.tar.gz',
        fetchFn: async () => new Response(null, { status: 302, headers: { location: `${clearHttp}/clear.tar.gz` } }),
      }),
      /https|redirect/i,
    );
    await assert.rejects(
      fetchHttpsArchive({
        url: 'https://example.invalid/slow.tar.gz',
        timeoutMs: 25,
        fetchFn: (_u, init) => new Promise((_res, rej) => {
          const keepAlive = setTimeout(() => rej(new Error('outer-timeout')), 2000);
          init?.signal?.addEventListener('abort', () => { clearTimeout(keepAlive); rej(new Error('timeout')); });
        }),
      }),
      /timeout|abort/i,
    );
  });

  await test('X2c: pure-JS Git tree hash matches real git including executable files, catches 1-byte tamper and export-ignore', () => {
    const repo = join(work, 'x2c-repo');
    mkdirSync(join(repo, 'sub'), { recursive: true });
    git(work, 'init', '-q', '-b', 'main', repo);
    writeFileSync(join(repo, 'AGENTS.md'), '# Pkg\nBASE: 2.0.\n');
    writeFileSync(join(repo, 'sub', 'guide.md'), '# Guide\n');
    writeFileSync(join(repo, 'sub', 'run.sh'), '#!/bin/sh\necho ok\n', { mode: 0o755 });
    git(repo, 'add', '.');
    git(repo, 'update-index', '--chmod=+x', 'sub/run.sh');
    git(repo, 'commit', '-q', '-m', 'init');
    const gitTree = git(repo, 'rev-parse', 'HEAD^{tree}').trim();

    const gz = gzipSync(makeTar([
      { name: 'repo-v1/AGENTS.md', mode: 0o644, data: '# Pkg\nBASE: 2.0.\n' },
      { name: 'repo-v1/sub/guide.md', mode: 0o644, data: '# Guide\n' },
      { name: 'repo-v1/sub/run.sh', mode: 0o755, data: '#!/bin/sh\necho ok\n' },
    ]));
    // An entry at or below a dot name is not delivered and still counts for the tree; an entry `.git` is refused (2.13 step 3).
    const dotted = extractTarGz(gzipSync(makeTar([{ name: 'pkg/.github/a.md', data: 'x\n' }, { name: 'pkg/a.md', data: 'a\n' }])));
    assert.deepEqual([...dotted.files.keys()], ['a.md']);
    assert.deepEqual(dotted.entries.map((e) => e.path), ['.github/a.md', 'a.md']);
    assert.throws(() => extractTarGz(gzipSync(makeTar([{ name: 'pkg/.git/config', data: 'x\n' }, { name: 'pkg/a.md', data: 'a\n' }]))), (/** @type {any} */ err) => err.archiveCause === 'dot entry');
    const extracted = extractTarGz(gz);
    const computed = computeGitTreeHash(extracted.entries);
    assert.equal(computed, gitTree, 'recomputed Git tree hash must match git rev-parse HEAD^{tree}');
    assert.equal(verifyArchiveTree(extracted.entries, gitTree).ok, true);

    // 1-byte tamper fails verification.
    const tampered = extractTarGz(gzipSync(makeTar([
      { name: 'repo-v1/AGENTS.md', mode: 0o644, data: '# Pkg\nBASE: 2.0!\n' },
      { name: 'repo-v1/sub/guide.md', mode: 0o644, data: '# Guide\n' },
      { name: 'repo-v1/sub/run.sh', mode: 0o755, data: '#!/bin/sh\necho ok\n' },
    ])));
    assert.throws(() => verifyArchiveTree(tampered.entries, gitTree), /tree mismatch/i);

    // Archive omitting a file (as export-ignore does) fails tree verification naming export-ignore/export-subst.
    const exportIgnored = extractTarGz(gzipSync(makeTar([
      { name: 'repo-v1/AGENTS.md', mode: 0o644, data: '# Pkg\nBASE: 2.0.\n' },
      { name: 'repo-v1/sub/guide.md', mode: 0o644, data: '# Guide\n' },
    ])));
    assert.throws(() => verifyArchiveTree(exportIgnored.entries, gitTree), /export-ignore|export-subst|tree mismatch/i);
  });

  await test('X2c: a folder with dot names, or of dot names only, gets git\'s tree id from the archive and delivers no dot name', async () => {
    const repo = join(work, 'x2c-dots');
    git(work, 'init', '-q', '-b', 'main', repo);
    const put = (/** @type {string} */ rel, /** @type {string} */ text) => {
      mkdirSync(join(repo, rel, '..'), { recursive: true });
      writeFileSync(join(repo, rel), text);
    };
    put('pack/readme.md', '# Pack\n');
    put('pack/.gitignore', '*.tmp\n');
    put('pack/sub/guide.md', '# Guide\n');
    put('pack/sub/.config/deep/x.md', 'deep\n');
    put('dots/.gitignore', '*\n');
    put('dots/.github/a.md', 'a\n');
    git(repo, 'add', '-f', '.');
    git(repo, 'commit', '-q', '-m', 'v1');
    git(repo, 'tag', 'v1');
    const tarPath = join(work, 'x2c-dots.tar');
    git(repo, 'archive', '--format=tar', '--prefix=repo-v1/', '-o', tarPath, 'v1');
    const gz = gzipSync(readFileSync(tarPath));
    const serve = async () => new Response(gz, { status: 200 });

    const packTree = git(repo, 'rev-parse', 'v1:pack').trim();
    const pack = await fetchHttpsArchive({ url: 'https://forge.example/r/archive/refs/tags/v1.tar.gz', folder: 'pack', expectedTree: packTree, fetchFn: serve });
    assert.deepEqual([pack.tree, pack.verified], [packTree, 'tree']);
    assert.deepEqual([...pack.files.keys()], ['readme.md', 'sub/guide.md']);

    const dotsTree = git(repo, 'rev-parse', 'v1:dots').trim();
    const dots = await fetchHttpsArchive({ url: 'https://forge.example/r/archive/refs/tags/v1.tar.gz', folder: 'dots', expectedTree: dotsTree, fetchFn: serve });
    assert.deepEqual([dots.tree, dots.verified, dots.files.size], [dotsTree, 'tree', 0]);

    // `.git` in any case, at any depth, is refused as git refuses it.
    const upper = gzipSync(makeTar([{ name: 'r/pack/a.md', data: 'a\n' }, { name: 'r/pack/sub/.GIT/config', data: 'x\n' }]));
    assert.throws(() => extractTarGz(upper, { folder: 'pack' }), (/** @type {any} */ err) => err.archiveCause === 'dot entry');
  });

  await test('X229: fetch enforces protocol.allow=never, fsckObjects, refuses ext::/http://, verifies tree with git', async () => {
    const dir = join(work, 'x229-holder');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);

    const clearProto = 'http';
    for (const badRepo of ['ext::sh -c touch /tmp/pwn', `${clearProto}://example.invalid/r.git`, 'git://example.invalid/r.git']) {
      const r = call(['-C', dir, 'change', '--edits', '-'], { input: `${JSON.stringify(['fetch', 'bad', badRepo, 'v1'])}\n` });
      assert.equal(r.exit, 2, `bad repo ${badRepo} must be refused`);
      assert.deepEqual([r.refusal.code, r.refusal.cause], ['R05', 'other kind']);
    }

    // Observe git arguments for an https:// fetch: protocol.allow=never + https/ssh allowed + fetch.fsckObjects=true.
    /** @type {string[][]} */
    const seenArgs = [];
    await observeGitCalls((a) => seenArgs.push(a), async () => {
      await assert.rejects(
        fetchTagTree(dir, { repo: 'https://127.0.0.1:1/nope.git', tag: 'v1', folder: '.', timeoutMs: 2000 }, () => { throw new Error('not fetched'); }),
        /not fetched/,
      );
    });
    const fetchCall = seenArgs.find((a) => a.includes('fetch'));
    assert.ok(fetchCall, `expected a git fetch call: ${JSON.stringify(seenArgs)}`);
    const joined = fetchCall.join(' ');
    assert.ok(joined.includes('protocol.allow=never'), `missing protocol.allow=never: ${joined}`);
    assert.ok(joined.includes('protocol.https.allow=always'), `missing protocol.https.allow=always: ${joined}`);
    assert.ok(joined.includes('protocol.ssh.allow=always'), `missing protocol.ssh.allow=always: ${joined}`);
    assert.ok(joined.includes('fetch.fsckObjects=true'), `missing fetch.fsckObjects=true: ${joined}`);
    assert.ok(!joined.includes('protocol.file.allow=always'), `remote https fetch must never enable file protocol: ${joined}`);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
