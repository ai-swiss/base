// How Codex reads `.codex/config.toml` for an edit (learn.chatgpt.com/docs/agent-approvals-security.md): in the sandbox
// `workspace-write` it edits the folder without asking and keeps `.git`, `.agents`, `.codex` and `.aws` read-only, by
// those names. Argued from the documentation: the release plays no case of it.

/** @typedef {import('./index.mjs').Act} Act */

const READ_ONLY = /^\.(?:git|agents|codex|aws)(?:\/|$)/;

/** @param {unknown} _value @param {Act} act @returns {'allow' | 'ask' | 'deny' | null} */
function decide(_value, act) {
  if (act.tool !== 'edit') return null;
  return READ_ONLY.test(act.path) ? 'deny' : 'allow';
}

export const codex = { id: 'codex', harness: 'codex', file: '.codex/config.toml', probe: null, decide, cases: [] };
