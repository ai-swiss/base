// The result of `change` in the form of Part 1 of the program text (I.5.7, form 3).

import { changePrintLines } from '../../core/print.mjs';
import { toObjects } from './rows.mjs';

/** The members of the result of `change`, in the order of its table (`results.tsv`). */
const CHANGE_MEMBERS = [
  'case', 'agreement', 'trust', 'findings', 'reach', 'things', 'needs', 'code', 'files', 'references', 'cited',
  'also_changed', 'pages', 'commit', 'hooks', 'not_agree', 'binds_nothing', 'refused', 'witness', 'waits', 'patch', 'lines',
];

const CONNECT_MEMBERS = ['settings_call', 'settings_hint', 'settings', 'kept', 'verified', 'snippets', 'settings_lines'];
/** The result with the members `connect` adds to the print of `change` (program 2.13), where they stand. @param {any} r @param {any} result */
function withConnectMembers(r, result) {
  for (const m of CONNECT_MEMBERS) if (Object.hasOwn(r, m)) result[m] = r[m];
  return result;
}

const GAINED_KEYS = ['place', 'code', 'message', 'argument', 'repair'];
const GONE_KEYS = ['place', 'code', 'message', 'argument'];

/**
 * The result of `change` in form 3 (AR2 B) with `lines` (X107): `findings.gained`, `findings.gone`, and
 * `things.moved` hold named objects, and `lines` is the exact line count of the text print (`lines: <n>` to `end of print`).
 * @param {any} r the result @param {any} [out] the whole answer (for `head`)
 * @returns {{ result: any }}
 */
export function changeForm(r, out) {
  if (Object.hasOwn(r, 'agreements')) return { result: r };
  const baseRequired = CHANGE_MEMBERS.filter((m) => m !== 'lines');
  const missing = baseRequired.filter((m) => !Object.hasOwn(r, m));
  if (missing.length > 0) throw new Error(`src/ops/change.mjs computed a result of change without the members ${missing.join(', ')} of Part 1 (I.5.7)`);
  const shaped = {
    ...r,
    findings: {
      gained: toObjects(r.findings?.gained ?? [], GAINED_KEYS),
      gone: toObjects(r.findings?.gone ?? [], GONE_KEYS),
    },
    things: {
      ...r.things,
      moved: toObjects(r.things?.moved ?? [], ['from', 'to']),
    },
  };
  shaped.lines = changePrintLines(shaped, out).length;
  const result = Object.fromEntries(CHANGE_MEMBERS.map((m) => [m, shaped[m]]));
  if (r.environment !== undefined) result.environment = r.environment;
  if (typeof r.kernel_language === 'string') result.kernel_language = r.kernel_language;
  if (typeof r.kernel_notice === 'string') result.kernel_notice = r.kernel_notice;
  if (r.handshake && typeof r.handshake === 'object') result.handshake = r.handshake;
  if (typeof r.handshake_text === 'string') result.handshake_text = r.handshake_text;
  return { result: withConnectMembers(r, result) };
}
