// The edit `set`: one token of a thing gets its values. `title` rewrites a heading; `description` and the `meta.`
// tokens of a skill folder or of an information file write a key of the header; every other token writes the field
// lines directly below the heading of the thing.

import { RefusalError } from '../../../core/envelope.mjs';
import { formatHeaderValue, META_KEY_RE, parseHeaderBounds, RESERVED_HEADER_KEYS, setHeaderKey } from '../../../core/header.mjs';
import { key as baseKey, slug } from '../../../core/m/program.mjs';
import { facePath, isSkillFile } from '../../../core/paths.mjs';
import { note, refuse, refuseNames } from '../change.mjs';
import { addressWithSlug } from '../paths.mjs';

/** The fields that a passage or a table of an information file may carry. */
const INFO_FIELD_KEYS = new Set(['due', 'table', 'ranges', 'decides', 'record', 'meta']);
const INFO_FIELD_RE = /^(Table|Ranges|Decides|Due|Record|Meta):[ \t]/;

const isSkillThing = (res) => res.kind === 'object' && isSkillFile(res.obj.file);
const isInformationFile = (res) => (res.kind === 'object' && res.obj.kind === 'information') || res.kind === 'file';
const hasTitleField = (facts, addr) => (facts.fieldsByAddr.get(addr) || []).some((f) => f.token === 'title');

function validate(ed, c) {
  const { before } = c;
  const [addr, token, ...vals] = ed.args;
  const res = before.resolve(addr, false);
  if (!res) refuseNames(ed, addr);
  // A folder that is no part has no heading and no header to write in.
  if (res.kind === 'folder') refuse(ed, 'other kind');
  if (before.isInsideMounted(addr, false)) note(c, ed, 'inside a package');
  const tokenKey = token.startsWith('meta.') ? token.toLowerCase() : baseKey(token);
  checkToken(ed, before, res, addr, token, vals);
  c.plan.record(ed, addr, res.file || addr, { tokenKey });
}

/** The token and the values of a `set` fit what the address names; otherwise the edit is refused as `kind`. */
function checkToken(ed, before, res, addr, token, vals) {
  const isSkill = isSkillThing(res);
  const isInfoFile = isInformationFile(res);
  const oneHeaderValueAtMost = () => {
    if (vals.length > 1) refuse(ed, 'other kind');
    if (vals.length === 1 && formatHeaderValue(vals[0]) === null) refuse(ed, 'other kind');
  };

  if (token === 'title') {
    if (vals.length !== 1) refuse(ed, 'other kind');
    if (isInfoFile) refuse(ed, 'other kind');
    if (isSkill && !hasTitleField(before.facts, addr)) refuse(ed, 'other kind');
  } else if (token === 'description') {
    if (!isSkill) refuse(ed, 'other kind');
    if (vals.length !== 1 || vals[0] === '' || vals[0].includes('\n') || vals[0].includes('\r')) refuse(ed, 'other kind');
  } else if (token.startsWith('meta.metadata.')) {
    if (!isSkill) refuse(ed, 'other kind');
    const mk = token.slice('meta.metadata.'.length);
    if (!META_KEY_RE.test(mk) || mk.startsWith('base-')) refuse(ed, 'other kind');
    oneHeaderValueAtMost();
  } else if (token.startsWith('meta.')) {
    const mk = token.slice('meta.'.length);
    if (!META_KEY_RE.test(mk) || RESERVED_HEADER_KEYS.has(mk) || mk.startsWith('base-')) refuse(ed, 'other kind');
    if (isInfoFile && !res.file.endsWith('.md')) refuse(ed, 'other kind');
    if (isSkill || isInfoFile) oneHeaderValueAtMost();
  } else {
    if (isInfoFile) refuse(ed, 'other kind');
    if (isSkill && !hasTitleField(before.facts, addr)) refuse(ed, 'other kind');
    if (res.kind === 'object' && res.obj.file.endsWith('.md') && !res.obj.file.endsWith('AGENTS.md') && !isSkill) {
      if (!INFO_FIELD_KEYS.has(baseKey(token))) refuse(ed, 'other kind');
    }
  }
}

/** The file of the state before that holds the thing: the face of a part, the file of anything else. */
const fileBeforeOf = (res, addr) => (res.kind === 'part' ? facePath(addr) : res.file);

/**
 * Write a token that lives in the header of a file, and say whether the token was one: `description` and
 * `meta.metadata.<key>` of a skill, `meta.<key>` of a skill or of an information file.
 */
function setInHeader(ed, fileBefore, isSkill, isInfoFile, c) {
  const { editor } = c;
  const [, token, ...vals] = ed.args;
  const inHeader = (token === 'description' && isSkill) || (token.startsWith('meta.metadata.') && isSkill) ||
    (token.startsWith('meta.') && (isSkill || isInfoFile));
  if (!inHeader) return false;
  // The file where it stands now: the change may have moved it, with its folder or alone. One that is not there
  // is a defect, never an edit left out of the change in silence.
  const filePath = editor.pathOf(fileBefore);
  if (filePath === null) throw new Error(`set: line ${ed.lineNo} writes in ${fileBefore}, which the change no longer holds`);
  const lines = editor.linesNow(filePath).lines;
  let next;
  if (token === 'description' && isSkill) {
    next = setHeaderKey(lines, 'description', vals[0]);
  } else if (token.startsWith('meta.metadata.') && isSkill) {
    next = setHeaderKey(lines, token.slice('meta.metadata.'.length), vals.length ? vals[0] : null, { underMetadata: true });
  } else if (token.startsWith('meta.') && (isSkill || isInfoFile)) {
    const mk = token.slice('meta.'.length);
    next = setHeaderKey(lines, mk, vals.length ? vals[0] : null, { createHeader: isInfoFile });
    if (next && isSkill) {
      // The key is now in the header: a `Meta:` line of the same key below the title would say it twice.
      const bounds = parseHeaderBounds(next);
      const startScan = bounds ? bounds.end + 1 : 0;
      next = next.filter((l, idx) => idx < startScan || !new RegExp(`^Meta:\\s*${mk}:`, 'i').test(l));
    }
  }
  if (!next) throw new RefusalError('R05', 'other kind', String(ed.lineNo));
  editor.putLinesNow(filePath, next);
  return true;
}

