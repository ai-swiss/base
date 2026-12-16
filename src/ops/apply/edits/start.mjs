// The edit `start`: a folder that holds no root yet gets its `AGENTS.md`, with the kernel under the title, and no
// other file: a harness file is written only by `connect` or by START-HERE, shown and under a yes (promise D4).

import { RefusalError } from '../../../core/envelope.mjs';
import { isTitle, rootHead } from '../../../core/root-head.mjs';
import { refuse } from '../change.mjs';

function validate(ed, c) {
  const [title, profile] = ed.args;
  if (!isTitle(title)) refuse(ed, 'other kind');
  if (profile !== undefined && profile !== 'pages-3') refuse(ed, 'other kind');
  // The root may be a folder above the one the call stands in. The argument names the file `AGENTS.md` of that
  // root, relative to the folder of the call, so that the refusal says which root was read.
  if (c.files.has('AGENTS.md')) {
    throw new RefusalError('R05', 'target exists', `${ed.lineNo} ${c.stateObj.rootNotice ? `${c.stateObj.rootNotice}/` : ''}AGENTS.md`);
  }
  c.plan.record(ed, '.', 'AGENTS.md');
}

function execute(eds, c) {
  const { files } = c;
  for (const ed of eds) {
    const [title, profile] = ed.args;
    const isPages3 = profile === 'pages-3';
    // The kernel of the language of the call (`--lang`, else the key `lang`, else English), or its pages variant.
    files.set('AGENTS.md', Buffer.from(rootHead(title, c.config?.kernelLang ?? c.config?.lang, isPages3), 'utf8'));
    c.startNewFiles.push('AGENTS.md');
  }
}

export const start = { worksOnInvalidState: () => true, places: () => [], validate, execute };
