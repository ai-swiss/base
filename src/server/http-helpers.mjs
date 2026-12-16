// Helpers for the local HTTP server (`src/server/http.mjs`): CSP digests, constant-time auth compare,
// bounded request-body reader, Studio config builder, and extension-backend execution.

import { createHash, timingSafeEqual } from 'node:crypto';
import { getData, hasData } from '../core/data.mjs';
import { RefusalError } from '../core/envelope.mjs';
import { loadMessageOverlayFile, shippedLanguages } from '../core/messages.mjs';
import { cmpBytes } from '../core/order.mjs';
import { runSubprocess } from '../core/subprocess.mjs';
import { tracedRequest } from './audit.mjs';
import { extCallOf } from './ext-call.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';

/**
 * The digests that the policy of a page names: the SHA-256, in base64, of the body of its one script that runs (an
 * element of type `application/json` holds data and runs nothing) and of its one style, null for one it lacks.
 * @param {string} html
 */
export function pageDigests(html) {
  const digest = (/** @type {string} */ text) => createHash('sha256').update(text, 'utf8').digest('base64');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter((m) => !/type\s*=\s*["']application\/json["']/i.test(m[1]));
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  let tooMany = null;
  if (scripts.length > 1) tooMany = 'script';
  else if (styles.length > 1) tooMany = 'style';
  return {
    script: scripts.length > 0 ? digest(scripts[0][2]) : null,
    style: styles.length > 0 ? digest(styles[0][1]) : null,
    tooMany,
  };
}

/** Constant-time UTF-8 string comparison. @param {string} a @param {string} b */
export function timingSafeStrEq(a, b) {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * The body of a request, or null once it passes `maxBytes`. Bytes past `maxBytes` are drained so the client receives
 * 413 on a usable connection.
 * @param {import('node:http').IncomingMessage} req @param {number} maxBytes
 * @returns {Promise<Buffer | null>}
 */
export function readBody(req, maxBytes) {
  return new Promise((resolvePromise, rejectPromise) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let total = 0;
    let over = false;
    req.on('data', (/** @type {Buffer} */ ch) => {
      if (over) return;
      total += ch.length;
      if (total > maxBytes) {
        over = true;
        chunks.length = 0;
        resolvePromise(null);
        return;
      }
      chunks.push(ch);
    });
    req.on('end', () => resolvePromise(over ? null : Buffer.concat(chunks)));
    req.on('close', () => resolvePromise(null));
    req.on('error', rejectPromise);
  });
}

/** Parse a shipped `messages-studio.<lang>.tsv` into a key->value map, or null if absent. @param {string} lang */
export function shippedStudioMessages(lang) {
  const name = `messages-studio.${lang}.tsv`;
  if (!hasData(name)) return null;
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of String(getData(name)).split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const tab = line.indexOf('\t');
    if (tab > 0) out[line.slice(0, tab)] = line.slice(tab + 1);
  }
  return out;
}

/** Build the serialized `/studio-config` JSON payload from loaded server config. @param {any} config */
export function buildStudioConfigPayload(config) {
  const views = (config.studio_views || []).slice();
  const extensions = (config.studio_extensions || []).map((/** @type {any} */ e) => ({
    id: e.id,
    slot: e.slot,
    label: e.label,
    has_backend: Boolean(e.backend),
  }));
  /** @type {Record<string, Record<string, string>>} */
  const messages = {};
  for (const lang of shippedLanguages()) {
    if (!lang || lang === 'en' || lang === 'fr') continue;
    const map = shippedStudioMessages(lang);
    if (map) messages[lang] = map;
  }
  for (const [lang, filePath] of Object.entries(config.messages || {})) {
    const res = loadMessageOverlayFile(/** @type {string} */ (filePath));
    if (!res.ok) {
      throw new RefusalError(
        'R07',
        'no messages',
        res.line === null ? `${lang} ${filePath}` : `${lang} ${filePath}:${res.line}`
      );
    }
    const studioPairs = [.../** @type {any} */ (res).map.entries()].filter(([code]) => code.startsWith('S.'));
    if (studioPairs.length > 0) {
      studioPairs.sort((a, b) => cmpBytes(a[0], b[0]));
      /** @type {Record<string, string>} */
      const obj = { ...(messages[lang] || {}) };
      for (const [k, v] of studioPairs) obj[k] = v;
      messages[lang] = obj;
    }
  }
  return JSON.stringify({ views, extensions, messages });
}

/**
 * Execute one configured extension backend subprocess under its time limit.
 * @param {{ cmd: string[], time_limit: number | null }} backend @param {unknown} payload @param {string} cwd @param {number} defaultSeconds
 */
async function runBackend(backend, payload, cwd, defaultSeconds) {
  const failed = (/** @type {number} */ status, /** @type {string} */ reason) => ({ status, body: { code: 'R08', reason }, reason });
  const timeoutMs = (backend.time_limit ?? defaultSeconds) * 1000;
  const r = await runSubprocess(backend.cmd, { cwd, input: JSON.stringify(payload) + '\n', timeoutMs });
  if (r.stderr.length > 0) process.stderr.write(r.stderr);
  if (!r.started) return failed(502, 'not started');
  if (r.timedOut) return failed(504, `time limit ${timeoutMs}`);
  if (r.overflowed) return failed(502, 'not JSON');
  if (r.code !== 0) return failed(502, `code ${r.code ?? r.signal}`);
  try {
    return { status: 200, body: parseStrictJson(r.stdout.toString('utf8').trim()), reason: null };
  } catch {
    return failed(502, 'not JSON');
  }
}

/** Handle `POST /ext-call` with trace-before-act audit and subprocess execution. @param {any} params */
export async function answerExtCall({ bodyStr, extMap, opts, subject, endEmpty, endJson }) {
  const call = extCallOf(bodyStr);
  if (call === null) return endEmpty(400);
  const entry = extMap.get(call.extension);
  if (!entry || !entry.ext.backend) return endEmpty(404);
  if (!opts.allowRun) return endJson(403, { code: 'R06', reason: 'no permission' });
  const answered = await tracedRequest(
    opts.audit,
    { folder: null, subject, tool: 'ext-call', operation: 'ext-call', address: call.extension },
    () => runBackend(entry.ext.backend, call.payload, opts.rootDir, opts.config.module_time_limit),
    (answer, callId) => ({ event: 'ext-call', call_id: callId, subject, extension: call.extension, status: answer.status, reason: answer.reason }),
  );
  return endJson(answered.status, answered.body);
}
