#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Test library tests (`test/cases/instrument-test-libs.mjs`): the fake document, the lexer, the font reader, the readers of the page checks, the names of entries.","fr":"Tests des bibliothèques de test (`test/cases/instrument-test-libs.mjs`): le faux document, le lexer, le lecteur de polices, les lecteurs des contrôles de pages, les noms d'entrées."}}
// The readers the suites lean on answer as the thing they stand for: the fake document of test/lib/fake-dom.mjs as a
// browser, the lexer of test/lib/js-strings.mjs as JavaScript, the font reader of test/lib/woff2-cmap.mjs as the
// WOFF2 and OpenType rules, the readers of test/lib/doc-checks.mjs on the output that would fool them, the words of
// test/lib/doc-words.mjs and the calls and citations of test/lib/doc-calls.mjs on the pages that would fool them, and
// decodeEntryName of src/core/text.mjs on every shape of UTF-8.
// Run: node test/cases/instrument-test-libs.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';

import { caseTitles, findingValues, gitBlobSha, isLiteralBre, linesUnder, splitLink } from '../lib/doc-checks.mjs';
import { callFaults, callsOf, docRegisters, registerFaults, shellCommands } from '../lib/doc-calls.mjs';
import { pageWordFaults, programWords } from '../lib/doc-words.mjs';
import { FakeNode, installFakeDom } from '../lib/fake-dom.mjs';
import { createSuite, REPO_ROOT } from '../lib/harness.mjs';
import { stringLiterals } from '../lib/js-strings.mjs';
import { woff2CodePoints, woff2Tables } from '../lib/woff2-cmap.mjs';
import { decodeEntryName } from '../../src/core/text.mjs';

