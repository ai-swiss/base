// The plain binding (CONCEPTION 4.2): K is the manifest `.base/kept` with the bytes under `.base/objects/`; git is not
// required. The manifest is JSON Lines: a first line `{"previous", "witness", "date"}` (the digest of the manifest it
// replaced, the witness and the date of the keep that wrote it), then one line `{"path", "sha256", "size"}` per path
// of K, sorted by the bytes of the path. The objects are the bytes of each path of K and each replaced manifest,
// under their SHA-256, so the manifests are a chain that `previous` walks.
//
// The commit is git's own protocol for a ref (`update-ref <new> <old>`): `kept.lock` made by exclusive creation and
// holding the new manifest, the pointer read again and compared with the one the keep started from, the lock synced,
// then renamed over `kept`, then `.base/` synced. A second writer meets the lock (R05 `busy` once the wait is over) or
// finds the pointer moved (`changed since shown`). The durability order: every object and a copy of the manifest in
// force are written whole and synced before the intent file; the intent before the lock; the lock before the rename;
// the folder after it.

import { NOT_REGULAR, sha256 } from './consent.mjs';
import { isDotHarness } from './harness-files.mjs';
import { cmpBytes } from './order.mjs';
import { decodeUtf8 } from './text.mjs';
import { PROGRAM_VERSION } from './version.mjs';
import { parseStrictJson } from './safe-json.mjs';

/** The cause of an agreed state unreadable for a manifest that is no manifest (I.3.5): one word for every fault. */
const MALFORMED = 'manifest malformed';
/** The cause for a manifest that cannot be read at all. */
export const UNREADABLE = 'manifest unreadable';

/**
 * The manifest of K from its bytes: `{ files: Map<path, {sha, size}>, witness, previous, date }`, or
 * `{ corrupt: 'manifest malformed', fault }` for bytes that are not a manifest, `fault` saying where. Nothing of a
 * defective manifest is used: one bad line makes the whole agreed state unreadable, never a smaller one.
 * @param {Uint8Array} bytes
 * @returns {any}
 */
export function parseManifest(bytes) {
  const m = readManifest(bytes);
  return m.fault ? { corrupt: MALFORMED, fault: m.fault } : m;
}

/** @param {Uint8Array} bytes */
function readManifest(bytes) {
  const text = decodeUtf8(Buffer.from(bytes));
  if (text === null) return { fault: 'manifest is not UTF-8' };
  if (!text.endsWith('\n')) return { fault: 'manifest cut short' };
  const lines = text.slice(0, -1).split('\n');
  let head;
  try {
    head = parseStrictJson(lines[0]);
  } catch {
    return { fault: 'manifest line 1 is no JSON' };
  }
  if (!head || typeof head !== 'object' || Array.isArray(head)) return { fault: 'manifest line 1 is no object' };
  const keys = Object.keys(head).sort(cmpBytes).join(',');
  if (keys !== 'date,previous,witness' && keys !== 'date,previous,tool,witness') return { fault: 'manifest line 1 has other members than previous, witness, date, tool' };
  if (head.previous !== null && !/^[0-9a-f]{64}$/.test(head.previous)) return { fault: 'manifest line 1: previous is no digest' };
  if (typeof head.witness !== 'string' || typeof head.date !== 'string') return { fault: 'manifest line 1: witness or date is no string' };
  if (head.tool !== undefined && (typeof head.tool !== 'string' || head.tool === '')) return { fault: 'manifest line 1: tool is no string' };
  const files = new Map();
  const foldedPaths = new Map();
  let last = null;
  for (let i = 1; i < lines.length; i++) {
    let row;
    try {
      row = parseStrictJson(lines[i]);
    } catch {
      return { fault: `manifest line ${i + 1} is no JSON` };
    }
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).sort(cmpBytes).join(',') !== 'path,sha256,size') return { fault: `manifest line ${i + 1} is no path line` };
    const { path, sha256: h, size } = row;
    if (typeof path !== 'string' || !isManifestPath(path)) return { fault: `manifest line ${i + 1}: the path leaves the folder or holds a dot name` };
    if (typeof h !== 'string' || !/^[0-9a-f]{64}$/.test(h) || !Number.isSafeInteger(size) || size < 0) return { fault: `manifest line ${i + 1}: digest or size` };
    if (last !== null && cmpBytes(last, path) >= 0) return { fault: `manifest line ${i + 1}: paths not in byte order` };
    const folded = path.normalize('NFC').toLowerCase();
    if (foldedPaths.has(folded)) return { fault: `manifest line ${i + 1}: ${path} collides with ${foldedPaths.get(folded)} on a case- or form-folding volume` };
    foldedPaths.set(folded, path);
    last = path;
    files.set(path, { sha: h, size });
  }
  return { files, witness: head.witness, previous: head.previous, date: head.date, tool: head.tool ?? null };
}

