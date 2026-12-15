#!/usr/bin/env node
// A keep on a real exFAT volume (addendum of 3 December, item 3; a test of the release gate): the volume test refuses it
// before any write, with the cause `no hard links` and the sentence that says where to move the folder, and a lookup
// still answers. On macOS the volume is a disk image made and attached by hdiutil; on Linux, a file formatted by
// mkfs.exfat and mounted by `sudo -n mount -o loop`. Where neither can be made the test fails and says what it needs:
// a release is not made on a machine that cannot run it.
//
//   node test/consent/volume-exfat.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keepAgreed, openAgreed, refusalOf } from '../../src/core/agreed.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { WITNESS_DIGITS } from '../../src/core/witness.mjs';

const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });
const work = mkdtempSync(join(tmpdir(), 'base-exfat-'));
let mount = null;
let detach = () => {};
try {
  if (process.platform === 'darwin') {
    const img = join(work, 'vol.dmg');
    const made = run('hdiutil', ['create', '-size', '16m', '-fs', 'ExFAT', '-volname', 'BASEEXFAT', img]);
    assert.equal(made.status, 0, `hdiutil create: ${made.stderr}`);
    mount = join(work, 'mnt');
    const att = run('hdiutil', ['attach', img, '-mountpoint', mount, '-nobrowse']);
    assert.equal(att.status, 0, `hdiutil attach (run outside a sandbox that forbids mounting): ${att.stderr}`);
    detach = () => run('hdiutil', ['detach', mount, '-force']);
  } else if (process.platform === 'linux') {
    const img = join(work, 'vol.img');
    assert.equal(run('truncate', ['-s', '16M', img]).status, 0);
    const mk = run('mkfs.exfat', [img]);
    assert.equal(mk.status, 0, `mkfs.exfat (package exfatprogs): ${mk.stderr}`);
    mount = join(work, 'mnt');
    run('mkdir', [mount]);
    const m = run('sudo', ['-n', 'mount', '-o', `loop,uid=${process.getuid()},gid=${process.getgid()}`, img, mount]);
    assert.equal(m.status, 0, `sudo -n mount -o loop (the release job needs it): ${m.stderr}`);
    detach = () => run('sudo', ['-n', 'umount', mount]);
  } else {
    throw new Error('no exFAT volume can be made here: run this test on macOS or Linux (Windows: lot V6a)');
  }
  const root = join(mount, 'hut');
  run('mkdir', [root]);
  writeFileSync(join(root, 'AGENTS.md'), '# Hut\n');
  const out = keepAgreed(root, { named: new Map([['AGENTS.md', Buffer.from('# Hut\n')]]), witness: `v3:${'1'.repeat(WITNESS_DIGITS)}`, base: 'none' });
  assert.deepEqual([out.kind, out.cause], ['refused', 'no hard links'], JSON.stringify(out));
  // The refusal names the root by its real path, and its hint says where to move the folder (messages: hint no hard links).
  const found = refusalOf(out, root);
  assert.ok(found, `the keep was refused with no refusal to show: ${JSON.stringify(out)}`);
  // A refusal of this cause carries the code of its hint (envelope.mjs, refusalWithHint).
  const refusal = /** @type {import('../../src/core/envelope.mjs').RefusalError & { hintFor: (c: any) => string }} */ (found);
  assert.equal(refusal.argument, realpathSync.native(root), JSON.stringify(refusal));
  assert.match(refusal.hintFor(createMessageCatalog('en')), /^Move the folder to a disk that keeps links\.$/);
  // macOS writes `._<name>` beside a file it writes on exFAT (its extended attributes): the suite's own file, not the program's.
  assert.deepEqual(readdirSync(root).filter((n) => !n.startsWith('._')), ['AGENTS.md'], 'something was written before the refusal');
  assert.equal(openAgreed(root).state, 'none', 'a lookup does not answer on the volume');
  console.log('EXFAT VOLUME: the keep is refused with no hard links before any write; a lookup answers');
} finally {
  if (mount && existsSync(mount)) detach();
  rmSync(work, { recursive: true, force: true });
}
