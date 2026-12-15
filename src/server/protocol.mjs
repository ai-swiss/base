// The revisions of the tool protocol the server speaks, read from data/protocols.tsv, and the rules that pick the
// era of one message. Two eras: a legacy revision opens with `initialize` and the server answers in the revision it
// settles there; a modern revision has no opening, every request carries its revision and the client's capabilities
// in `params._meta`, and `server/discover` answers what `initialize` answered (program §4.1, The revisions).

import { getData } from '../core/data.mjs';
import { cmpBytes } from '../core/order.mjs';

/** The keys of `params._meta` that a request of a modern revision carries. */
const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
export const META_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities';
export const META_SERVER_INFO = 'io.modelcontextprotocol/serverInfo';

const COLUMNS = ['revision', 'era', 'opening', 'instructions', 'since', 'withdrawn-in'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @typedef {{ revision: string, era: 'legacy' | 'modern', opening: string, instructions: string }} Revision
 */

/**
 * The rows of data/protocols.tsv that are not withdrawn. A file of another form is a defect of the release, said
 * with the line and the command that rebuilds the data, never served half read.
 * @returns {Revision[]}
 */
export function protocolRevisions() {
  const [head = '', ...lines] = getData('protocols.tsv').split('\n').filter((/** @type {string} */ l) => l !== '');
  if (head !== COLUMNS.join('\t')) throw new Error(`data/protocols.tsv: the header is not "${COLUMNS.join(' ')}"; restore the file of the release`);
  /** @type {Revision[]} */
  const rows = [];
  lines.forEach((/** @type {string} */ line, /** @type {number} */ i) => {
    const cells = line.split('\t');
    const [revision, era, opening, instructions, , withdrawn] = cells;
    const legacyOk = era === 'legacy' && opening === 'initialize' && instructions === 'initialize';
    const modernOk = era === 'modern' && opening === 'none' && instructions === 'server/discover';
    if (cells.length !== COLUMNS.length || !DATE.test(revision) || !(legacyOk || modernOk)) {
      throw new Error(`data/protocols.tsv line ${i + 2}: "${line}" is no row of the form revision, era, opening, instructions, since, withdrawn-in; restore the file of the release`);
    }
    if (withdrawn === '') rows.push({ revision, era: /** @type {'legacy' | 'modern'} */ (era), opening, instructions });
  });
  rows.sort((a, b) => cmpBytes(a.revision, b.revision));
  if (!rows.some((r) => r.era === 'legacy') || !rows.some((r) => r.era === 'modern')) {
    throw new Error('data/protocols.tsv holds no legacy or no modern revision in force; restore the file of the release');
  }
  return rows;
}

/**
 * The revisions the server supports, newest first, as `supportedVersions` and the error -32022 list them.
 * @param {Revision[]} rows
 */
export function supportedVersions(rows) {
  return rows.map((r) => r.revision).reverse();
}

/**
 * The revision that `initialize` settles: the one the client asks for when it is a legacy row of the table, the only
 * revisions whose schema the server has; otherwise the highest legacy revision.
 * @param {Revision[]} rows @param {unknown} asked
 */
export function settleLegacyRevision(rows, asked) {
  const legacy = rows.filter((r) => r.era === 'legacy').map((r) => r.revision);
  return legacy.find((r) => r === asked) ?? legacy[legacy.length - 1];
}

/**
 * The revision a modern request names in its `_meta`, or null when it names none (a legacy request).
 * @param {any} params
 * @returns {unknown}
 */
export function modernRevisionAsked(params) {
  const meta = params && typeof params === 'object' && !Array.isArray(params) ? params._meta : undefined;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta) || !(META_VERSION in meta)) return null;
  return meta[META_VERSION];
}