/** Rewrite the heading line; the address of a thing written as a heading follows its new slug. */
function setTitle(ed, filePath, headingLineNo, followsSlug, c) {
  const [addr, , title] = ed.args;
  const curLine = c.editor.linesNow(filePath).lines[headingLineNo - 1] || '# ';
  const m = /^(#{1,6}[ \t]+)/.exec(curLine);
  const prefix = m ? m[1] : '# ';
  c.editor.setLineNow(filePath, headingLineNo - 1, prefix + title);
  if (followsSlug) {
    // The address the thing has now: another edit of the change may have moved it.
    const newAddr = addressWithSlug(c.addressMap.get(addr) || addr, slug(title));
    if (newAddr !== null) c.addressMap.set(addr, newAddr);
  }
}

/**
 * Write the field lines of a token in the block of field lines directly below a heading: the new lines take the
 * place of the first line of that token, the other lines of that token go, and a token that is not there is added
 * at the end of the block. No value takes the token away.
 */
function setFieldLines(ed, filePath, headingLineNo, c) {
  const [, token, ...vals] = ed.args;
  const fp = c.editor.linesNow(filePath);
  // In an information file only the lines of a known field belong to the block: any other line is text.
  const isInfoTargetFile = !(
    filePath === 'AGENTS.md' ||
    filePath.endsWith('/AGENTS.md') ||
    filePath === 'SKILL.md' ||
    filePath.endsWith('/SKILL.md')
  );
  const fieldStart = headingLineNo; // the index of the line below the heading
  let fieldEnd = fieldStart;
  while (
    fieldEnd < fp.lines.length &&
    fp.lines[fieldEnd].trim() !== '' &&
    !fp.lines[fieldEnd].startsWith('#') &&
    (!isInfoTargetFile || INFO_FIELD_RE.test(fp.lines[fieldEnd]))
  ) {
    fieldEnd++;
  }
  const isMetaField = token.startsWith('meta.');
  const targetMetaKey = isMetaField ? token.slice(5) : null;
  const targetTokKey = baseKey(token);

  const matchLine = (line) => {
    if (isMetaField) {
      const m = /^Meta:\s*([a-z][a-z0-9-]*):/i.exec(line);
      return m && m[1].toLowerCase() === targetMetaKey;
    }
    const colon = line.indexOf(':');
    const dot = line.endsWith('.') ? line.length - 1 : -1;
    const tok = colon !== -1 ? line.slice(0, colon) : (dot !== -1 ? line.slice(0, dot) : '');
    return baseKey(tok) === targetTokKey;
  };

  const newFieldLines = vals.map((v) => {
    if (isMetaField) return `Meta: ${targetMetaKey}: ${v}`;
    return v === '' ? `${token}.` : `${token}: ${v}`;
  });

  let firstMatchIdx = -1;
  const rebuiltBlock = [];
  const rebuiltWas = []; // a field line that stays keeps what it stands for
  for (let i = fieldStart; i < fieldEnd; i++) {
    if (matchLine(fp.lines[i])) {
      if (firstMatchIdx === -1) {
        firstMatchIdx = rebuiltBlock.length;
        rebuiltBlock.push(...newFieldLines);
        rebuiltWas.push(...newFieldLines.map(() => []));
      }
    } else {
      rebuiltBlock.push(fp.lines[i]);
      rebuiltWas.push(fp.was[i]);
    }
  }
  if (firstMatchIdx === -1 && newFieldLines.length > 0) {
    rebuiltBlock.push(...newFieldLines);
    rebuiltWas.push(...newFieldLines.map(() => []));
  }
  c.editor.spliceLines(filePath, fieldStart, fieldEnd - fieldStart, rebuiltBlock, rebuiltWas);
}

function execute(eds, c) {
  const { before, editor } = c;
  for (const ed of eds) {
    const [addr, token] = ed.args;
    const res = before.resolve(addr, false);
    const fileBefore = fileBeforeOf(res, addr);
    const isSkill = isSkillThing(res);
    if (setInHeader(ed, fileBefore, isSkill, isInformationFile(res), c)) continue;

    // Where the heading stands now: an earlier edit of the change may have added or removed lines above it, moved
    // its file, or carried it into another file.
    const titleField = (before.facts.fieldsByAddr.get(addr) || []).find((f) => f.token === 'title');
    const heading = editor.placeNow(fileBefore, res.kind === 'part' || isSkill
      ? (titleField ? titleField.line : 1)
      : res.obj.first);
    if (token === 'title') setTitle(ed, heading.path, heading.index + 1, res.kind === 'object' && !isSkill, c);
    else setFieldLines(ed, heading.path, heading.index + 1, c);
  }
}

export const set = { worksOnInvalidState: () => false, places: (args) => [args[0]], validate, execute };
