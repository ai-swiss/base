// Operation `start <title> ["pages-3"]` (CONCEPTION 4.3; X104; X108b):
// - On a 1.x folder (`.ai/agents`), refuses naming `base-from-1` alone.
// - Inside an already-declared BASE 2.0 folder, refuses naming that folder.
// - Otherwise writes `.proposed/start.edits`, prints the kernel language on its own line, and offers calls for each
//   shipped language in `next:`.

import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { refusalWithHint } from '../core/envelope.mjs';
import { probeEnvironment } from '../core/environment.mjs';
import { kernelFor, kernelNotice } from '../core/kernels.mjs';
import { fillMessage, shippedLanguages } from '../core/messages.mjs';
import { quoteWord } from '../core/next.mjs';
import { PROPOSED, writeWaiting } from '../core/waiting.mjs';
import { opChange } from './change.mjs';

/** @param {any} stateObj @param {any} args @param {any} ctx */
export async function opStart(stateObj, args, ctx) {
  if (typeof stateObj.rootDir === 'string' && existsSync(join(stateObj.rootDir, '.ai', 'agents'))) {
    throw refusalWithHint('R05', 'invalid state', '.ai/agents', 'hint start 1x');
  }
  if (!stateObj.facts?.none) {
    const title = stateObj.facts?.parts?.get('.')?.title || basename(stateObj.rootDir || '.');
    throw refusalWithHint('R05', 'target exists', title, 'hint start exists', { title });
  }
  const line = `${JSON.stringify(args.profile === null || args.profile === undefined ? ['start', args.title] : ['start', args.title, args.profile])}\n`;
  const file = `${PROPOSED}/start.edits`;
  const waits = writeWaiting(stateObj.rootDir, 'start.edits', Buffer.from(line, 'utf8')) === null;
  const out = /** @type {any} */ (await opChange(stateObj, { edits: line }, { ...ctx, edits_file: waits ? file : '-', wait: false }));
  out.result.waits = waits ? [file] : [];
  const lang = ctx.catalog?.lang || 'en';
  out.result.environment ??= probeEnvironment(stateObj.rootDir, { probeLinks: false, lang });
  out.result.kernel_language = lang;
  const notice = kernelNotice(kernelFor(lang, args.profile === 'pages-3'));
  if (notice) out.result.kernel_notice = notice;
  const altLangs = shippedLanguages().filter((l) => l !== lang);
  const altCalls = altLangs.map((l) => `base start ${quoteWord(args.title)} --lang ${l}`);
  for (const n of /** @type {any} */ (out).next ?? []) {
    if (n.id === 'change-print') {
      if (lang !== 'en' && Array.isArray(n.call)) n.call = [...n.call, '--lang', lang];
      if (altCalls.length > 0) n.text = `${n.text}; ${fillMessage(ctx.catalog.get('hint start langs'), { calls: altCalls.join(', ') })}`;
    }
  }
  return out;
}
