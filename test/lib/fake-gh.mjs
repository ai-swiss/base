// A stand-in gh. The release lives in state.json (null, or { isDraft, assets: { name: base64 } }); `api` answers the
// lines of state.runs in turn (the last one repeats); every call is appended to calls.jsonl.

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { shellWord } from '../../scripts/lib/shell.mjs';

const FAKE_GH = String.raw`
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
const argv = process.argv.slice(2);
appendFileSync(process.env.FAKE_GH_LOG, JSON.stringify(argv) + '\n');
const state = JSON.parse(readFileSync(process.env.FAKE_GH_STATE, 'utf8'));
const save = () => writeFileSync(process.env.FAKE_GH_STATE, JSON.stringify(state));
const valued = new Set(['-R', '--json', '--jq', '-p', '-D', '--title', '--notes']);
const pos = []; const flags = {};
for (let i = 0; i < argv.length; i++) {
  if (valued.has(argv[i])) flags[argv[i]] = argv[++i];
  else if (argv[i].startsWith('-')) flags[argv[i]] = true;
  else pos.push(argv[i]);
}
const fail = (msg) => { process.stderr.write(msg + '\n'); process.exit(1); };
if (pos[0] === 'api') {
  if (state.apiError) fail('HTTP 500: Internal Server Error');
  const i = state.apiCalls = (state.apiCalls ?? 0) + 1;
  save();
  const out = state.runs[Math.min(i, state.runs.length) - 1] ?? '';
  process.stdout.write(out ? out + '\n' : '');
  process.exit(0);
}
if (pos[0] !== 'release') fail('fake gh: unknown command ' + argv.join(' '));
const rel = state.release;
switch (pos[1]) {
  case 'view':
    if (state.viewError) fail(state.viewError);
    if (!rel) fail('release not found');
    if (flags['--json'] === 'isDraft') process.stdout.write(String(rel.isDraft) + '\n');
    else if (flags['--json'] === 'assets') process.stdout.write(Object.keys(rel.assets).reverse().map((n) => n + '\n').join(''));
    else fail('fake gh: unknown view ' + argv.join(' '));
    break;
  case 'create':
    if (rel) fail('a release with the same tag name already exists');
    state.release = { isDraft: !!flags['--draft'], assets: {} };
    save();
    break;
  case 'upload': {
    if (!rel) fail('release not found');
    const files = pos.slice(3);
    const taken = files.map((f) => basename(f)).filter((n) => n in rel.assets);
    if (taken.length && !flags['--clobber']) fail('asset under the same name already exists: ' + JSON.stringify(taken));
    for (const f of files) rel.assets[basename(f)] = readFileSync(f).toString('base64');
    save();
    break;
  }
  case 'download': {
    const name = flags['-p'];
    if (!rel || !(name in rel.assets)) fail('no assets to download');
    writeFileSync(join(flags['-D'], name), Buffer.from(rel.assets[name], 'base64'));
    break;
  }
  default: fail('fake gh: unknown release command ' + argv.join(' '));
}
`;

/**
 * A folder of `scratch` whose `gh` is the stand-in, with the environment that finds it first.
 * @param {string} scratch @param {Record<string, unknown>} state
 */
export function fakeGh(scratch, state) {
  const dir = mkdtempSync(join(scratch, 'gh-'));
  writeFileSync(join(dir, 'fake-gh.mjs'), FAKE_GH);
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\nexec ${shellWord(process.execPath)} ${shellWord(join(dir, 'fake-gh.mjs'))} "$@"\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ release: null, runs: [], ...state }));
  writeFileSync(join(dir, 'calls.jsonl'), '');
  return {
    env: { PATH: `${dir}:${process.env.PATH}`, FAKE_GH_STATE: join(dir, 'state.json'), FAKE_GH_LOG: join(dir, 'calls.jsonl'), GH_TOKEN: 'test-token', GITHUB_REPOSITORY: 'ai-swiss/base' },
    state: () => JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')),
    calls: () => readFileSync(join(dir, 'calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)),
  };
}
