// MCP host elicitation gate for writes (X122): stays off by default until a host is measured and listed here.
// When enabled for a client declaring `capabilities.elicitation`, asks BEFORE any lock is taken, sends the full
// print and witness with refusal (`false`) as default, enforces a timeout, and records
// `asked: through the host; answered: accept` (never claiming direct proof that the person read it).

import { refusalWithHint } from '../core/envelope.mjs';

/** Measured hosts allowed to elicit writes through MCP; empty by default (X122). @type {readonly string[]} */
const ELICITATION_HOSTS = Object.freeze([]);

/** Recorded in the result and audit record when a host answers accept (never "the person"). */
const ELICITATION_ACCEPTED = 'asked: through the host; answered: accept';

/**
 * Whether elicitation is active for this session and call.
 * @param {{ enabled?: boolean, timeoutMs?: number } | null} opts
 * @param {{ name?: string } | null} clientInfo
 * @param {Record<string, unknown> | null} clientCapabilities
 * @param {{ elicit?: (req: any) => Promise<any> } | null} transport
 */
export function shouldElicit(opts, clientInfo, clientCapabilities, transport) {
  const hostAllowed = Boolean(opts?.enabled) || (typeof clientInfo?.name === 'string' && ELICITATION_HOSTS.includes(clientInfo.name));
  const declared = Boolean(clientCapabilities && typeof clientCapabilities === 'object' && Object.hasOwn(clientCapabilities, 'elicitation'));
  return hostAllowed && declared && typeof transport?.elicit === 'function';
}

/**
 * Ask the host to confirm a `keep` before any lock is taken. Throws localized R06 `not attested` on decline, cancel,
 * missing confirmation or timeout, ensuring nothing is written.
 * @param {{ printText: string, witness: string, timeoutMs: number, elicit: (req: any) => Promise<any> }} args
 */
export async function askHostForKeep({ printText, witness, timeoutMs, elicit }) {
  const req = {
    message: `${printText}\nwitness: ${witness}`,
    requestedSchema: {
      type: 'object',
      properties: {
        confirm: { type: 'boolean', title: 'Write this exact change', default: false },
      },
      required: ['confirm'],
    },
  };
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  let answer;
  try {
    answer = await Promise.race([
      Promise.resolve().then(() => elicit(req)),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('elicitation timed out')), timeoutMs);
      }),
    ]);
  } catch {
    throw refusalWithHint('R06', 'not attested', witness, 'hint elicitation timeout');
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
  if (answer && answer.action === 'accept' && answer.content && answer.content.confirm === true) {
    return ELICITATION_ACCEPTED;
  }
  throw refusalWithHint('R06', 'not attested', witness, 'hint elicitation declined');
}
