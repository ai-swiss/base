#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"]},"title":{"en":"A command line for cmd.exe (`test/cases/cmd-quoting.mjs`): `cmdExeArguments` quotes the path of a program and its arguments so that cmd.exe and the C runtime of Windows hand back every word as given, commas, spaces, `&`, `^`, `%` and quotes included, over seeded words read by a model of cmd on every system and by cmd.exe itself on Windows.","fr":"Une ligne de commande pour cmd.exe (`test/cases/cmd-quoting.mjs`): `cmdExeArguments` met entre guillemets le chemin d'un programme et ses arguments, de sorte que cmd.exe et la bibliothèque C de Windows rendent chaque mot tel qu'il est donné, virgules, espaces, `&`, `^`, `%` et guillemets compris, sur des mots semés lus par un modèle de cmd sur chaque système et par cmd.exe lui-même sous Windows."}}
// The property of cmdExeArguments (src/core/next.mjs): the words a program receives from cmd.exe are the words given.
// A model of how cmd.exe and the C runtime of Windows read a command line holds it on every system; on Windows the same
// kind of words also goes through cmd.exe itself, which a model can miss.

import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite } from '../lib/harness.mjs';
import { prng } from '../lib/prng.mjs';
import { cmdExeArguments } from '../../src/core/next.mjs';
import { runProgramSync } from '../../src/core/programs.mjs';

const ON_WINDOWS = 'cmd.exe runs on Windows alone: elsewhere the model of its reading holds the same property';
const { test, skip, finish } = createSuite({ summary: 'CMD QUOTING', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [ON_WINDOWS] });

// The characters cmd.exe and the C runtime read: separators, operators, its escape, its variables, quotes and slashes.
const ALPHABET = ['a', 'P', 'é', ' ', ',', ';', '=', '&', '|', '<', '>', '(', ')', '^', '%', '!', '"', '\\', '/', '@', "'"];

/** `n` words of up to 8 characters of ALPHABET, the same for the same seed. @param {number} seed @param {number} n */
function cmdWords(seed, n) {
  const next = prng(seed);
  const pick = () => ALPHABET[Math.floor(next() * ALPHABET.length)];
  return Array.from({ length: n }, () => Array.from({ length: Math.floor(next() * 9) }, pick).join(''));
}

/**
 * The line cmd.exe hands to the program for the arguments of `cmdExeArguments`, read as cmd reads it: `/s` takes off
 * the outer quotes; no two `%` may stand with no quote between them, which could name a variable; a quote opens and
 * closes; outside quotes `^` escapes the next character and is taken off, and an operator, a parenthesis or a `%`
 * unescaped would be read by cmd. Throws on a line that cmd would read otherwise.
 * @param {string[]} cmdArgs @returns {string}
 */
function cmdReads(cmdArgs) {
  assert.deepEqual(cmdArgs.slice(0, 4), ['/d', '/v:off', '/s', '/c']);
  const quoted = cmdArgs[4];
  assert.ok(quoted.length >= 2 && quoted.startsWith('"') && quoted.endsWith('"'), `the line is not between quotes: ${quoted}`);
  const line = quoted.slice(1, -1);
  const percents = [...line].flatMap((ch, i) => (ch === '%' ? [i] : []));
  for (let k = 1; k < percents.length; k++) assert.ok(line.slice(percents[k - 1], percents[k]).includes('"'), `two % with no quote between them could name a variable: ${line}`);
  let out = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    if (!inQuotes && ch === '^') i++;
    else assert.ok(inQuotes || !'&|<>()%'.includes(ch), `${ch} stands unescaped outside quotes: ${line}`);
    out += line[i];
  }
  assert.ok(!inQuotes, `a quote is left open: ${line}`);
  return out;
}

/** Whether a character ends an argument outside quotes. @param {string | undefined} ch */
const isBlank = (ch) => ch === ' ' || ch === '\t';

/**
 * One argument of a command line from `at`, by the rules of `parse_cmdline` of the C runtime: 2n backslashes and a
 * quote give n backslashes and open or close quotes, 2n+1 give n and a quote; `""` inside quotes gives a quote.
 * @param {string} line @param {number} at @returns {[string, number]} the argument and where it ends
 */
function argumentAt(line, at) {
  let word = '';
  let inQuotes = false;
  let i = at;
  while (i < line.length && (inQuotes || !isBlank(line[i]))) {
    let slashes = 0;
    while (line[i] === '\\') {
      i++;
      slashes++;
    }
    if (line[i] !== '"') {
      word += '\\'.repeat(slashes) + (i < line.length && (inQuotes || !isBlank(line[i])) ? line[i++] : '');
      continue;
    }
    word += '\\'.repeat(slashes >> 1);
    if (slashes % 2 === 1) word += '"';
    else if (inQuotes && line[i + 1] === '"') word += line[++i];
    else inQuotes = !inQuotes;
    i++;
  }
  return [word, i];
}

/**
 * The words the C runtime of Windows reads in a command line: the program name up to a blank outside quotes, its
 * quotes taken off, then each argument (argumentAt).
 * @param {string} line @returns {string[]}
 */
function argvOf(line) {
  let i = 0;
  let program = '';
  let inQuotes = false;
  for (; i < line.length && (inQuotes || !isBlank(line[i])); i++) {
    if (line[i] === '"') inQuotes = !inQuotes;
    else program += line[i];
  }
  const words = [program];
  for (;;) {
    while (isBlank(line[i])) i++;
    if (i >= line.length) return words;
    const [word, end] = argumentAt(line, i);
    words.push(word);
    i = end;
  }
}

await test('the model of cmd.exe and the C runtime reads back every one of 500 seeded words, after the path of a program and a script that hold a space, a comma, =, ;, ^, % and &', () => {
  const program = 'C:\\Program Files\\node,js=1;^%\\node.exe';
  const script = 'C:\\a b\\echo a,b&c.mjs';
  for (const word of cmdWords(0x0c7d8, 500)) {
    const cmdArgs = cmdExeArguments([program, script, word]);
    assert.deepEqual(argvOf(cmdReads(cmdArgs)), [program, script, word], `${JSON.stringify(word)}: ${cmdArgs[4]}`);
  }
  assert.throws(() => cmdExeArguments([]), /no program/);
  assert.throws(() => cmdExeArguments(['C:\\a"b\\node.exe']), /no program/);
});

await test('cmd.exe itself hands back each of 120 seeded words to node, through a script whose name holds a space, a comma and &', () => {
  if (process.platform !== 'win32') skip(ON_WINDOWS);
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-cmd-quoting-')));
  try {
    const script = join(work, 'echo cmd, a&b.mjs');
    writeFileSync(script, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));\n');
    for (const word of cmdWords(0x0c7d9, 120)) {
      const r = runProgramSync('cmd.exe', cmdExeArguments([process.execPath, script, word]), { encoding: 'utf8', windowsVerbatimArguments: true, timeout: 30000 });
      assert.equal(r.status, 0, `cmd.exe failed on ${JSON.stringify(word)}: ${r.stderr}`);
      assert.deepEqual(JSON.parse(r.stdout), [word], `cmd.exe altered ${JSON.stringify(word)}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

finish();
