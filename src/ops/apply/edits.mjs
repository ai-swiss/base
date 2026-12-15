// The edits of a change: one entry per word, each with the check of one edit against the state before and the
// carrying out of all the edits of that word.
//
// An entry holds:
//   worksOnInvalidState(args)  whether the edit may be made in a folder that is no valid state (it then has no facts)
//   places(args)               the addresses and paths of the edit that must not lie inside what the change drops
//   validate(ed, c)            refuses the edit (R05, with its line) when it cannot be carried out, and notes its
//                              target in the plan
//   execute(eds, c)            carries out every edit of the word, in the files of the change
// `c` is the context of the change (context.mjs).

import { RefusalError } from '../../core/envelope.mjs';
import { firstByTable, note, refuse } from './change.mjs';
import { convert } from './edits/convert.mjs';
import { drop } from './edits/drop.mjs';
import { fetch } from './edits/fetch.mjs';
import { move } from './edits/move.mjs';
import { pin } from './edits/pin.mjs';
import { record } from './edits/record.mjs';
import { replace } from './edits/replace.mjs';
import { row } from './edits/row.mjs';
import { set } from './edits/set.mjs';
import { start } from './edits/start.mjs';
import { write } from './edits/write.mjs';
import { rewriteReferences } from './references.mjs';

const EDITS = { start, replace, move, convert, drop, write, set, row, fetch, pin, record };

// Edits are carried out by word, in this order, whatever the order of the lines of the change: a root is made
// before anything is written in it; texts are replaced in files as they were; things move, leave and change form
// before texts are written where they stood; fields and rows are set on what is then there; packages arrive last.
// A thing leaves before another changes form: a skill folder that becomes a heading takes with it the lines of its
// skill file, and those of a tool that the change drops are no longer among them.
const BEFORE_REFERENCES = ['start', 'replace', 'move', 'drop', 'convert', 'write', 'set', 'row', 'fetch'];
// A pin and a record sign bytes: they come once every reference is spelled as it will be written.
const AFTER_REFERENCES = ['pin', 'record'];

/**
 * Check every edit, in the order of the lines of the change: the first that cannot be carried out is the refusal,
 * and of the causes that fit it, the one that comes first in their table.
 */
export function validateEdits(c) {
  for (const ed of c.edits) {
    const entry = EDITS[ed.op];
    if (!c.before.valid && !entry.worksOnInvalidState(ed.args)) refuse(ed, 'invalid state');
    c.noted = [];
    if (entry.places(ed.args).some((place) => c.plan.isInsideDropped(place))) note(c, ed, 'inside what is dropped');
    try {
      entry.validate(ed, c);
    } catch (err) {
      // A test that could not go on: its refusal stands with those noted before it.
      if (!(err instanceof RefusalError) || err.code !== 'R05') throw err;
      c.noted.push(err);
    }
    const refusal = firstByTable(c.noted);
    if (refusal !== null) throw refusal;
  }
}

/**
 * Carry out the edits in the files of the change, and return the rows `[place, before, after]` of the references
 * that were spelled again.
 */
export async function executeEdits(c) {
  const editsOf = (word) => c.edits.filter((ed) => ed.op === word);
  for (const word of BEFORE_REFERENCES) await EDITS[word].execute(editsOf(word), c);
  const referencesRewritten = rewriteReferences(c);
  for (const word of AFTER_REFERENCES) await EDITS[word].execute(editsOf(word), c);
  return referencesRewritten;
}
