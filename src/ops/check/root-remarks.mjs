// Five remarks of `check` on the root of a folder (CONCEPTION 4.6, item 1; 5, items 1 and 5; program 2.11), each an
// observation that is in no fact and blocks nothing, with its repair: `page language differs from the kernel's`,
// `no kernel found`, `kernel withdrawn in <version>`, `no harness file for <harness>` and `half converted`, in the
// order of `suite-interface/lines.tsv`. A state with no root face to read (a state none, a facts text, a root face set
// aside) gives none of them.

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { kernelFor, viewsWord } from '../../core/kernels.mjs';
import { sessionHarness } from '../../core/harnesses.mjs';
import { fillMessage } from '../../core/messages.mjs';
import { headEntry } from '../../core/next.mjs';
import { rootKernel, viewsLanguage } from '../root-kernel.mjs';
import { readsRootDisk } from '../state-head.mjs';

/** Whether a path holds a dot name: the disk tree the program reads holds no such entry, so the disk is asked. */
const underDot = (/** @type {string} */ p) => p.split('/').some((s) => s.startsWith('.'));

/**
 * The rows of these remarks for the member `remarks` (`[kind, address, argument, message]`) and their head entries.
 * @param {any} stateObj the state read @param {any} catalog @param {Record<string, string | undefined>} [env]
 * @returns {{ rows: any[][], head: any[] }}
 */
export function rootRemarks(stateObj, catalog, env = process.env) {
  /** @type {any[][]} */
  const rows = [];
  /** @type {any[]} */
  const head = [];
  const kernel = rootKernel(stateObj);
  if (kernel === undefined) return { rows, head };
  kernelRemarks(kernel, viewsLanguage(stateObj.facts), catalog, rows, head);
  const harness = sessionHarness(env);
  if (harness !== null) {
    const present = stateObj.files?.has(harness.file) || (underDot(harness.file) && typeof stateObj.rootDir === 'string' && existsSync(join(stateObj.rootDir, harness.file)));
    if (!present) {
      rows.push(['no harness file for', harness.file, harness.harness, fillMessage(catalog.get('remark no harness file for'), { harness: harness.harness, file: harness.file })]);
      head.push(headEntry('no-harness-file-for', [harness.harness]));
    }
  }
  if (halfConverted(stateObj)) {
    rows.push(['half converted', OLD_AGENTS, null, catalog.get('remark half converted')]);
    head.push(headEntry('half-converted'));
  }
  return { rows, head };
}

/**
 * The remarks on the kernel of the root, `page language differs from the kernel's`, `no kernel found` and `kernel
 * withdrawn in <version>`, added to `rows` and `head`.
 * @param {import('../../core/kernels.mjs').KernelRow | null} kernel @param {string | null} views the language of `Views:`
 * @param {any} catalog @param {any[][]} rows @param {any[]} head
 */
function kernelRemarks(kernel, views, catalog, rows, head) {
  if (kernel !== null && views !== null && views !== kernel.language) {
    const values = { pages: views, kernel: kernel.language, word: `${viewsWord(kernel.language)}:` };
    rows.push(["page language differs from the kernel's", 'AGENTS.md', null, fillMessage(catalog.get("remark page language differs from the kernel's"), values)]);
    head.push(headEntry('page-language-differs-from-the-kernel-s'));
  }
  if (kernel === null) {
    // The kernel the repair names is the one `start` writes for the language of the call and the declaration.
    const { file } = kernelFor(catalog.lang, views !== null);
    rows.push(['no kernel found', 'AGENTS.md', null, fillMessage(catalog.get('remark no kernel found'), { file })]);
    head.push(headEntry('no-kernel-found'));
  } else if (kernel.withdrawn !== null) {
    // The repair names the kernel in force of the language and the declaration of the text found.
    const { file } = kernelFor(kernel.language, views !== null);
    const values = { version: kernel.withdrawn, old: kernel.file, file };
    rows.push(['kernel withdrawn in', 'AGENTS.md', kernel.withdrawn, fillMessage(catalog.get('remark kernel withdrawn in'), values)]);
    head.push(headEntry('kernel-withdrawn-in', [kernel.withdrawn]));
  }
}

// The folder of agents of a folder of 1.5.3, below a dot name that no reader of 2.0 sees: the disk is asked.
const OLD_AGENTS = '.ai/agents';

/**
 * Whether the root on disk holds the agents of 1.5.3 beside the root of 2.0. Only a state read from the root's disk is
 * asked: a revision or another folder says nothing of it. A folder `.ai` that cannot be searched proves no half
 * conversion, and a remark never takes the answer down: it is not one.
 * @param {any} stateObj
 */
function halfConverted(stateObj) {
  if (!readsRootDisk(stateObj)) return false;
  try {
    return statSync(join(stateObj.rootDir, OLD_AGENTS), { throwIfNoEntry: false })?.isDirectory() ?? false;
  } catch {
    return false;
  }
}
