// How Gemini CLI reads `.gemini/settings.json` for an edit (geminicli.com/docs/reference/configuration): it asks
// before each edit unless its mode approves edits (`auto_edit`, `yolo`). Argued from the documentation: no harness on
// the machine of the release plays it, so it has no case.

/** @typedef {import('./index.mjs').Act} Act */

const APPROVING = new Set(['auto_edit', 'yolo']);

/** @param {any} value @param {Act} act @returns {'allow' | 'ask' | 'deny' | null} */
function decide(value, act) {
  if (act.tool !== 'edit') return null;
  return APPROVING.has(value?.general?.defaultApprovalMode) ? 'allow' : 'ask';
}

export const gemini = { id: 'gemini', harness: 'gemini', file: '.gemini/settings.json', probe: null, decide, cases: [] };
