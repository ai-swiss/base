// The edit `convert`: a way of working or a know-how written as a heading of a face becomes a skill folder, or a
// skill folder that holds nothing but its skill file becomes a heading again. Nothing of its text is lost: the
// fields that a header cannot hold stay lines below the title, and the header keys come back as `Meta:` lines.

import { RefusalError } from '../../../core/envelope.mjs';
import { formatHeaderValue, parseHeaderBounds, RESERVED_HEADER_KEYS } from '../../../core/header.mjs';
import { headingTitle } from '../../../core/m/program.mjs';
import { facePath, isSkillFile } from '../../../core/paths.mjs';
import { thingsBefore } from '../before.mjs';
import { note, refuse, refuseNames } from '../change.mjs';
import { joinLinesToBuf } from '../lines.mjs';
import { lastSegment } from '../paths.mjs';

function validate(ed, c) {
  const { before, files, plan } = c;
  const [addr, target] = ed.args;
  const res = before.resolve(addr, false);
  if (!res) refuseNames(ed, addr);
  if (target !== 'skill' && target !== 'heading') refuse(ed, 'other kind');
  if (res.kind !== 'object' || res.obj.kind !== 'way') refuse(ed, 'other kind');
  const isSkill = isSkillFile(res.obj.file);
  if (isSkill === (target === 'skill')) refuse(ed, 'other kind');
  if (before.isInsideMounted(addr, false)) note(c, ed, 'inside a package');
  if (target === 'skill') {
    const hasConflict = [...files.keys()].some((p) => p === addr || p.startsWith(addr + '/'));
    if (hasConflict && !plan.isVacated(addr)) note(c, ed, 'target exists', addr);
    if ((before.facts.metasByAddr.get(addr) || []).some((m) => RESERVED_HEADER_KEYS.has(m.key) || m.key.startsWith('base-'))) note(c, ed, 'other kind');
  } else {
    // A heading holds no tool and no file: whatever the skill folder holds besides its skill file must leave in the same change.
    const skillFile = `${addr}/SKILL.md`;
    const toolStays = [...before.facts.objects.values()].some((o) => o.kind === 'tool' && o.address.startsWith(addr + '#') && !plan.isVacated(o.address));
    const fileStays = [...files.keys()].some((p) => p.startsWith(addr + '/') && p !== skillFile && !plan.isVacated(p));
    if (toolStays || fileStays) note(c, ed, 'tools remain');
  }
  plan.record(ed, addr, res.file);
}

/** The header of the skill file of a heading: its name, its description (`Use when:`, else the title), its `Meta:` lines. */
function skillHeaderOf(ed, addr, obj, title, facts) {
  // A way of working that carries the mark keeps its `Use when: (followed only)` line in the field block of the skill
  // file, where the mark stands (format 3.6); its header describes it by its title.
  const useWhenField = (facts.fieldsByAddr.get(addr) || []).find((f) => f.token === 'Use when');
  const descVal = useWhenField && !facts.notOffered.has(addr) ? useWhenField.value : title;
  const descHv = formatHeaderValue(descVal);
  if (descHv === null) throw new RefusalError('R05', 'other kind', String(ed.lineNo));

  const headerLines = ['---', `name: ${lastSegment(addr)}`, `description: ${descHv}`];
  const metaLines = (facts.metasByAddr.get(addr) || []).slice().sort((a, b) => a.line - b.line);
  for (const m of metaLines) {
    const hv = formatHeaderValue(m.value);
    if (hv === null) throw new RefusalError('R05', 'other kind', String(ed.lineNo));
    headerLines.push(`${m.key}: ${hv}`);
  }
  headerLines.push('---');
  return headerLines;
}