/**
 * A path a manifest may name: relative, `/` separated, no empty, `.` or `..` segment, no dot name, no backslash; a
 * harness file under a dot name is the one exception (I.3.6).
 * @param {string} p
 */
function isManifestPath(p) {
  if (p === '' || p.includes('\\') || p.includes('\0')) return false;
  return isDotHarness(p) || p.split('/').every((/** @type {string} */ s) => s !== '' && !s.startsWith('.'));
}

/**
 * The bytes of a manifest (carries `tool`, never author identity).
 * @param {{ files: Map<string, { sha: string, size: number }>, witness: string, previous: string | null, date: string, tool?: string }} manifest
 */
export function serializeManifest({ files, witness, previous, date, tool = PROGRAM_VERSION }) {
  const rows = [...files.keys()].sort(cmpBytes).map((p) => {
    const entry = /** @type {{ sha: string, size: number }} */ (files.get(p));
    return JSON.stringify({ path: p, sha256: entry.sha, size: entry.size });
  });
  return Buffer.from(`${[JSON.stringify({ previous, witness, date, tool }), ...rows].join('\n')}\n`, 'utf8');
}

/** The agreed lines of K: `<sha256>  <path>` per path, sorted by the bytes of the path. @param {Map<string, { sha: string, size: number }>} files */
export function agreedLinesOf(files) {
  return [...files.keys()].sort(cmpBytes).map((p) => `${/** @type {{ sha: string }} */ (files.get(p)).sha}  ${p}\n`).join('');
}

/** K' = K with each named path replaced by its bytes in D' (null: the path leaves K). @param {Map<string, { sha: string, size: number }>} files @param {Map<string, Buffer | null>} named */
export function applyNamedFiles(files, named) {
  const out = new Map(files);
  for (const [p, b] of named) {
    if (b === null) out.delete(p);
    else out.set(p, { sha: sha256(b), size: b.length });
  }
  return out;
}

/**
 * The store of the plain binding, for the steps of src/core/consent.mjs. `side` is `.base`; `now` gives the date of
 * a new manifest.
 * @param {{ side?: string, now?: () => string }} [opts]
 */
