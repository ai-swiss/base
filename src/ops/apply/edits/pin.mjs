// The edit `pin`: the `Mounts:` line of a package takes the digest that its files have now. The line stands in the
// head of a face above the package; when no face has one, it is added to the nearest.

import { RefusalError } from '../../../core/envelope.mjs';
import { digestOfFileList, sha256Hex } from '../../../core/hash.mjs';
import { isView, faceHead, mountLine } from '../../../core/m/program.mjs';
import { cmpBytes } from '../../../core/order.mjs';
import { facePath } from '../../../core/paths.mjs';
import { note, refuse, refuseNames } from '../change.mjs';
import { joinLinesToBuf, spliceFileLines, splitFileToLines } from '../lines.mjs';
import { isDotOrEscape, parentDir } from '../paths.mjs';

/** The nearest face at or above the folder that holds a path, the face of the root if none is there. */
function nearestFaceAbove(files, p) {
  let cur = parentDir(p);
  while (true) {
    const cf = facePath(cur);
    if (files.has(cf)) return cf;
    if (cur === '.') return 'AGENTS.md';
    cur = parentDir(cur);
  }
}

function validate(ed, c) {
  const { before, files } = c;
  const [pkgPath] = ed.args;
  if (isDotOrEscape(pkgPath)) note(c, ed, 'dot name', pkgPath);
  const faceFile = `${pkgPath}/AGENTS.md`;
  if (!files.has(faceFile) || before.isIgnored(faceFile)) {
    // A folder that holds files and no face is no package (`kind`); a path that holds nothing names nothing.
    let hasAny = false;
    for (const p of files.keys()) if (p.startsWith(pkgPath + '/')) { hasAny = true; break; }
    if (hasAny) refuse(ed, 'other kind');
    refuseNames(ed, pkgPath);
  }
  c.plan.record(ed, pkgPath, nearestFaceAbove(files, pkgPath));
}

/** Whether a file is of the class `view`: a `.md` file that is no reserved name and starts with the mark of a view. */
const isViewFile = (path, buf) => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return name.endsWith('.md') && !['AGENTS.md', 'SKILL.md', 'examples.md'].includes(name) && isView(buf);
};

/** The digest of a package as M computes that of a part, from the files of the change. */
function packageDigest(files, pkgPath) {
  const prefix = pkgPath + '/';
  const entries = [];
  // The digest of the part as the reader computes it (format 3.6): every file of the package that is no view.
  for (const [p, buf] of files) {
    if (p.startsWith(prefix) && !isViewFile(p, buf)) entries.push([p.slice(prefix.length), sha256Hex(buf)]);
  }
  entries.sort((a, b) => cmpBytes(a[0], b[0]));
  return digestOfFileList(entries);
}

/** The faces above a package, nearest first, as `{ dir, facePath }` with `dir` empty for the root. */
function facesAbove(files, pkgPath) {
  const candidates = [];
  let cur = pkgPath.includes('/') ? pkgPath.slice(0, pkgPath.lastIndexOf('/')) : '';
  while (true) {
    const fPath = cur === '' ? 'AGENTS.md' : `${cur}/AGENTS.md`;
    if (files.has(fPath)) candidates.push({ dir: cur, facePath: fPath });
    if (cur === '') break;
    cur = cur.includes('/') ? cur.slice(0, cur.lastIndexOf('/')) : '';
  }
  return candidates;
}

/** Write the `Mounts:` line of one package and return its row for the result: package, digest, digest before. */
function pinPackage(lineNo, pkgPath, c) {
  const { files } = c;
  const newDigest = packageDigest(files, pkgPath);
  const candidates = facesAbove(files, pkgPath);
  if (candidates.length === 0) throw new RefusalError('R05', 'no container', String(lineNo));
  const relTo = (dir) => (dir === '' ? pkgPath : pkgPath.slice(dir.length + 1));

  // The line that mounts the package, in the head of the nearest face that has one, in whatever language it is
  // written: only its pin changes. M's readHead reads every head (leading comments and blank lines included).
  for (const cand of candidates) {
    const fp = splitFileToLines(files.get(cand.facePath));
    for (const f of faceHead(fp.lines, cand.dir === '').fields) {
      const i = f.index;
      const mount = mountLine(fp.lines[i], cand.dir);
      if (mount !== null && mount.folder === pkgPath) {
        fp.lines[i] = `${fp.lines[i].slice(0, mount.at)}${mount.text} ${newDigest}`;
        files.set(cand.facePath, joinLinesToBuf(fp.lines, fp.crlf, fp));
        return [pkgPath, newDigest, mount.pin];
      }
    }
  }
  // No face mounts it yet: the line goes at the end of the head field block of the nearest face (or under its title).
  const nearest = candidates[0];
  const fp = splitFileToLines(files.get(nearest.facePath));
  const head = faceHead(fp.lines, nearest.dir === '');
  let insertIdx = head.titleIndex >= 0 ? head.titleIndex + 1 : 0;
  if (head.fields.length > 0) insertIdx = head.blockNext;
  spliceFileLines(fp, insertIdx, 0, [`Mounts: ${relTo(nearest.dir)} ${newDigest}`]);
  files.set(nearest.facePath, joinLinesToBuf(fp.lines, fp.crlf, fp));
  return [pkgPath, newDigest, null];
}

// A package fetched by the change is pinned too. The deepest package comes first: the digest of a package that
// holds another counts the `Mounts:` line written inside it.
function execute(eds, c) {
  const wanted = [...eds.map((e) => ({ lineNo: e.lineNo, pkgPath: e.args[0] })), ...c.pinsOfFetch];
  wanted.sort((a, b) => b.pkgPath.split('/').length - a.pkgPath.split('/').length);
  const seen = new Set();
  for (const { lineNo, pkgPath } of wanted) {
    if (seen.has(pkgPath)) continue;
    seen.add(pkgPath);
    c.pins.push(pinPackage(lineNo, pkgPath, c));
  }
  c.pins.sort((a, b) => cmpBytes(a[0], b[0]));
}

export const pin = { worksOnInvalidState: () => true, places: (args) => [args[0]], validate, execute };
