#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","files"]},"title":{"en":"Windows and OS failure classes (`test/cases/platform-windows.mjs`): shell quoting, `CONIN$`/`CONOUT$`, `convert.c` parity, ACL checks, named pipes, link retries, and path limits.","fr":"Windows et classes d'échec système (`test/cases/platform-windows.mjs`): échappement shell, `CONIN$`/`CONOUT$`, matrice `convert.c`, ACL, tubes nommés, réessais de liens et limites de chemin."}}
// C7-windows (A56, M58, H43, H82, X238): Windows shell quoting, CONIN$/CONOUT$, git workingForm convert.c matrix,
// Windows ACL unsafeAncestor, Windows named pipe binds, PowerShell 5.1/7 quoting for `,` and `@`, x64 platforms.tsv,
// Windows CreateHardLinkW retry/failure classes, and OS-specific failure classes (FlushFileBuffers O_RDWR, delete-pending
// retry, 260-char MAX_PATH & 143-byte eCryptfs limits, junctions/mount points, SMB/NFS EEXIST re-read & ESTALE).

import assert from 'node:assert/strict';
import fs, { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, giveAgreement, realPath, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { openAgreed } from '../../src/core/agreed.mjs';
import { terminalPaths } from '../../src/core/attest.mjs';
import { initKeep, makeSteps, runSteps } from '../../src/core/consent.mjs';
import { DiskPort } from '../../src/core/fsport.mjs';
import { workingForm } from '../../src/core/gitbind.mjs';
import { callText, quoteWord, shellFamily } from '../../src/core/next.mjs';
import { plainStore } from '../../src/core/plain.mjs';
import { parseIcaclsUnsafe } from '../../src/core/tool-script.mjs';
import { historyCommand } from '../../src/ops/why.mjs';
import { parseHttpBind } from '../../src/server/bind.mjs';

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'PLATFORM WINDOWS', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

useHermeticGit();
const work = realPath(mkdtempSync(join(tmpdir(), 'base-c7-win-')));

/** Temporarily patch a method of `node:fs` across ESM live bindings. */
function withFsPatch(/** @type {string} */ name, /** @type {(orig: Function) => Function} */ wrap, /** @type {() => void} */ fn) {
  const orig = /** @type {any} */ (fs)[name];
  /** @type {any} */ (fs)[name] = wrap(orig);
  syncBuiltinESMExports();
  try {
    fn();
  } finally {
    /** @type {any} */ (fs)[name] = orig;
    syncBuiltinESMExports();
  }
}

/** Run one plain-binding keep on a custom DiskPort. */
function runPlainKeep(/** @type {string} */ dir, /** @type {Map<string, Buffer | null>} */ named, /** @type {string} */ witness, /** @type {object} */ portOpts = {}) {
  const baseId = openAgreed(dir).id ?? 'none';
  const store = plainStore({ side: '.base' });
  const port = new DiskPort(dir, { sideRoot: dir, gitignore: true, ...portOpts });
  return { out: runSteps(makeSteps(store), initKeep({ who: 'c7-test', named, witness, base: baseId }), port), port };
}

try {
  await test('A56: why quotes according to shell family (POSIX, PowerShell, cmd.exe)', () => {
    assert.equal(shellFamily({}, 'darwin'), 'posix');
    assert.equal(shellFamily({ MSYSTEM: 'MINGW64' }, 'win32'), 'posix');
    assert.equal(shellFamily({}, 'win32'), 'powershell');
    assert.equal(shellFamily({ BASE_SHELL: 'cmd' }, 'win32'), 'cmd');
    assert.equal(shellFamily({ PROMPT: '$P$G' }, 'win32'), 'cmd');

    assert.equal(historyCommand(13, 15, 'AGENTS.md', 'posix'), 'git log -L 13,15:AGENTS.md');
    assert.equal(historyCommand(7, 9, 'front desk/AGENTS.md', 'posix'), "git log -L 7,9:'front desk/AGENTS.md'");
    assert.equal(historyCommand(13, 15, 'AGENTS.md', 'powershell'), "git log -L '13,15:AGENTS.md'");
    assert.equal(historyCommand(7, 9, "o'reilly/AGENTS.md", 'powershell'), "git log -L '7,9:o''reilly/AGENTS.md'");
    assert.equal(historyCommand(7, 9, 'front desk/AGENTS.md', 'cmd'), 'git log -L "7,9:front desk/AGENTS.md"');
  });

  await test('A56: attest uses \\\\.\\CONIN$ and \\\\.\\CONOUT$ on Windows and /dev/tty on POSIX', () => {
    assert.deepEqual(terminalPaths('win32'), { input: '\\\\.\\CONIN$', output: '\\\\.\\CONOUT$' });
    assert.deepEqual(terminalPaths('darwin'), { input: '/dev/tty', output: '/dev/tty' });
    assert.deepEqual(terminalPaths('linux'), { input: '/dev/tty', output: '/dev/tty' });
  });

  await test('A56: git workingForm Windows branch matches convert.c matrix', () => {
    const lf = Buffer.from('a\nb\n', 'latin1');
    const crlf = Buffer.from('a\r\nb\r\n', 'latin1');
    const bin = Buffer.from('a\x00\nb\n', 'latin1');
    const withCr = Buffer.from('a\rb\n', 'latin1');

    // Windows default (core.autocrlf false/unset, core.eol native/unset): text=set and text=auto convert LF -> CRLF.
    assert.deepEqual(workingForm(lf, { text: 'set', eol: 'unspecified' }, { autocrlf: 'false', coreEol: null, windows: true }), crlf);
    assert.deepEqual(workingForm(lf, { text: 'set', eol: 'unspecified' }, { autocrlf: 'false', coreEol: 'native', windows: true }), crlf);
    assert.deepEqual(workingForm(lf, { text: 'set', eol: 'unspecified' }, { autocrlf: 'false', coreEol: 'lf', windows: true }), lf);
    assert.deepEqual(workingForm(lf, { text: 'set', eol: 'unspecified' }, { autocrlf: 'false', coreEol: null, windows: false }), lf);
    assert.deepEqual(workingForm(lf, { text: 'auto', eol: 'unspecified' }, { autocrlf: null, coreEol: null, windows: true }), crlf);
    assert.deepEqual(workingForm(bin, { text: 'auto', eol: 'unspecified' }, { autocrlf: 'true', coreEol: null, windows: true }), bin);
    assert.deepEqual(workingForm(withCr, { text: 'auto', eol: 'unspecified' }, { autocrlf: 'true', coreEol: null, windows: true }), withCr);
    assert.deepEqual(workingForm(lf, { text: 'unset', eol: 'crlf' }, { autocrlf: 'true', coreEol: 'crlf', windows: true }), lf);
    assert.deepEqual(workingForm(lf, { text: 'unspecified', eol: 'unspecified' }, { autocrlf: 'true', coreEol: null, windows: true }), crlf);
    assert.deepEqual(workingForm(lf, { text: 'unspecified', eol: 'unspecified' }, { autocrlf: 'false', coreEol: 'crlf', windows: true }), lf);
    assert.deepEqual(workingForm(lf, { text: 'unspecified', eol: 'crlf' }, { autocrlf: 'input', coreEol: 'lf', windows: true }), crlf);
    assert.deepEqual(workingForm(lf, { text: 'set', eol: 'lf' }, { autocrlf: 'true', coreEol: 'crlf', windows: true }), lf);
    assert.deepEqual(workingForm(lf, { text: 'input', eol: 'unspecified' }, { autocrlf: 'true', coreEol: 'crlf', windows: true }), lf);
  });

  await test('A56: unsafeAncestor parses Windows icacls ACL output cleanly across locales and stock OS folders', () => {
    const stockRoot = [
      'C:\\ NT AUTHORITY\\Authenticated Users:(OI)(CI)(IO)(M)',
      '    NT AUTHORITY\\Authenticated Users:(AD)',
      '    BUILTIN\\Users:(OI)(CI)(RX)',
      '    NT AUTHORITY\\SYSTEM:(OI)(CI)(F)',
      '    BUILTIN\\Administrators:(OI)(CI)(F)',
      'Successfully processed 1 files; Failed processing 0 files',
    ].join('\n');
    assert.equal(parseIcaclsUnsafe(stockRoot, 'C:\\', 'WIN11\\alice', { isDriveRoot: true }), false);

    const stockCache = [
      'C:\\Users\\alice\\AppData\\Local\\base\\cache NT AUTHORITY\\SYSTEM:(I)(OI)(CI)(F)',
      '                                          BUILTIN\\Administrators:(I)(OI)(CI)(F)',
      '                                          WIN11\\alice:(I)(OI)(CI)(F)',
    ].join('\n');
    assert.equal(parseIcaclsUnsafe(stockCache, 'C:\\Users\\alice\\AppData\\Local\\base\\cache', 'WIN11\\alice'), false);

    const frSafe = [
      'C:\\Users\\alice\\AppData\\Local\\base AUTORITE NT\\Système:(I)(OI)(CI)(F)',
      '                                     BUILTIN\\Administrateurs:(I)(OI)(CI)(F)',
      '                                     WIN11\\alice:(I)(OI)(CI)(F)',
    ].join('\n');
    assert.equal(parseIcaclsUnsafe(frSafe, 'C:\\Users\\alice\\AppData\\Local\\base', 'WIN11\\alice'), false);

    const worldWritable = [
      'C:\\shared\\cache Everyone:(OI)(CI)(M)',
      '                 NT AUTHORITY\\SYSTEM:(I)(OI)(CI)(F)',
    ].join('\n');
    assert.equal(parseIcaclsUnsafe(worldWritable, 'C:\\shared\\cache', 'WIN11\\alice'), true);

    const frEveryone = 'C:\\partage Tout le monde:(OI)(CI)(W)\n';
    assert.equal(parseIcaclsUnsafe(frEveryone, 'C:\\partage', 'WIN11\\alice'), true);

    const nonRootAd = 'C:\\shared\\sub BUILTIN\\Users:(CI)(AD)\n';
    assert.equal(parseIcaclsUnsafe(nonRootAd, 'C:\\shared\\sub', 'WIN11\\alice'), true);

    const denyOnly = 'C:\\shared\\sub Everyone:(DENY)(W)\n              WIN11\\alice:(F)\n';
    assert.equal(parseIcaclsUnsafe(denyOnly, 'C:\\shared\\sub', 'WIN11\\alice'), false);

    const inheritOnly = 'C:\\shared\\sub Everyone:(OI)(CI)(IO)(M)\n              WIN11\\alice:(F)\n';
    assert.equal(parseIcaclsUnsafe(inheritOnly, 'C:\\shared\\sub', 'WIN11\\alice'), false);
  });

  await test('A56: serve --http accepts local Windows named pipes on win32 and refuses remote or malformed pipes', () => {
    assert.deepEqual(parseHttpBind('\\\\.\\pipe\\base-studio', { platform: 'win32' }), {
      kind: 'pipe',
      path: '\\\\.\\pipe\\base-studio',
      shown: '\\\\.\\pipe\\base-studio',
    });
    assert.deepEqual(parseHttpBind('\\\\.\\pipe\\base\\studio-1', { platform: 'win32' }), {
      kind: 'pipe',
      path: '\\\\.\\pipe\\base\\studio-1',
      shown: '\\\\.\\pipe\\base\\studio-1',
    });
    for (const bad of ['\\\\otherhost\\pipe\\base', '\\\\.\\pipe\\', '\\\\.\\pipe\\..\\evil', '\\\\.\\pipe\\a/b', 'C:\\base\\studio.sock']) {
      assert.throws(() => parseHttpBind(bad, { platform: 'win32' }), (/** @type {any} */ e) => e.code === 'R01' && e.refusalCause === 'form', bad);
    }
    assert.throws(() => parseHttpBind('\\\\.\\pipe\\base-studio', { platform: 'darwin' }), (/** @type {any} */ e) => e.code === 'R01' && e.refusalCause === 'form');
  });

  await test('M58: next: and quoteWord quote `,`, `@`, and PowerShell 5.1/7 metacharacters without losing characters', () => {
    for (const word of ['a,b', 'a,b.md=.proposed/a,b.md.txt', '@splat', 'user@example.ch', 'to=ana@example.ch', '$HOME', 'a;b', 'a`nb', "it's", 'smart\u2019quote']) {
      const ps = quoteWord(word, 'powershell');
      assert.ok(ps.startsWith("'") && ps.endsWith("'"), `PowerShell must quote ${word}: got ${ps}`);
      const px = quoteWord(word, 'posix');
      assert.ok(px.startsWith("'") && px.endsWith("'"), `POSIX must quote ${word}: got ${px}`);
    }
    assert.equal(quoteWord("o'reilly,co@ch", 'powershell'), "'o''reilly,co@ch'");
    assert.equal(quoteWord('a\u2019b', 'powershell'), "'a\u2019\u2019b'");
    assert.equal(quoteWord('100%', 'cmd'), '"100"^%""');
    assert.equal(quoteWord('a"b\\', 'cmd'), '"a""b\\\\"');
    assert.equal(callText(['run', 'mail#tool-mail', 'to=ana@example.ch', 'tags=a,b'], 'powershell'), "base run 'mail#tool-mail' 'to=ana@example.ch' 'tags=a,b'");
    assert.throws(() => quoteWord('bad\nline', 'powershell'), /control character/);

    // Live CLI next: line for a path holding `,` and `@` quotes that argument for the detected shell (PowerShell, POSIX, or cmd.exe).
    const dir = join(work, 'm58-hut');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    const arg = 'rates,2026@ch.md=.proposed/rates,2026@ch.md.txt';
    for (const shell of [undefined, 'powershell', 'cmd']) {
      const r = runNode(CLI, ['--json', '-C', dir, 'change', '--put', 'rates,2026@ch.md'], { input: '# Rates\n\nCHF 100.\n', env: shell ? { BASE_CONFIG: '', BASE_SHELL: shell } : { BASE_CONFIG: '' } });
      assert.equal(r.status, 0, r.stderr);
      const nextPrint = JSON.parse(r.stdout).next.find((/** @type {any} */ n) => n.id === 'change-print');
      assert.ok(nextPrint && nextPrint.text.includes(quoteWord(arg, shell)), `next: text must quote comma/@ path (${quoteWord(arg, shell)}): ${nextPrint?.text}`);
    }
  });

  await test('H43: data/platforms.tsv declares linux-x64 and windows-x64 with honest CP10 targets and valid schema', () => {
    // Lines, not a trimmed text: a last row whose last cells are empty ends with tabs.
    const lines = readFileSync(join(REPO_ROOT, 'data', 'platforms.tsv'), 'utf8').split('\n').filter((l) => l !== '');
    const rows = lines.slice(1).map((l) => l.split('\t'));
    for (const row of rows) assert.equal(row.length, 7);
    const lx = rows.find((r) => r[0] === 'platform' && r[1] === 'linux-x64');
    const wx = rows.find((r) => r[0] === 'platform' && r[1] === 'windows-x64');
    assert.ok(lx && wx, 'both linux-x64 and windows-x64 must exist');
    assert.ok(['measured', 'not measured'].includes(lx[3]));
    assert.ok(['measured', 'not measured'].includes(wx[3]));
    assert.match(lx[4], /test:core/);
    assert.match(lx[4], /test:conformance/);
    assert.match(wx[4], /test:core/);
    assert.match(wx[4], /test:conformance/);
  });

  await test('H82: Windows CreateHardLinkW transient retry, open-file EBUSY, EACCES, and EXDEV never leave missing files', () => {
    // 1. Transient antivirus/delete-pending EACCES & EBUSY on link -> retries and succeeds under windows: true.
    const d1 = join(work, 'h82-transient');
    cpSync(HUT, d1, { recursive: true });
    giveAgreement(d1);
    let linkFails = 2;
    const targetSuffix = `${join('policy.md')}`;
    withFsPatch('linkSync', (orig) => (/** @type {any} */ a, /** @type {any} */ b) => {
      if (String(b).endsWith(targetSuffix) && linkFails > 0) {
        const code = linkFails === 2 ? 'EACCES' : 'EBUSY';
        linkFails--;
        throw Object.assign(new Error(`transient ${code}`), { code });
      }
      return orig(a, b);
    }, () => {
      const { out } = runPlainKeep(d1, new Map([['policy.md', Buffer.from('# Retried OK\n')]]), `v3:${'1'.repeat(64)}`, { windows: true, renameTimeLimit: 1 });
      assert.equal(out.kind, 'kept', JSON.stringify(out));
    });
    assert.equal(readFileSync(join(d1, 'policy.md'), 'utf8'), '# Retried OK\n');

    // 2. Persistent EBUSY on link (held open) -> restores old bytes via pPutBack, reports blocked by another program.
    const d2 = join(work, 'h82-ebusy');
    cpSync(HUT, d2, { recursive: true });
    giveAgreement(d2);
    const oldText = readFileSync(join(d2, 'policy.md'), 'utf8');
    withFsPatch('linkSync', (orig) => (/** @type {any} */ a, /** @type {any} */ b) => {
      if (String(a).includes('.n.') && String(b).endsWith('policy.md')) throw Object.assign(new Error('held'), { code: 'EBUSY' });
      return orig(a, b);
    }, () => {
      const { out } = runPlainKeep(d2, new Map([['policy.md', Buffer.from('# New\n')]]), `v3:${'2'.repeat(64)}`, { windows: true, renameTimeLimit: 0 });
      assert.equal(out.kind, 'kept; not placed', JSON.stringify(out));
      assert.deepEqual(out.notPlaced, [{ path: 'policy.md', reason: 'blocked by another program' }]);
    });
    assert.equal(readFileSync(join(d2, 'policy.md'), 'utf8'), oldText, 'old bytes must remain when link fails');

    // 3. Cross-volume EXDEV on link -> fails immediately with ZERO retry (1 call), restores old bytes, reason not written.
    const d3 = join(work, 'h82-exdev');
    cpSync(HUT, d3, { recursive: true });
    giveAgreement(d3);
    let exdevCalls = 0;
    withFsPatch('linkSync', (orig) => (/** @type {any} */ a, /** @type {any} */ b) => {
      if (String(a).includes('.n.') && String(b).endsWith('policy.md')) {
        exdevCalls++;
        throw Object.assign(new Error('cross-device'), { code: 'EXDEV' });
      }
      return orig(a, b);
    }, () => {
      const { out } = runPlainKeep(d3, new Map([['policy.md', Buffer.from('# EXDEV\n')]]), `v3:${'3'.repeat(64)}`, { windows: true, renameTimeLimit: 1 });
      assert.equal(out.kind, 'kept; not placed', JSON.stringify(out));
      assert.deepEqual(out.notPlaced, [{ path: 'policy.md', reason: 'not written' }]);
      assert.equal(exdevCalls, 1, 'EXDEV must never be retried');
    });
    assert.equal(readFileSync(join(d3, 'policy.md'), 'utf8'), oldText);
  });

  await test('X238: Windows FlushFileBuffers uses O_RDWR, unlink retries delete-pending, and 260/143 path length limits refuse pre-write', () => {
    const d = join(work, 'x238-win');
    mkdirSync(join(d, 'sub'), { recursive: true });
    writeFileSync(join(d, 'f.md'), 'hello\n');
    const winPort = new DiskPort(d, { windows: true, renameTimeLimit: 1 });
    /** @type {number[]} */
    const openFlags = [];
    withFsPatch('openSync', (orig) => (/** @type {any} */ p, /** @type {any} */ flags, /** @type {any} */ mode) => {
      if (String(p).endsWith('f.md')) openFlags.push(flags);
      return orig(p, flags, mode);
    }, () => {
      assert.equal(winPort.fsync('f.md'), 'ok');
      assert.equal(winPort.fsync('sub'), 'ok');
    });
    assert.equal(openFlags.length, 1);
    assert.equal((openFlags[0] & fs.constants.O_RDWR) === fs.constants.O_RDWR, true, `Windows fsync must open with O_RDWR, got flags ${openFlags[0]}`);

    writeFileSync(join(d, 'del1.md'), 'x');
    let unlinkFails = 2;
    withFsPatch('unlinkSync', (orig) => (/** @type {any} */ p) => {
      if (String(p).endsWith('del1.md') && unlinkFails-- > 0) throw Object.assign(new Error('delete pending'), { code: 'EPERM' });
      return orig(p);
    }, () => {
      assert.equal(winPort.unlink('del1.md'), 'ok');
    });
    assert.equal(existsSync(join(d, 'del1.md')), false);

    writeFileSync(join(d, 'del2.md'), 'x');
    const shortPort = new DiskPort(d, { windows: true, renameTimeLimit: 0 });
    withFsPatch('unlinkSync', () => () => { throw Object.assign(new Error('held'), { code: 'EBUSY' }); }, () => {
      assert.equal(shortPort.unlink('del2.md'), 'blocked');
    });

    const w64 = `v3:${'a'.repeat(64)}`;
    const dLen = join(work, 'x238-len');
    cpSync(HUT, dLen, { recursive: true });
    giveAgreement(dLen);
    const ecRes = runPlainKeep(dLen, new Map([[`${'e'.repeat(70)}.md`, Buffer.from('# Long\n')]]), w64, { nameMax: 143 });
    assert.equal(ecRes.out.kind, 'refused', JSON.stringify(ecRes.out));
    assert.equal(ecRes.out.cause, 'not read');
    assert.equal(ecRes.out.code, 'ENAMETOOLONG');

    const need = Math.max(20, 260 - dLen.length - 95);
    const winRes = runPlainKeep(dLen, new Map([[`${'w'.repeat(need)}.md`, Buffer.from('# WinLong\n')]]), w64, { windows: true, pathMax: 259 });
    assert.equal(winRes.out.kind, 'refused', JSON.stringify(winRes.out));
    assert.equal(winRes.out.cause, 'not read');
    assert.equal(winRes.out.code, 'ENAMETOOLONG');
  });

  await test('X238: junctions/mounts refused, SMB/NFS EEXIST re-read & ESTALE handled, and limits documented', () => {
    const d = join(work, 'x238-net');
    mkdirSync(join(d, 'sub'), { recursive: true });
    const winPort = new DiskPort(d, { windows: true, renameTimeLimit: 1 });
    const outside = join(work, 'x238-outside');
    mkdirSync(outside, { recursive: true });
    symlinkSync(outside, join(d, 'junc'));
    assert.equal(winPort.unsafePath('junc/file.md'), 'junc');
    withFsPatch('lstatSync', (orig) => (/** @type {any} */ p, /** @type {any} */ opts) => {
      const st = orig(p, opts);
      if (String(p).endsWith(join('sub'))) {
        const fakeDev = typeof st.dev === 'bigint' ? st.dev + 1n : st.dev + 1;
        return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { dev: fakeDev });
      }
      return st;
    }, () => {
      assert.equal(winPort.unsafePath('sub/file.md'), 'sub', 'cross-device mount point must be refused by unsafePath');
    });

    writeFileSync(join(d, 'src.txt'), 'same\n');
    writeFileSync(join(d, 'foreign.txt'), 'other\n');
    linkSync(join(d, 'src.txt'), join(d, 'retrans.txt'));
    withFsPatch('linkSync', () => () => { throw Object.assign(new Error('exists'), { code: 'EEXIST' }); }, () => {
      assert.equal(winPort.link('src.txt', 'retrans.txt'), 'ok', 'EEXIST on same inode (SMB/NFS retransmit) must return ok');
      assert.equal(winPort.link('src.txt', 'foreign.txt'), 'EEXIST', 'EEXIST on distinct inode must return EEXIST');
    });

    const dStale = join(work, 'x238-estale');
    cpSync(HUT, dStale, { recursive: true });
    giveAgreement(dStale);
    const stalePre = runPlainKeep(dStale, new Map([['policy.md', Buffer.from('# Stale\n')]]), `v3:${'4'.repeat(64)}`, {
      onCall: (/** @type {number} */ _n, /** @type {string} */ what) => {
        if (what === 'write') throw Object.assign(new Error('stale handle'), { code: 'ESTALE' });
      },
    });
    assert.equal(stalePre.out.kind, 'refused', JSON.stringify(stalePre.out));
    assert.equal(stalePre.out.code, 'ESTALE');
    assert.match(String(stalePre.out.detail), /stale/i);

    withFsPatch('linkSync', (orig) => (/** @type {any} */ a, /** @type {any} */ b) => {
      if (String(a).includes('.n.') && String(b).endsWith('policy.md')) throw Object.assign(new Error('stale'), { code: 'ESTALE' });
      return orig(a, b);
    }, () => {
      const stalePlace = runPlainKeep(dStale, new Map([['policy.md', Buffer.from('# StalePlace\n')]]), `v3:${'5'.repeat(64)}`);
      assert.equal(stalePlace.out.kind, 'kept; not placed', JSON.stringify(stalePlace.out));
      assert.deepEqual(stalePlace.out.notPlaced, [{ path: 'policy.md', reason: 'stale file handle' }]);
    });

    for (const [label, txt] of [['docs/limits.md', readFileSync(join(REPO_ROOT, 'docs', 'limits.md'), 'utf8')], ['docs/fr/limites.md', readFileSync(join(REPO_ROOT, 'docs', 'fr', 'limites.md'), 'utf8')]]) {
      assert.ok(txt.includes('FlushFileBuffers') && txt.includes('MAX_PATH') && txt.includes('ENAMETOOLONG') && txt.includes('eCryptfs') && txt.includes('ESTALE'), `${label}: missing X238 limits`);
    }
  });

  await test('Review fixes B1-B3 and M1-M6: placingLeft ESTALE, cmd injection & %VAR%, icacls fail-closed & domain/IT/DE, shellFamily, mount-point check, PS --%', async () => {
    const { placingLeft } = await import('../../src/ops/forms/keep.mjs');
    const { createExclSafe, unsafeComponentOnPath, writeHeldFileSynced } = await import('../../src/core/fsport.mjs');
    // Windows libuv rejects O_WRONLY|O_TRUNC without O_CREAT (EINVAL): writeHeldFileSynced must work on an existing lock file.
    const heldLock = join(work, 'held-index.lock');
    assert.equal(createExclSafe(heldLock, ''), 'ok');
    writeHeldFileSynced(heldLock, Buffer.from('updated-index-bytes'));
    assert.equal(readFileSync(heldLock, 'utf8'), 'updated-index-bytes');
    // B1: placingLeft accepts 'stale file handle' without throwing R09.
    assert.deepEqual(placingLeft([{ path: 'policy.md', reason: 'stale file handle' }]), [{ path: 'policy.md', reason: 'stale file handle' }]);

    // B2: cmd.exe quote safety (no \" injection, %VAR% neutralized).
    assert.equal(quoteWord('a"&whoami&"b', 'cmd'), '"a""&whoami&""b"');
    assert.equal(quoteWord('a%PATH%b', 'cmd'), '"a"^%"PATH"^%"b"');
    assert.equal(quoteWord('foo\\%TEMP%', 'cmd'), '"foo\\\\"^%"TEMP"^%""');

    // M6: PowerShell stop-parsing token --% and -- quoted.
    assert.equal(quoteWord('--%', 'powershell'), "'--%'");
    assert.equal(quoteWord('--', 'powershell'), "'--'");

    // M1: real Windows 10/11 cmd.exe has machine PSModulePath set alongside PROMPT.
    assert.equal(shellFamily({ PROMPT: '$P$G', PSModulePath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules' }, 'win32'), 'cmd');
    assert.equal(shellFamily({ PROMPT: '$P$G', POWERSHELL_DISTRIBUTION_CHANNEL: 'MSI:Windows 10 Pro' }, 'win32'), 'powershell');
    assert.equal(shellFamily({ BASE_SHELL: 'powershell', PROMPT: '$P$G' }, 'win32'), 'powershell');
    assert.equal(shellFamily({ BASE_SHELL: 'posix' }, 'win32'), 'posix');

    // B3: parseIcaclsUnsafe fails CLOSED on empty stdout, NULL DACL, or unparsed line.
    assert.equal(parseIcaclsUnsafe('', 'C:\\base', 'CORP\\alice'), true);
    assert.equal(parseIcaclsUnsafe('C:\\base (NULL DACL)\n', 'C:\\base', 'CORP\\alice'), true);
    assert.equal(parseIcaclsUnsafe('C:\\base\nSuccessfully processed 1 files\n', 'C:\\base', 'CORP\\alice'), true);

    // M2: domain spoofing rejected, Italian BUILTIN\Amministratori & Autore proprietario trusted, DE right flagged.
    assert.equal(parseIcaclsUnsafe('C:\\base EVIL\\alice:(F)\n', 'C:\\base', 'CORP\\alice'), true, 'different domain must not match');
    assert.equal(parseIcaclsUnsafe('C:\\base CORP\\alice:(F)\n', 'C:\\base', 'CORP\\alice'), false, 'exact domain user trusted');
    assert.equal(parseIcaclsUnsafe('C:\\base BUILTIN\\Amministratori:(F)\n        AUTORE PROPRIETARIO:(F)\n', 'C:\\base', 'CORP\\alice'), false);
    assert.equal(parseIcaclsUnsafe('C:\\base BUILTIN\\Users:(DE)\n', 'C:\\base', 'CORP\\alice'), true, 'DE right must be flagged');

    // M4: unsafeComponentOnPath fails closed when lstat(root) throws and detects cross-device mount on last component.
    const dM4 = join(work, 'm4-mount');
    mkdirSync(join(dM4, 'sub'), { recursive: true });
    assert.equal(unsafeComponentOnPath(join(work, 'no-such-root'), 'sub/a.md', { checkLast: true }), 'sub');
    const fakeLstat = (/** @type {any} */ p, /** @type {any} */ opts) => {
      const st = fs.lstatSync(p, opts);
      if (String(p).endsWith(join('sub'))) return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { dev: typeof st.dev === 'bigint' ? st.dev + 1n : st.dev + 1 });
      return st;
    };
    assert.equal(unsafeComponentOnPath(dM4, 'sub/a.md', { checkLast: true, lstat: /** @type {any} */ (fakeLstat) }), 'sub');
  });

  await test('C7 finitions: undone/objects pathTooLong, attest fd close on write/ReadStream error, and _sync ELOOP on symlink', async () => {
    const { attestAtTerminal } = await import('../../src/core/attest.mjs');

    // C7-m1: pathTooLong flags undone/objects/<64-hex> when pathMax is exceeded even with no witness.
    const longDir = join(work, 'c7-m1-long');
    mkdirSync(longDir, { recursive: true });
    const tightCap = join(longDir, '.base', 'undone', 'objects', '0'.repeat(64)).length - 1;
    const portTight = new DiskPort(longDir, { pathMax: tightCap });
    assert.equal(portTight.pathTooLong('.base', 'fix', 'who', []), '.base/undone/objects');

    // C7-m3: attestAtTerminal closes both out and inFd on writeSync error and on ReadStream constructor error.
    /** @type {number[]} */
    const closedWrite = [];
    let fdW = 10;
    await assert.rejects(
      attestAtTerminal(
        { tool: 'kit#t', effect: 'e', script: 's.mjs', code: '1 file', digest: 'sha256:0' },
        'r3:' + '0'.repeat(64),
        1,
        null,
        {
          openSync: () => fdW++,
          isatty: () => true,
          writeSync: () => { throw new Error('boom-write'); },
          closeSync: (/** @type {number} */ fd) => closedWrite.push(fd),
          createReadStream: () => { throw new Error('unreachable'); },
        },
      ),
      /boom-write/,
    );
    assert.deepEqual(closedWrite.sort((a, b) => a - b), [10, 11], 'writeSync failure must close both out and inFd');

    /** @type {number[]} */
    const closedStream = [];
    let fdS = 20;
    await assert.rejects(
      attestAtTerminal(
        { tool: 'kit#t', effect: 'e', script: 's.mjs', code: '1 file', digest: 'sha256:0' },
        'r3:' + '0'.repeat(64),
        1,
        null,
        {
          openSync: () => fdS++,
          isatty: () => true,
          writeSync: () => 1,
          closeSync: (/** @type {number} */ fd) => closedStream.push(fd),
          createReadStream: () => { throw new Error('boom-stream'); },
        },
      ),
      /boom-stream/,
    );
    assert.deepEqual(closedStream.sort((a, b) => a - b), [20, 21], 'ReadStream error must close both out and inFd');

    // C7-m4: DiskPort._sync refuses a symlink with ELOOP even when Windows mode is active.
    if (process.platform !== 'win32') {
      const symDir = join(work, 'c7-m4-sym');
      mkdirSync(symDir, { recursive: true });
      writeFileSync(join(symDir, 'real.md'), 'hi\n');
      fs.symlinkSync(join(symDir, 'real.md'), join(symDir, 'link.md'));
      const winPort = new DiskPort(symDir, { windows: true });
      assert.equal(winPort.fsync('link.md'), 'ELOOP', 'DiskPort._sync must refuse symlinks with ELOOP');
    }
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
