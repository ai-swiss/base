#!/usr/bin/env node
// One operation of the program, run in this process as the command line runs it, with every call of git it starts
// written to a file: the counter of the git binding's calls. The envelope goes to the standard output as usual.
//
//   node test/bench/git-calls.mjs <calls file> <word of the program>...
//
// The calls file receives one JSON line: `{ exit, calls }`, each call the arguments git received after the program's
// fixed options. Run it under a private home (the suites do; by hand, `node test/home-guard.mjs`).

import { writeFileSync } from 'node:fs';

import { runMain } from '../../src/cli.mjs';
import { observeGitCalls } from '../../src/core/git.mjs';

const [file, ...words] = process.argv.slice(2);
if (!file || words.length === 0) {
  console.error('Usage: node test/bench/git-calls.mjs <calls file> <word of the program>...');
  process.exit(2);
}

/** The arguments of a call after `-C <dir>` and the `-c <key=value>` pairs the program puts first. @param {string[]} args */
function callWords(args) {
  let i = 0;
  while (i < args.length && (args[i] === '-C' || args[i] === '-c')) i += 2;
  return args.slice(i);
}

/** @type {string[][]} */
const calls = [];
const exit = await observeGitCalls((args) => calls.push(callWords(args)), () => runMain(words));
writeFileSync(file, `${JSON.stringify({ exit, calls })}\n`);
process.exitCode = exit;
