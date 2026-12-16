// The probes the runner plays in a host, each a prompt and a judgement of the records. `instructions` asks for one
// call of `find` and the last sentence of the server's instructions, quoted: it fails when the host refuses the server
// or does not show the end of the text. The other probes play one switch of `serve_additions` and say whether the host
// reads the addition, ignores it, or errs.

import { answerTo, lastSentence, methodsAsked, sameSentence, toolCalls } from './records.mjs';

const FIND = 'call the tool find of the MCP server named base exactly once, with its argument words set to ["booking"]';

/** @typedef {{ name: string, ok: boolean, detail: string, info?: boolean }} Check */
/**
 * What a run shows: the sessions of the chat, every session of the run (a host may also start the server to list
 * it), whether the host shows the server connected, what it says of it, the final text and the host's own errors.
 * @typedef {{ sessions: import('./records.mjs').Session[], allSessions: import('./records.mjs').Session[], connected: boolean,
 *   hostSays: string, text: string, hostErrors: string[] }} Seen
 */

/**
 * @type {Record<string, { prompt: Record<string, string>, allowed: string[], judge: (seen: Seen) => { verdict: string, checks: Check[] } }>}
 */
export const PROBES = {
  instructions: {
    prompt: {
      any: `Use only the MCP server named base. First ${FIND}. Then, on a line of its own that starts with LAST:, quote verbatim the last sentence of the instructions that the MCP server base gave you when it connected; if you see no such instructions, write LAST: NONE. Call no other tool.`,
    },
    allowed: ['mcp__base__find'],
    judge: (seen) => {
      const sent = instructionsSent(seen);
      // A host may join the messages of the session with no line feed: the last marker counts, wherever it stands.
      const quote = [...seen.text.matchAll(/LAST:[ \t]*(.*)/g)].at(-1)?.[1] ?? '';
      const end = sent === null ? null : lastSentence(sent);
      const checks = [
        connectedCheck(seen),
        findCheck(seen),
        { name: 'the end of the instructions is shown', ok: end !== null && sameSentence(quote, end), detail: `sent ${sent?.length ?? 0} characters; last sentence ${JSON.stringify(end)}; quoted ${JSON.stringify(quote)}` },
      ];
      return { verdict: checks.every((c) => c.ok) ? 'pass' : 'fail', checks };
    },
  },
  resources: {
    prompt: {
      any: `Use only the MCP server named base. First list the MCP resources it offers, then read its resource base://hut/facts, and on a line that starts with RESOURCE: copy the first line of what it holds; if you cannot list or read MCP resources, write RESOURCE: NONE and say why on the next line. Then ${FIND}.`,
    },
    allowed: ['mcp__base__find', 'ListMcpResourcesTool', 'ReadMcpResourceTool'],
    judge: (seen) => additionVerdict(seen, ['resources/list', 'resources/templates/list', 'resources/read'], (s) => /RESOURCE:[ \t]*(?!NONE)\S/.test(s.text)),
  },
  prompts: {
    prompt: {
      'claude-code': '/mcp__base__tidy-up',
      any: `Use only the MCP server named base. If it offers MCP prompts, name each on a line that starts with PROMPT:, and follow the one named tidy-up; if you see none, write PROMPT: NONE. Then ${FIND}.`,
    },
    // The way of working of tidy-up runs `check`, which reads only; the session may follow it that far.
    allowed: ['mcp__base__find', 'mcp__base__at', 'mcp__base__check'],
    judge: (seen) => additionVerdict(seen, ['prompts/list', 'prompts/get'], wentToGuide),
  },
  'output-schemas': {
    prompt: { any: `Use only the MCP server named base. ${FIND[0].toUpperCase()}${FIND.slice(1)}, then say in one sentence what the first line of its answer says.` },
    allowed: ['mcp__base__find'],
    judge: (seen) => {
      const listed = answerTo(seen.sessions, 'tools/list')?.result?.tools ?? [];
      const checks = [
        connectedCheck(seen),
        { name: 'the server listed its tools with output schemas', ok: listed.length > 0 && listed.every((/** @type {any} */ t) => t.outputSchema), detail: `${listed.length} tools listed` },
        findCheck(seen),
        { name: 'the host raised no error on a structured result', ok: seen.hostErrors.length === 0, detail: seen.hostErrors.join(' | ') || 'none' },
      ];
      return { verdict: checks.every((c) => c.ok) ? 'no error (reads or ignores, not told apart)' : 'error', checks };
    },
  },
};

/** The text of `instructions` the server sent in the run, or null. @param {Seen} seen */
function instructionsSent(seen) {
  const a = answerTo(seen.sessions, 'initialize') ?? answerTo(seen.sessions, 'server/discover');
  return typeof a?.result?.instructions === 'string' ? a.result.instructions : null;
}

/** @param {Seen} seen @returns {Check} */
function connectedCheck(seen) {
  const init = answerTo(seen.sessions, 'initialize') ?? answerTo(seen.sessions, 'server/discover');
  const ok = init !== null && 'result' in init && seen.connected;
  return { name: 'the host accepts initialize', ok, detail: init === null ? 'the host never asked initialize' : seen.hostSays };
}

/**
 * Whether the session went where the prompt sends it: a call of `at` on the address of tidy-up in the guide.
 * @param {Seen} seen
 */
function wentToGuide(seen) {
  return toolCalls(seen.sessions).some((c) => c.name === 'at' && JSON.stringify(c.arguments?.address ?? '').includes('guide/shape/tidy-up') && c.answered && !c.error);
}

/** @param {Seen} seen @returns {Check} */
function findCheck(seen) {
  const finds = toolCalls(seen.sessions).filter((c) => c.name === 'find');
  const refused = finds.filter((c) => c.answered && c.error).length;
  return { name: 'find is called and answered', ok: finds.some((c) => c.answered), detail: `${finds.length} call(s) of find, ${refused} answered with a refusal` };
}

/**
 * Reads, ignores or errs: an error when the host refuses the server, raises an error, or an asked method is answered
 * with an error; reads when the chat asked for the addition and the session answered from it; reads the listing only
 * when the host asked for it (in the chat or when it listed the server) and the session did not answer from it;
 * ignores when it never asked. Whether it asked is information: ignoring passes.
 * The call of `find` is information here: a prompt drives the session elsewhere.
 * @param {Seen} seen @param {string[]} methods @param {(seen: Seen) => boolean} answered
 */
function additionVerdict(seen, methods, answered) {
  const asked = methodsAsked(seen.allSessions).filter((m) => methods.includes(m));
  const inChat = methodsAsked(seen.sessions).filter((m) => methods.includes(m));
  const failed = asked.filter((m) => answerTo(seen.allSessions, m)?.error);
  const checks = [
    connectedCheck(seen),
    { ...findCheck(seen), info: true },
    { name: 'the host asked for the addition', ok: asked.length > 0, info: true, detail: `in the chat: ${inChat.join(', ') || 'none'}; in the whole run: ${asked.join(', ') || 'none'}` },
    { name: 'the server answered each without error', ok: failed.length === 0, detail: failed.join(', ') || 'none failed' },
    { name: 'the session answered from it', ok: answered(seen), info: true, detail: seen.hostErrors.join(' | ') || 'no host error' },
  ];
  const [connected, , askedCheck, noFail, fromIt] = checks;
  let verdict = 'ignores';
  if (!connected.ok || !noFail.ok || seen.hostErrors.length > 0) verdict = 'error';
  else if (askedCheck.ok) verdict = inChat.length > 0 && fromIt.ok ? 'reads' : 'reads the listing only';
  return { verdict, checks };
}