export function plainStore({ side = '.base', now = () => new Date().toISOString() } = {}) {
  const S = side;
  const KEPT = `${S}/kept`;
  const LOCK = `${S}/kept.lock`;
  const OBJ = `${S}/objects`;
  /** @param {any} fs @param {string} path */
  const readManifestAt = (fs, path) => {
    const b = fs.read(path);
    if (b === null) return null;
    if (b === NOT_REGULAR) return { raw: null, m: { corrupt: 'unsafe kept state' } };
    return { raw: Buffer.from(b), m: parseManifest(b) };
  };
  /** @param {string | null} [corrupt] */
  const emptyK = (corrupt = null) => ({ files: new Map(), witness: null, previous: null, date: null, corrupt });
  const store = {
    kind: 'plain',
    side: S,
    objDir: OBJ,
    kept: KEPT,
    lock: LOCK,
    digest: (/** @type {string} */ _p, /** @type {Uint8Array} */ bytes) => sha256(bytes),
    objPath: (/** @type {string} */ _p, /** @type {string} */ h) => `${OBJ}/${h}`,
    objTmp: (/** @type {{ who: string, i: number }} */ L) => `${OBJ}/tmp.${L.who}.${L.i}`,
    isObject: (/** @type {{ exists: (p: string) => boolean }} */ fs, /** @type {string} */ _p, /** @type {Uint8Array} */ bytes) => fs.exists(`${OBJ}/${sha256(bytes)}`),
    // Each object is a file of its own: a placing reads it when it places its path, and no path has attributes.
    readAhead: () => {},
    readAttributesOf: () => {},
    // An object is checked against its digest: bytes that are not those it is named by are no agreed bytes.
    readObject: (/** @type {{ read: (p: string) => Buffer | null | typeof NOT_REGULAR }} */ fs, /** @type {string} */ _p, /** @type {string} */ h) => {
      const b = fs.read(`${OBJ}/${h}`);
      return b === null || b === NOT_REGULAR || sha256(b) !== h ? null : b;
    },
    pointerId: (/** @type {{ read: (p: string) => Buffer | null | typeof NOT_REGULAR }} */ fs) => {
      const b = fs.read(KEPT);
      if (b === null) return 'none';
      return b === NOT_REGULAR ? NOT_REGULAR : sha256(b);
    },
    /** The pointer and the witness of the agreement it names, in one read. @param {{ read: (p: string) => Buffer | null | typeof NOT_REGULAR }} fs */
    pointerOf: (fs) => {
      const b = fs.read(KEPT);
      if (b === null) return { id: 'none', witness: null };
      if (b === NOT_REGULAR) return { id: NOT_REGULAR, witness: null };
      const m = parseManifest(b);
      return { id: sha256(b), witness: m.corrupt ? null : m.witness };
    },
    headSteps: (/** @type {string} */ a, /** @type {string} */ next) => ({
      [a](/** @type {any} */ L, /** @type {any} */ fs) {
        const r = readManifestAt(fs, KEPT);
        if (r === null) {
          L.headId = 'none';
          L.K = null;
          L.Kraw = null;
        } else {
          L.headId = r.raw === null ? NOT_REGULAR : sha256(r.raw);
          L.Kraw = r.raw;
          // An unreadable agreed state is compared as an empty one; the keep of its print replaces it.
          L.K = r.m.corrupt ? emptyK(r.m.corrupt) : { ...r.m, corrupt: null };
        }
        return next;
      },
    }),
    prevSteps: (/** @type {string} */ a, /** @type {string} */ next) => ({
      [a](/** @type {any} */ L, /** @type {any} */ fs) {
        if (!L.K.previous) {
          L.prev = emptyK();
          return next;
        }
        const r = readManifestAt(fs, `${OBJ}/${L.K.previous}`);
        // A previous manifest that cannot be read leaves every old digest unknown: each path then reads as
        // `changed during keep`, loud, and nothing is placed over bytes nobody can name.
        L.prev = r && !r.m.corrupt && sha256(r.raw) === L.K.previous ? r.m : { ...emptyK('previous manifest missing'), unknown: true };
        return next;
      },
    }),
    applyNamed: (L) => ({ files: applyNamedFiles(L.K ? L.K.files : new Map(), L.P), witness: L.w, previous: L.headId === 'none' ? null : L.headId, date: now() }),
    // The copy of the manifest in force goes to the objects with the new texts, before the intent file.
    beforeObjects: () => 'mObj',
    commitSteps: (a, next, abort, abortWith) => {
      const badWrite = (/** @type {any} */ r) => typeof r === 'string' && r !== 'ok';
      const badSync = (/** @type {any} */ r) => typeof r === 'string' && r !== 'ok' && r !== 'unsupported';
      const unlock = (/** @type {any} */ L, /** @type {any} */ fs) => (fs.unlinkIfIdentity ? fs.unlinkIfIdentity(LOCK, L.lockId, L.newId) : fs.unlink(LOCK));
      return {
        mObj(L, fs) {
          L.i = 0;
          return L.Kraw !== null && !fs.exists(`${OBJ}/${L.headId}`) ? 'mObjWrite' : 'obj';
        },
        mObjWrite(L, fs) {
          const r = fs.write(`${OBJ}/tmp.${L.who}.m`, L.Kraw);
          return badWrite(r) ? abortWith(L, `${OBJ}/tmp.${L.who}.m`, 'not written', `${OBJ}/${L.headId}`, r) : 'mObjSync';
        },
        mObjSync(L, fs) {
          const r = fs.fsync(`${OBJ}/tmp.${L.who}.m`);
          return badSync(r) ? abortWith(L, `${OBJ}/tmp.${L.who}.m`, 'not written', `${OBJ}/${L.headId}`, r) : 'mObjRen';
        },
        // A copy refused leaves the agreement it would replace with no way back: nothing is agreed.
        mObjRen(L, fs) {
          const r = fs.renameWait(`${OBJ}/tmp.${L.who}.m`, `${OBJ}/${L.headId}`, L);
          if (r !== 'ok') return abortWith(L, `${OBJ}/tmp.${L.who}.m`, 'not written', `${OBJ}/${L.headId}`, r);
          return 'mObjVerify';
        },
        // X211: re-read written manifest object on a fresh descriptor before continuing.
        mObjVerify(L, fs) {
          if (store.readObject(fs, '', L.headId) === null) return abort(L, 'not written', `${OBJ}/${L.headId}`, 'EIO');
          L.i = 0;
          return 'obj';
        },
        // X218: write the upcoming manifest itself as an immutable object before moving `kept`.
        [a](L, fs) {
          L.newK = store.applyNamed(L);
          L.newRaw = serializeManifest(L.newK);
          L.newId = sha256(L.newRaw);
          L.lockTmp = `${S}/kept.lock.tmp.${L.who}`;
          return fs.exists(`${OBJ}/${L.newId}`) ? 'cLockWrite' : 'cNewMWrite';
        },
        cNewMWrite(L, fs) {
          const r = fs.write(`${OBJ}/tmp.${L.who}.nm`, L.newRaw);
          return badWrite(r) ? abortWith(L, `${OBJ}/tmp.${L.who}.nm`, 'not written', `${OBJ}/${L.newId}`, r) : 'cNewMSync';
        },
        cNewMSync(L, fs) {
          const r = fs.fsync(`${OBJ}/tmp.${L.who}.nm`);
          return badSync(r) ? abortWith(L, `${OBJ}/tmp.${L.who}.nm`, 'not written', `${OBJ}/${L.newId}`, r) : 'cNewMRen';
        },
        cNewMRen(L, fs) {
          const r = fs.renameWait(`${OBJ}/tmp.${L.who}.nm`, `${OBJ}/${L.newId}`, L);
          return r !== 'ok' ? abortWith(L, `${OBJ}/tmp.${L.who}.nm`, 'not written', `${OBJ}/${L.newId}`, r) : 'cNewMVerify';
        },
        // X211: re-read upcoming manifest object on a fresh descriptor before moving `kept`.
        cNewMVerify(L, fs) {
          return store.readObject(fs, '', L.newId) === null ? abort(L, 'not written', `${OBJ}/${L.newId}`, 'EIO') : 'cNewMDirSync';
        },
        cNewMDirSync(L, fs) {
          const r = fs.fsync(OBJ);
          return badSync(r) ? abort(L, 'not written', OBJ, r) : 'cLockWrite';
        },
        // X213: `kept.lock` is born whole in one atomic `link(tmp, kept.lock)` after `tmp` is flushed.
        cLockWrite(L, fs) {
          const r = fs.write(L.lockTmp, L.newRaw);
          return badWrite(r) ? abortWith(L, L.lockTmp, 'not written', LOCK, r) : 'cLockSync';
        },
        cLockSync(L, fs) {
          const r = fs.fsync(L.lockTmp);
          return badSync(r) ? abortWith(L, L.lockTmp, 'not written', LOCK, r) : 'cLockLink';
        },
        cLockLink(L, fs) {
          const r = fs.link(L.lockTmp, LOCK);
          if (r === 'ok') return 'cLockDropTmp';
          if (r === 'EEXIST' && fs.wait(L, 'lock')) return 'cLockLink';
          return abortWith(L, L.lockTmp, r === 'EEXIST' ? 'busy' : 'not written', LOCK, r);
        },
        cLockDropTmp(L, fs) {
          fs.unlink(L.lockTmp);
          return 'cLockId';
        },
        cLockId(L, fs) {
          L.lockId = fs.identity ? fs.identity(LOCK) : null;
          return 'cCompare';
        },
        cCompare(L, fs) {
          return store.pointerId(fs) === L.headId ? 'cRename' : 'cUnlock';
        },
        cUnlock(L, fs) {
          unlock(L, fs);
          return abort(L, 'changed since shown', 'agreed state');
        },
        cRename(L, fs) {
          const r = fs.renameWait(LOCK, KEPT, L);
          if (r === 'ok') {
            L.agreed = true;
            return 'cDirSync';
          }
          L.renameFault = r;
          return 'cRenameCheck';
        },
        // X201/X211: on an ambiguous rename error, re-read pointer before concluding pre-agreement refusal.
        cRenameCheck(L, fs) {
          if (store.pointerId(fs) === L.newId) {
            L.agreed = true;
            L.durabilityUnconfirmed = true;
            return 'cDirSync';
          }
          return 'cUnlockNotWritten';
        },
        cUnlockNotWritten(L, fs) {
          unlock(L, fs);
          return abort(L, 'not written', KEPT, L.renameFault);
        },
        cDirSync(L, fs) {
          const r = fs.fsync(S);
          if (badSync(r)) L.durabilityUnconfirmed = true;
          return next;
        },
      };
    },
    record: (L) => ({ binding: 'plain', manifest: L.newId }),
    now,
  };
  return store;
}
