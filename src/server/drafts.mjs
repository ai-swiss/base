// The drafts of the Studio's editor (program §4.5, `GET /draft` and `POST /draft`; §5.1): the text a person types in
// the editor of a thing, held under `.proposed/` by a server started with `--write`, so that it outlives a tab closed
// or killed. A draft is no proposal and no state reads it; it is removed once the editor closes, the edit is taken,
// or the text is the file's again. Each request has its line in the audit record, and one that writes or removes a
// draft its `started` line before it acts.

import { lstatSync, readdirSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import { RefusalError } from '../core/envelope.mjs';
import { NOT_REGULAR } from '../core/consent.mjs';
import { readNoFollow, rmdirSafe } from '../core/fsport.mjs';
import { sha256Hex } from '../core/hash.mjs';
import { cmpBytes } from '../core/order.mjs';
import { resolveRealpath } from '../core/paths.mjs';
import { PROPOSED, writeWaiting } from '../core/waiting.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';
import { appendRequestLine, NOT_RECORDED, tracedRequest } from './audit.mjs';

const DRAFT_SUFFIX = '.draft.json';
/** The longest body of `POST /draft`, and the longest draft file read back. */
export const MAX_DRAFT_BYTES = 2 * 1024 * 1024;
const WIN_RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const DIGEST_FORM = /^sha256:[0-9a-f]{64}$/;

/**
 * Whether `rel` is a safe relative path inside the folder (no root slash, no `..`, no dot segment, no backslash,
 * no Windows reserved device name or trailing dot/space).
 * @param {unknown} rel
 * @returns {rel is string}
 */
function isSafeDraftPath(rel) {
  if (typeof rel !== 'string' || rel.length === 0 || rel.length > 512) return false;
  if (rel.startsWith('/') || rel.includes('\\') || rel.includes('\0')) return false;
  return rel.split('/').every((seg) =>
    seg !== '' && seg !== '.' && seg !== '..' && !seg.startsWith('.') && !/[. ]$/.test(seg) && !WIN_RESERVED.test(seg));
}

/** @param {unknown} addr @returns {addr is string} */
function isSafeAddress(addr) {
  return typeof addr === 'string' && addr.length > 0 && addr.length <= 1024 && !addr.includes('\0');
}

/** The path of a draft under `.proposed/`, from its file and its address. @param {string} file @param {string} address */
function draftRelPath(file, address) {
  return `${file}.${sha256Hex(Buffer.from(address, 'utf8')).slice(0, 16)}${DRAFT_SUFFIX}`;
}

/** An answer of a draft request: its HTTP status and its JSON body. @typedef {{ status: number, body: any }} DraftAnswer */

/** @param {number} status @param {string} code @param {string} reason @returns {DraftAnswer} */
const refused = (status, code, reason) => ({ status, body: { code, reason } });

/**
 * Save a draft: the text, the address and file it is of, and the digest of the text the editor opened on.
 * @param {string} root @param {{ address: string, file: string, text: string, base: string }} draft
 * @returns {DraftAnswer}
 */
function saveDraft(root, { address, file, text, base }) {
  const rel = draftRelPath(file, address);
  const left = writeWaiting(root, rel, Buffer.from(JSON.stringify({ address, file, base, text }), 'utf8'));
  if (left === null) return { status: 200, body: { ok: true, path: `${PROPOSED}/${rel}` } };
  if (left.reason === 'link on the path' || left.reason === 'unsafe kept state') return refused(403, 'R05', left.reason);
  return refused(500, 'R04', 'not read');
}

/**
 * The folders a draft made under `.proposed/`, each tested by the caller as a real folder, go once they hold nothing;
 * the first that still holds an entry, or that cannot be removed, stays with every folder above it, which is no fault
 * of the discard: the draft itself is gone.
 * @param {string} root @param {string[]} parts `.proposed`, then the segments of the draft's path, the file last
 */
function dropEmptyDraftFolders(root, parts) {
  for (let i = parts.length - 2; i >= 1; i--) {
    if (!rmdirSafe(join(root, ...parts.slice(0, i + 1)))) break;
  }
}

/** Whether a name still stands, or cannot be told not to. @param {string} at */
function stillThere(at) {
  try {
    return lstatSync(at, { throwIfNoEntry: false }) !== undefined;
  } catch {
    return true;
  }
}

/**
 * Remove a draft, refusing any link along its path; a draft that is not there is removed already.
 * @param {string} root @param {string} file @param {string} address
 * @returns {DraftAnswer}
 */
function discardDraft(root, file, address) {
  const rel = draftRelPath(file, address);
  const parts = [PROPOSED, ...rel.split('/')];
  let at = root;
  for (let i = 0; i < parts.length; i++) {
    at = join(at, parts[i]);
    let st;
    try {
      st = lstatSync(at);
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return { status: 200, body: { ok: true, path: null } };
      return refused(500, 'R04', 'not read');
    }
    const isLast = i === parts.length - 1;
    if (isLast ? !st.isFile() : !st.isDirectory()) return refused(403, 'R05', 'link on the path');
  }
  try {
    unlinkSync(at);
  } catch {
    // A removal that answers an error and was made all the same removed the draft: only one that stands is refused.
    if (stillThere(at)) return refused(500, 'R04', 'not read');
  }
  dropEmptyDraftFolders(root, parts);
  return { status: 200, body: { ok: true, path: null } };
}

/**
 * One draft file read back, or null where it is no draft this server wrote: a link, a file past the bound, no JSON of
 * the four members, a base of another form, or a name that its own file and address do not give.
 * @param {string} full @param {string} relUnderProposed
 */
function readDraftFile(full, relUnderProposed) {
  let bytes;
  try {
    bytes = readNoFollow(full, { maxBytes: MAX_DRAFT_BYTES });
  } catch (err) {
    if (/** @type {any} */ (err).code === 'EFBIG') return null;
    throw err;
  }
  if (bytes === null || bytes === NOT_REGULAR) return null;
  let parsed;
  try {
    parsed = parseStrictJson(/** @type {Buffer} */ (bytes).toString('utf8'));
  } catch {
    return null;
  }
  if (!parsed || !isSafeAddress(parsed.address) || !isSafeDraftPath(parsed.file) || typeof parsed.text !== 'string' || typeof parsed.base !== 'string' || !DIGEST_FORM.test(parsed.base)) return null;
  if (draftRelPath(parsed.file, parsed.address) !== relUnderProposed) return null;
  return { address: parsed.address, file: parsed.file, base: parsed.base, text: parsed.text };
}

/**
 * Every draft under `.proposed/`, walked without following a link, sorted by file then address in byte order.
 * @param {string} root
 */
function listDrafts(root) {
  /** @type {{ address: string, file: string, base: string, text: string }[]} */
  const out = [];
  /** @param {string} dir @param {string} rel */
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      if (/** @type {any} */ (err).code === 'ENOENT' || /** @type {any} */ (err).code === 'ENOTDIR') return;
      throw err;
    }
    for (const ent of entries) {
      const full = join(dir, ent.name);
      const childRel = rel === '' ? ent.name : `${rel}/${ent.name}`;
      if (ent.isDirectory()) walk(full, childRel);
      else if (ent.isFile() && ent.name.endsWith(DRAFT_SUFFIX)) {
        const item = readDraftFile(full, childRel);
        if (item) out.push(item);
      }
    }
  };
  const base = join(root, PROPOSED);
  try {
    if (!lstatSync(base).isDirectory()) return out;
  } catch (err) {
    if (/** @type {any} */ (err).code === 'ENOENT') return out;
    throw err;
  }
  walk(base, '');
  return out.sort((a, b) => cmpBytes(a.file, b.file) || cmpBytes(a.address, b.address));
}

