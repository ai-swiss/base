// The call of the backend of a Studio extension (program §4.5, `POST /ext-call`):
// parses the request body into a null-prototype object and checks own `payload` property (X231).

import { parseStrictJson } from '../core/safe-json.mjs';

/**
 * The request `{"extension": <id>, "payload": <json>}`, or null for a body of another shape.
 * @param {string} bodyStr
 * @returns {{ extension: string, payload: unknown } | null}
 */
export function extCallOf(bodyStr) {
  let parsed;
  try {
    parsed = parseStrictJson(bodyStr);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.extension !== 'string' || !Object.hasOwn(parsed, 'payload')) return null;
  return parsed;
}
