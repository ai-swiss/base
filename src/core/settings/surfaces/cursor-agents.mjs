// How the Cursor Agents Window reads `.cursor/permissions.json` for an edit (docs.grok.com/build/agents-window/
// reference/permissions): the file holds no rule for edits, so every edit of the folder runs. Argued from the
// documentation: no harness on the machine of the release plays it, so it has no case.

/** @typedef {import('./index.mjs').Act} Act */

/** @param {unknown} _value @param {Act} act @returns {'allow' | 'ask' | 'deny' | null} */
const decide = (_value, act) => (act.tool === 'edit' ? 'allow' : null);

export const cursorAgents = { id: 'cursor-agents', harness: 'cursor', file: '.cursor/permissions.json', probe: null, decide, cases: [] };