/**
 * The answer of `GET /draft`: the drafts, or 500 R04 `not read` where a folder or a draft cannot be read (a volume
 * that proves no file's identity among the causes), so that the page says the drafts could not be read instead of
 * meeting a request that failed with no answer.
 * @param {string} root @returns {DraftAnswer}
 */
function listedDrafts(root) {
  try {
    return { status: 200, body: { drafts: listDrafts(root) } };
  } catch {
    return refused(500, 'R04', 'not read');
  }
}

/**
 * The root a draft request names: the one root, or under `--folders` the folder named, which is required.
 * @param {any} opts @param {unknown} name
 * @returns {{ root: string, folder: string } | DraftAnswer}
 */
function draftRootOf(opts, name) {
  if (!opts.folders || opts.folders.size === 0) {
    try {
      return { root: opts.rootDir, folder: basename(resolveRealpath(opts.rootDir)) };
    } catch (err) {
      if (err instanceof RefusalError) return refused(500, 'R04', 'not read');
      throw err;
    }
  }
  if (name === undefined || name === null || name === '') return refused(400, 'R01', 'missing');
  if (typeof name !== 'string' || !opts.folders.has(name)) return refused(400, 'R01', 'form');
  return { root: opts.folders.get(name), folder: name };
}

/**
 * Answer one request of `/draft` after the tests of the request table: `GET` lists the drafts of the folder named by
 * the header `X-Base-Folder`, `POST` saves or discards one. Returns what its audit line holds, with the answer, or,
 * for a `POST` that writes or removes a draft, the act that does so and gives the answer: the caller records the
 * request before it calls that act, so that no draft is written or removed that the record does not hold.
 * @param {{ method: string, bodyStr: string, folderHeader: unknown, opts: any }} req
 * @returns {{ line: { folder: string | null, action: string | null, file: string | null } } & ({ answer: DraftAnswer, act: null } | { answer: null, act: () => DraftAnswer })}
 */