function headingToSkill(ed, c) {
  const { editor } = c;
  const { facts } = c.before;
  const [addr] = ed.args;
  const obj = facts.objects.get(addr);
  // The address is read in the state before; another edit of the change may have moved the part.
  const addrNow = c.addressMap.get(addr) || addr;
  const skillFile = `${addrNow}/SKILL.md`;
  const first = editor.placeNow(obj.file, obj.first);
  const last = editor.placeNow(obj.file, obj.last);
  const origLines = editor.linesNow(first.path).lines.slice(first.index, last.index + 1);
  const carried = (i) => editor.carry(first.path, first.index + i, skillFile);
  // A thing written as a heading has its title in its heading line, the first of its lines; the facts hold no
  // `title` field for it.
  const title = headingTitle(origLines[0]);
  if (title === null) throw new Error(`convert: line ${obj.first} of ${obj.file} is no heading, though it starts ${addr}`);
  const headerLines = skillHeaderOf(ed, addr, obj, title, facts);

  // The field lines directly below the heading: `Use when:` and `Meta:` went to the header, the others stay below the title.
  let bodyStart = 1;
  const keptFields = [];
  for (let i = 1; i < origLines.length; i++) {
    if (origLines[i].trim() === '') {
      bodyStart = i + 1;
      break;
    }
    if ((/^Use when:/i.test(origLines[i]) && !facts.notOffered.has(addr)) || /^Meta:/i.test(origLines[i])) continue;
    keptFields.push(i);
    bodyStart = i + 1;
  }
  const bodyLines = origLines.slice(bodyStart);
  const skillLines = [...headerLines, `# ${title}`, ...keptFields.map((i) => origLines[i]), '', ...bodyLines];
  const was = [...headerLines.map(() => []), carried(0), ...keptFields.map(carried), [], ...bodyLines.map((_, i) => carried(bodyStart + i))];
  editor.writeWhole(skillFile, joinLinesToBuf(skillLines), was);
  editor.dropLinesNow(first.path, first.index + 1, last.index + 1);
  c.newTargetKind.set(addrNow, 'skill');
}

function skillToHeading(ed, c) {
  const { files, editor } = c;
  const { facts } = c.before;
  const [addr] = ed.args;
  const obj = facts.objects.get(addr);
  const skillFile = editor.pathOf(obj.file);
  if (skillFile === null) throw new Error(`convert: line ${ed.lineNo} reads ${obj.file}, which the change no longer holds`);
  const faceFile = facePath(c.addressMap.get(obj.part) || obj.part);
  const lines = editor.linesNow(skillFile).lines;
  const bounds = parseHeaderBounds(lines);
  const titleField = (facts.fieldsByAddr.get(addr) || []).find((f) => f.token === 'title');
  const title = titleField ? titleField.value : lastSegment(addr);
  const desc = obj.description || '';

  // Below the header: blank lines, the title, the field lines up to the first blank line, then the text.
  let idx = bounds ? bounds.end + 1 : 0;
  while (idx < lines.length && lines[idx].trim() === '') idx++;
  if (idx < lines.length && /^#\s+/.test(lines[idx])) idx++;
  const kept = []; // the indexes of the lines of the skill file that the heading keeps
  while (idx < lines.length && lines[idx].trim() !== '') kept.push(idx++);
  const fieldCount = kept.length;
  while (idx < lines.length && lines[idx].trim() === '') idx++;
  const bodyFrom = idx;
  while (idx < lines.length) kept.push(idx++);
  const carried = kept.map((i) => editor.carry(skillFile, i, faceFile));

  const headingLines = [`### ${title}`];
  if (desc !== '') {
    headingLines.push(`Use when: ${desc}`);
  }
  const was = headingLines.map(() => []);
  headingLines.push(...kept.slice(0, fieldCount).map((i) => lines[i]));
  was.push(...carried.slice(0, fieldCount));
  const headerMetas = (facts.metasByAddr.get(addr) || [])
    .filter((m) => bounds && m.line > 1 && m.line <= bounds.end)
    .sort((a, b) => a.line - b.line);
  for (const m of headerMetas) {
    const cleanKey = m.key.startsWith('metadata.') ? m.key.slice('metadata.'.length) : m.key;
    headingLines.push(`Meta: ${cleanKey}: ${m.value}`);
    was.push([]);
  }
  if (bodyFrom < lines.length) {
    headingLines.push('', ...kept.slice(fieldCount).map((i) => lines[i]));
    was.push([], ...carried.slice(fieldCount));
  }

  files.delete(skillFile);
  const secHeading = obj.kind === 'way' ? '## Ways of working' : '## Know-how';
  // The heading goes where a new thing of its kind is added: below the last of its kind in that face.
  editor.addLinesToFace(faceFile, secHeading, obj.kind, headingLines, thingsBefore(c.before, obj.kind), was);
  c.newTargetKind.set(c.addressMap.get(addr) || addr, 'heading-way');
}

function execute(eds, c) {
  for (const ed of eds) {
    if (ed.args[1] === 'skill') headingToSkill(ed, c);
    else skillToHeading(ed, c);
  }
}

export const convert = { worksOnInvalidState: () => false, places: (args) => [args[0]], validate, execute };
