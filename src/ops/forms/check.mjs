// The result of `check` in the form of Part 1 of the program text (I.5.5, form 3 / AR2 B).

import { toObjects } from './rows.mjs';

const SUMMARY_KEYS = ['valid', 'parts', 'ways', 'followed_only', 'rules', 'tables', 'tools', 'information', 'errors', 'notices'];
const FINDING_KEYS = ['place', 'code', 'message', 'argument', 'ways', 'parts', 'repair'];
const DUE_KEYS = ['day', 'address', 'words'];
const REMARK_KEYS = ['kind', 'address', 'argument', 'message'];
const PACKAGE_KEYS = ['package', 'mounted_in', 'pin', 'repository', 'tag', 'folder', 'newest', 'behind'];

/**
 * The result of `check` (and `check --packages`) in form 3 (AR2 B): named objects everywhere.
 * @param {any} r the result
 * @returns {{ result: any }}
 */
export function checkForm(r) {
  if (Object.hasOwn(r, 'packages')) {
    return { result: { ...r, packages: toObjects(r.packages, PACKAGE_KEYS) } };
  }
  return {
    result: {
      ...r,
      summary: toObjects(r.summary, SUMMARY_KEYS),
      findings: toObjects(r.findings, FINDING_KEYS),
      due: toObjects(r.due, DUE_KEYS),
      remarks: toObjects(r.remarks, REMARK_KEYS),
    },
  };
}