function answerDraft({ method, bodyStr, folderHeader, opts }) {
  if (method === 'GET') {
    const where = draftRootOf(opts, folderHeader);
    if ('status' in where) return { answer: where, act: null, line: { folder: null, action: 'list', file: null } };
    const line = { folder: where.folder, action: 'list', file: null };
    return { answer: listedDrafts(where.root), act: null, line };
  }
  let payload;
  try {
    payload = parseStrictJson(bodyStr);
  } catch {
    return { answer: refused(400, 'R01', 'form'), act: null, line: { folder: null, action: null, file: null } };
  }
  const valid = payload !== null && typeof payload === 'object' && !Array.isArray(payload)
    && (payload.action === 'save' || payload.action === 'discard') && isSafeDraftPath(payload.file) && isSafeAddress(payload.address)
    && (payload.action === 'discard' || (typeof payload.text === 'string' && typeof payload.base === 'string' && DIGEST_FORM.test(payload.base)));
  if (!valid) return { answer: refused(400, 'R01', 'form'), act: null, line: { folder: null, action: null, file: null } };
  const where = draftRootOf(opts, payload.folder);
  const line = { folder: 'status' in where ? null : where.folder, action: payload.action, file: payload.file };
  if ('status' in where) return { answer: where, act: null, line };
  if (!opts.allowWrite) return { answer: refused(403, 'R06', 'no permission'), act: null, line };
  const act = () => {
    try {
      return payload.action === 'discard'
        ? discardDraft(where.root, payload.file, payload.address)
        : saveDraft(where.root, { address: payload.address, file: payload.file, text: payload.text, base: payload.base });
    } catch (err) {
      if (err instanceof RefusalError) return refused(403, err.code, err.refusalCause);
      throw err;
    }
  };
  return { answer: null, act, line };
}

/**
 * A request of `/draft` answered, with its lines in the audit record (program 4.7): a save or a discard is traced
 * before it acts (`tracedRequest`); every other request has its line, `call_id` null, before it is answered. A line
 * that cannot be appended answers 502 and R04 `not read`.
 * @param {{ method: string, bodyStr: string, folderHeader: unknown, opts: any, subject: string | null }} req
 * @returns {Promise<DraftAnswer>}
 */
export async function answerDraftCall({ method, bodyStr, folderHeader, opts, subject }) {
  const planned = answerDraft({ method, bodyStr, folderHeader, opts });
  const { line } = planned;
  const lineOf = (/** @type {DraftAnswer} */ answer, /** @type {string | null} */ callId) => ({ event: 'draft', call_id: callId, folder: line.folder, subject, action: line.action, file: line.file, status: answer.status });
  if (planned.act !== null) {
    return tracedRequest(opts.audit, { folder: line.folder, subject, tool: 'draft', operation: line.action, address: line.file }, planned.act, lineOf);
  }
  if (!opts.audit || (await appendRequestLine(opts.audit, lineOf(planned.answer, null)))) return planned.answer;
  return NOT_RECORDED;
}