const { test, finish } = createSuite({ summary: 'INSTRUMENT TEST LIBS', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

// A WOFF2 file whose directory is `directory` (the bytes after the 48-byte header) and whose data stream is `stream`;
// with `stream` null, the file ends with its directory.
function woff2(directory, stream = Buffer.alloc(0), numTables = 1) {
  const compressed = stream === null ? Buffer.alloc(0) : brotliCompressSync(stream);
  const head = Buffer.alloc(48);
  head.write('wOF2', 0, 'latin1');
  head.writeUInt16BE(numTables, 12);
  head.writeUInt32BE(compressed.length, 20);
  return Buffer.concat([head, Buffer.from(directory), compressed]);
}

// A cmap table with one format 12 subtable holding `groups` of [first, last, startGlyph].
function cmapFormat12(groups) {
  const sub = Buffer.alloc(16 + groups.length * 12);
  sub.writeUInt16BE(12, 0);
  sub.writeUInt32BE(sub.length, 4);
  sub.writeUInt32BE(groups.length, 12);
  groups.forEach(([first, last, glyph], g) => {
    sub.writeUInt32BE(first, 16 + g * 12);
    sub.writeUInt32BE(last, 20 + g * 12);
    sub.writeUInt32BE(glyph, 24 + g * 12);
  });
  const head = Buffer.alloc(12);
  head.writeUInt16BE(1, 2);
  head.writeUInt16BE(3, 4);
  head.writeUInt16BE(10, 6);
  head.writeUInt32BE(12, 8);
  return Buffer.concat([head, sub]);
}

// The base128 length of a number, as WOFF2 writes it.
function base128(n) {
  const out = [n & 0x7f];
  for (n = Math.floor(n / 128); n > 0; n = Math.floor(n / 128)) out.unshift(0x80 | (n & 0x7f));
  return out;
}

try {
  await test('fake-dom: className and the class attribute are one value, so a component that calls setAttribute("class") matches .icon', () => {
    const doc = installFakeDom({});
    const icon = doc.createElement('svg');
    icon.setAttribute('class', 'icon big');
    doc.body.appendChild(icon);
    assert.equal(icon.className, 'icon big');
    assert.ok(icon.classList.contains('big'));
    assert.equal(doc.querySelector('.icon'), icon, 'setAttribute("class", ...) leaves .icon unmatched');
    icon.className = 'other';
    assert.equal(icon.getAttribute('class'), 'other', 'className is not reflected in getAttribute("class")');
    icon.classList.add('more');
    assert.equal(icon.getAttribute('class'), 'other more');
    icon.classList.remove('other');
    assert.equal(doc.querySelector('[class="more"]'), icon);
    assert.equal(new FakeNode('p').className, '');
  });

  await test('fake-dom: a listener added on the document is kept by type, never dropped', () => {
    const doc = installFakeDom({});
    const seen = [];
    doc.addEventListener('keydown', (ev) => seen.push(ev.key));
    assert.equal(doc.listeners.keydown?.length, 1, 'document.addEventListener dropped the listener');
    for (const fn of doc.listeners.keydown) fn({ key: 'Escape' });
    assert.deepEqual(seen, ['Escape']);
  });

  await test('fake-dom: an attribute value may hold a space, a colon or a comma; a combinator or a pseudo-class still throws', () => {
    const doc = installFakeDom({});
    const close = doc.createElement('button');
    close.setAttribute('aria-label', 'Close dialog');
    const link = doc.createElement('a');
    link.setAttribute('href', 'http://x');
    const odd = doc.createElement('span');
    odd.setAttribute('data-x', "a, b");
    doc.body.replaceChildren(close, link, odd);
    assert.equal(doc.querySelector('[aria-label="Close dialog"]'), close);
    assert.equal(doc.querySelector("a[href='http://x']"), link);
    assert.equal(doc.querySelector('[data-x="a, b"]'), odd);
    assert.deepEqual(doc.querySelectorAll('[aria-label="Close dialog"], [href="http://x"]'), [close, link]);
    assert.ok(link.matches('[href="http://x"]'));
    for (const bad of ['div p', 'div>p', 'a:hover', 'a + b', '[aria-label="x"] p', '[x="open', '']) {
      assert.throws(() => doc.querySelectorAll(bad), /fake-dom: the selector/, `"${bad}" is answered`);
    }
  });

  await test('js-strings: \\b, \\f and \\v are the control characters, and a line continuation stands for nothing', () => {
    const values = stringLiterals('f("a\\bb", "\\f", \'\\v\', "x\\\ny", "p\\\r\nq", "\\n\\t\\0\\x41\\u0042\\u{43}\\q");\ng("after");', 'sample.js');
    assert.deepEqual(values.map((l) => l.value), ['a\bb', '\f', '\v', 'xy', 'pq', '\n\t\0ABCq', 'after']);
    assert.equal(values.at(-1).line, 4, 'a line continuation is not counted as a line');
  });

  await test('woff2-cmap: a length that runs past the end, starts with a zero byte, overflows or is too long is refused by name', () => {
    const refused = (directory, why) => assert.throws(() => woff2Tables(woff2(directory, null), 'x.woff2'), (err) => err.message.includes(`x.woff2: not a readable WOFF2 font (${why})`), why);
    refused([0x00, 0x81], 'a table length runs past the end of the file');
    refused([0x00, 0x80, 0x01], 'a table length starts with a zero byte');
    refused([0x00, 0x90, 0x80, 0x80, 0x80, 0x00], 'a table length does not fit in 32 bits');
    refused([0x00, 0x81, 0x81, 0x81, 0x81, 0x81, 0x01], 'a table length is longer than five bytes');
    assert.throws(() => woff2Tables(woff2([], null, 2), 'x.woff2'), /the table directory runs past the end of the file/);
    const cmap = cmapFormat12([[0x41, 0x41, 7]]);
    assert.deepEqual(Object.keys(woff2Tables(woff2([0x00, ...base128(cmap.length)], cmap), 'x.woff2')), ['cmap'], 'a well-formed one-table file reads');
  });

  await test('woff2-cmap: a format 12 code point mapped to glyph 0 (.notdef) is not drawable', () => {
    const cmap = cmapFormat12([[0x41, 0x43, 0], [0x100, 0x101, 5]]);
    const points = woff2CodePoints(woff2([0x00, ...base128(cmap.length)], cmap), 'x.woff2');
    assert.deepEqual([...points].sort((a, b) => a - b), [0x42, 0x43, 0x100, 0x101]);
  });

  await test('doc-checks: a fragment that does not decode (#100%) is reported as malformed, never thrown', () => {
    assert.deepEqual(splitLink('page.md#100%'), { path: 'page.md', fragment: null, malformed: '100%' });
    assert.deepEqual(splitLink('page.md#caf%C3%A9'), { path: 'page.md', fragment: 'café' });
    assert.deepEqual(splitLink('page.md'), { path: 'page.md', fragment: '' });
    assert.deepEqual(splitLink('#top'), { path: '', fragment: 'top' });
  });

  await test('doc-checks: a git hash-object that fails throws with git\'s message, instead of an empty SHA', () => {
    assert.match(gitBlobSha(REPO_ROOT, 'package.json'), /^[0-9a-f]{40}$/);
    assert.throws(() => gitBlobSha(REPO_ROOT, 'no-such-file-of-the-repository.md'), /git hash-object no-such-file-of-the-repository\.md exited \d+: .+/);
  });

  await test('doc-checks: the value a finding names is compared whole (13 is not 3), and the lines under decides: are read exactly', () => {
    const finding = (value) => `findings: 1\n  shipping.md:3  E275  No row answers one combination of key values.  ${value}\ntree hash: x\n`;
    assert.deepEqual(findingValues(finding('3'), 'shipping.md', 'E275'), ['3']);
    assert.notDeepEqual(findingValues(finding('13'), 'shipping.md', 'E275'), ['3'], 'a finding naming 13 is taken for one naming 3');
    assert.deepEqual(findingValues(finding('3'), 'shipping.md', 'E276'), []);
    assert.deepEqual(findingValues(finding('3'), 'other.md', 'E275'), []);
    const at = 'matched: key\ndecides: 1\n  Fee CHF  14\napplicable rules: 0\n  x\n';
    assert.deepEqual(linesUnder(at, 'decides:'), ['Fee CHF  14']);
    assert.notDeepEqual(linesUnder(at.replace('14', '140'), 'decides:'), ['Fee CHF  14']);
    assert.equal(linesUnder(at, 'gives:'), null);
  });

  await test('doc-checks: a grep pattern is replayed as text only when it holds no metacharacter of a basic regular expression', () => {
    assert.ok(isLiteralBre('| else |'));
    for (const bad of ['a.b', '^x', 'x$', 'a*', '[ab]', 'a\\|b']) assert.ok(!isLiteralBre(bad), bad);
  });

  await test('doc-checks: the title of a case is the first argument of test( or await test(, quotes and template literals whole; a call in a comment or a method named test is no case', () => {
    const source = "await test('C05 it\\'s run', () => {});\n  test(\"C06 two\", fn);\nawait test(`clause ${n}: C07`, fn);\nre.test('C08 not a case');\n// test('C09') in a comment\n";
    assert.deepEqual(caseTitles(source), ["C05 it\\'s run", 'C06 two', 'clause ${n}: C07']);
  });

  await test('doc-words: a call, a bare option, a fenced line run on by a backslash, a data file and a witness are held to the words of the program; another program keeps its own options', () => {
    const words = programWords(REPO_ROOT);
    const faults = (/** @type {string} */ page) => pageWordFaults(words, page).map((f) => `${f.line} ${f.word}`);
    assert.deepEqual(faults('Run `base -C hut --json find --exact vat` and `at x --body --pack 400`.'), []);
    assert.deepEqual(faults('Run `base find --rank vat` or `find --all`.'), ['1 --rank', '1 --all']);
    assert.deepEqual(faults('Give `--effect` or `--allow-effect "erp (read)"`.'), ['1 --effect', '1 --allow-effect']);
    assert.deepEqual(faults('Then `base apply x`, `apply --expect w` and `apply_write`.'), ['1 apply', '1 apply', '1 apply_write']);
    assert.deepEqual(faults('Prose: the base apply pipeline, `base status`, `table` and `open`.'), ['1 status', '1 base apply']);
    assert.deepEqual(faults('```\n$ base test \\\n    --play\n```'), ['2 --play'], 'an option on the line after a backslash belongs to the call');
    assert.deepEqual(faults('`npm run sim -- --tier 0`, `git log --oneline`, `node scripts/x.mjs --any`, `base-from-1 --out d`'), []);
    assert.deepEqual(faults('`scripts/extract-data.mjs` writes with `--from-data`; `--from-data` alone is no word.\nAnd `--from-data`.'), ['2 --from-data']);
    assert.deepEqual(faults('Read `data/statements.tsv`, `data/kernel.<lang>.md`, [x](../data/operations.tsv) and `kernel.server.en.md`.'), []);
    assert.deepEqual(faults('Read `data/kernel.none.en.md`, `data/kernel.<x>.loop.md` and `kernel.pages-3.en.md`.'), ['1 data/kernel.none.en.md', '1 data/kernel.<x>.loop.md', '1 data/kernel.pages-3.en.md']);
    assert.deepEqual(faults('The witness `v3:...` of a change, `r3:<digest>` of a run; not `v2:<before>.<after>` nor v2:abc.'), ['1 v2:', '1 v2:']);
  });

  await test('doc-calls: a line of shell splits into its commands, a placeholder with spaces is one word, a redirection and a comment are no words, and a bracket opens a synopsis', () => {
    assert.deepEqual(shellCommands('base at <way of working> --brief | head -1'), [{ words: ['base', 'at', '<way of working>', '--brief'], synopsis: false }, { words: ['head', '-1'], synopsis: false }]);
    assert.deepEqual(shellCommands('X=1 base check 2>/dev/null && base "find" \'a b\' # comment'), [{ words: ['X=1', 'base', 'check'], synopsis: false }, { words: ['base', 'find', 'a b'], synopsis: false }]);
    assert.deepEqual(shellCommands('base at <address>... [--body | --brief]'), [{ words: ['base', 'at', '<address>...', '[--body', '|', '--brief]'], synopsis: true }]);
    assert.deepEqual(shellCommands('cat <<EOF'), [{ words: ['cat'], synopsis: false }]);
  });

  await test('doc-calls: each call a page prints is read by the reader of the command line, with the kinds that at takes; a line that says the refusal shows it on purpose', () => {
    /** @type {import('../lib/doc-calls.mjs').Folders} */
    const folders = new Map([['f', new Map(/** @type {const} */ ([['reception', 'part'], ['reception/booking', 'way'], ['prices.md#deposit', 'other']]))]]);
    const faults = (/** @type {string} */ page) => callsOf(page).flatMap((c) => callFaults(c, folders)).map((f) => `${f.line} ${f.word}`);
    assert.deepEqual(faults('Run `base serve --http 0`, `base serve --http <port>` and `base at x --pack <budget>`.'), ['1 base serve --http 0']);
    assert.deepEqual(faults('`base at <way> --body`, `base at <part> --body`, `base at <address> --body`, `base at reception --body`'), ['1 base at <way> --body', '1 base at <address> --body']);
    assert.deepEqual(faults('`at reception/booking --body` and `at prices.md#deposit[club,3] --body` and `at <w1> <w2> --body`'), ['1 base at reception/booking --body', '1 base at prices.md#deposit[club,3] --body', '1 base at <w1> <w2> --body']);
    assert.deepEqual(faults('`base at reception/booking prices.md#deposit` and `base at reception --brief`; `base at <way> --brief`'), ['1 base at reception/booking prices.md#deposit', '1 base at reception --brief']);
    assert.deepEqual(faults('`base at other/way --brief` names a way of its story; `base at other/part --body` cannot be told a part.'), ['1 base at other/part --body']);
    assert.deepEqual(faults('```console\n$ base -C hut check \\\n    --frob\nnext: base nowhere\n```'), ['2 base -C hut check --frob']);
    assert.deepEqual(faults('`base chek` is refused R01 `unknown word`; `base find --al` prints `hint: Did you mean: --all?`; `base at --brief` names the option.'), []);
    assert.deepEqual(faults('`base keep commits on <branch>: <first line>`, `base 2.0.0`, `node prog.mjs check` then `check --lane`'), []);
    assert.deepEqual(faults('```datalog\nbase part(Q) :- x.\n```\n`base data guide/nowhere`, `base data <page>`'), ['4 base data guide/nowhere']);
  });

  await test('doc-calls: a refusal, a code, a range of codes, a page of the guide and a version of Unicode that a page cites are held to their registers', () => {
    const reg = docRegisters(REPO_ROOT);
    const faults = (/** @type {string} */ page) => registerFaults(page, reg).map((f) => `${f.line} ${f.word}`);
    assert.deepEqual(faults('`R05 new fault`, `R01 hint`, R06 `no allowance` and `refused: R02 kind: This`'), []);
    assert.deepEqual(faults('`R05 leaves invalid`, R06 `time limit`, `refused: R03 invalid: The`'), ['1 R05 leaves invalid', '1 R06 time limit', '1 R03 invalid']);
    assert.deepEqual(faults('E101 to E341, `N401` to `N429`, E999, N417 is not assigned.\nE101..E412 and E230 à E241'), ['1 E999', '2 E101..E412', '2 E230..E241']);
    assert.deepEqual(faults('`guide/speaking-and-consent/SKILL.md`, `guide/grammar-card`, `guide/writing-and-talking/`'), ['1 guide/writing-and-talking/']);
    assert.deepEqual(faults('(`writing-and-talking`, `reading-a-print`); the guide page `kind-choice`; la page `no-such-page` du guide; `dupont-quotes`; prompts (`decision-sheet`, `tidy-up`)'), ['1 writing-and-talking', '1 no-such-page']);
    assert.deepEqual(faults('the embedded Unicode 16.0.0 character tables; tables through Unicode 17.0.0; the runtime gives Unicode 16.0.0 or later'), ['1 Unicode 16.0.0']);
  });

  await test('decodeEntryName: every case of suite/names.tsv, and valid sequences of three and four bytes at their bounds', () => {
    // The file opens with a comment line (`#`) and the line of its columns, as every table of the 2.0 suite does.
    const [comment, columns, ...lines] = readFileSync(join(REPO_ROOT, 'suite', 'names.tsv'), 'utf8').split('\n').filter(Boolean);
    assert.ok(comment.startsWith('# '), `suite/names.tsv: its first line is a comment, not ${JSON.stringify(comment)}`);
    assert.equal(columns, 'bytes\tname', 'suite/names.tsv: its second line names the columns bytes and name');
    assert.ok(lines.length > 0, 'suite/names.tsv holds no case');
    for (const line of lines) {
      const [hex, want] = line.split('\t');
      assert.equal(decodeEntryName(Buffer.from(hex, 'hex')), want, `suite/names.tsv: ${hex}`);
    }
    const valid = ['e0a080', 'e282ac', 'ed9fbf', 'ee8080', 'efbfbf', 'f0908080', 'f09f9880', 'f1808080', 'f48fbfbf'];
    for (const hex of valid) assert.equal(decodeEntryName(Buffer.from(hex, 'hex')), Buffer.from(hex, 'hex').toString('utf8'), hex);
    const runs = { e080bf: '\ufffd', eda0bf: '\ufffd', f08f8080: '\ufffd', f4908080: '\ufffd', f5: '\ufffd', e282ac80: '\u20ac\ufffd', f09f98: '\ufffd', '61f09f9862': 'a\ufffdb' };
    for (const [hex, want] of Object.entries(runs)) assert.equal(decodeEntryName(Buffer.from(hex, 'hex')), want, hex);
  });

  await test('decodeEntryName: on 3,000 random byte strings, the WHATWG decoding with each run of U+FFFD written once', () => {
    // A fixed generator, so that a failure names a string that is found again on the next run.
    let seed = 0x2545f491;
    const next = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed; };
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    for (let n = 0; n < 3000; n++) {
      const bytes = Buffer.alloc(1 + (next() % 12));
      // Mostly bytes of multi-byte sequences, where the branches are.
      for (let i = 0; i < bytes.length; i++) bytes[i] = next() % 4 === 0 ? 0x20 + (next() % 0x60) : 0x80 + (next() % 0x80);
      if (bytes.includes(Buffer.from('efbfbd', 'hex'))) continue;
      assert.equal(decodeEntryName(bytes), decoder.decode(bytes).replace(/\ufffd+/g, '\ufffd'), bytes.toString('hex'));
    }
  });
} finally {
  finish();
}
