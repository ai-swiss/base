// The plan of a conversion (program §9.2), made before any file is carried: the tool sheets and the processes that
// require each, the home of each tool and of its script, and the new path of every file read, which the links made
// from code spans and from `may_use`, and the links rewritten, lead to.

import { basename, dirname } from 'node:path';
import { parseYamlHeader } from './header.mjs';
import {
  AGENT_MAP_RE, AGENT_RE, BELOW_AGENT_RE, COMPETENCE_RE, JOURNAL_RE, OLD_CONFIG_FILES, PROCESS_RE, ROUTE_TESTS,
  ROUTING_MAP, SCENARIOS_RE, TOOL_SHEET_RE,
} from './layout.mjs';
import { entrypointOf } from './tools.mjs';
import { said } from './sentences.mjs';
import { isOneName, normalizePosix, oneLine, Refusal } from './words.mjs';

/**
 * The plan, from the paths read in byte order. `src` gives the files read and their reading: `inputFiles`,
 * `readUtf8`, and `mapped(p)`, false for a generated file or a dot name, which take part in no mapping. The files are
 * read in this order: the tool sheets, the processes, then the entry files of the root.
 * @param {string[]} oldPaths @param {any} src
 */
export function planPaths(oldPaths, src) {
  const { mapped } = src;

  // The processes of each agent, to find a competence of the same name: the two cannot share a skill folder.
  const agentProcesses = new Map(); // agent -> Set(name)
  for (const p of oldPaths) {
    const m = PROCESS_RE.exec(p);
    if (m && mapped(p)) {
      if (!agentProcesses.has(m[1])) agentProcesses.set(m[1], new Set());
      agentProcesses.get(m[1]).add(m[2]);
    }
  }

  const { toolSheets, toolUsers, refusedToolSheets } = readToolSheets(oldPaths, src);
  const parsedCache = readProcesses(oldPaths, src, toolUsers);

  const { toolHomeBySheet, toolsBySkillFolder } = homesOf(toolSheets, toolUsers);
  const scriptToTarget = scriptsOf(toolsBySkillFolder, src);

  // The agents of the folder: a route test may name one of these and no other path.
  const agentFolders = new Set();
  for (const p of oldPaths) {
    const m = BELOW_AGENT_RE.exec(p);
    if (m && mapped(p)) agentFolders.add(m[1]);
  }

  const plan = {
    agentProcesses, agentFolders, toolSheets, refusedToolSheets, parsedCache, toolHomeBySheet, toolsBySkillFolder, scriptToTarget,
  };
  return { ...plan, ...linkTargets(oldPaths, src, plan), mapTargets: mapTargets(src, agentFolders) };
}

/**
 * The home of each tool: the skill folder of its one user, else a folder of its own. A tool with no script (no
 * `execution.entrypoint`) has no home: a tool of 2.0 runs a script, so the converter writes no tool section it would
 * have to leave without one, and asks (program §9.3, kind 6).
 * @param {Map<string, any>} toolSheets @param {Map<string, string[]>} toolUsers
 */
function homesOf(toolSheets, toolUsers) {
  /** @type {Map<string, { skillFolder: string, isOwnFolder: boolean, userCount: number } | null>} */
  const toolHomeBySheet = new Map();
  /** @type {Map<string, any[]>} */
  const toolsBySkillFolder = new Map();
  for (const [sheetPath, info] of toolSheets) {
    const users = toolUsers.get(`${info.agent}/${info.id}`) || [];
    if (!entrypointOf(info)) {
      toolHomeBySheet.set(sheetPath, null);
      continue;
    }
    const um = users.length === 1 ? PROCESS_RE.exec(users[0]) : null;
    const skillFolder = um ? `${um[1]}/${um[2]}` : `${info.agent}/${info.id}`;
    toolHomeBySheet.set(sheetPath, { skillFolder, isOwnFolder: !um, userCount: users.length });
    toolsBySkillFolder.set(skillFolder, [...(toolsBySkillFolder.get(skillFolder) ?? []), { ...info, sheetPath }]);
  }
  return { toolHomeBySheet, toolsBySkillFolder };
}

/**
 * Where the script of each tool goes, and the value of its `Script:` line: beside the skill file under its own name;
 * where two tools of one skill folder have scripts of the same name, each of the two in a folder named by the `id` of
 * its sheet, so that neither replaces the other. Sets `script` on each tool of `toolsBySkillFolder`.
 * @param {Map<string, any[]>} toolsBySkillFolder @param {{ inputFiles: Map<string, Buffer>, mapped: (p: string) => boolean }} src
 * @returns {Map<string, string>} old script path -> new script path
 */
function scriptsOf(toolsBySkillFolder, { inputFiles, mapped }) {
  const scriptToTarget = new Map();
  for (const [skillFolder, tools] of toolsBySkillFolder) {
    const count = new Map();
    for (const t of tools) count.set(basename(entrypointOf(t)), (count.get(basename(entrypointOf(t))) ?? 0) + 1);
    for (const t of tools) {
      const name = basename(entrypointOf(t));
      t.script = count.get(name) > 1 ? `${t.id}/${name}` : name;
      const oldScript = normalizePosix(`${dirname(t.sheetPath)}/${entrypointOf(t)}`);
      if (inputFiles.has(oldScript) && mapped(oldScript)) scriptToTarget.set(oldScript, `${skillFolder}/${t.script}`);
    }
  }
  return scriptToTarget;
}

/**
 * The maps that 1.5.3 generated and the converter does not carry, each with the file of 2.0 that holds what it listed:
 * the map of an agent's processes is the face of its part, the map of the routing is the root's face. A link to one
 * of them is made to lead there, and no other reference does.
 * @param {{ inputFiles: Map<string, Buffer>, isGenerated: (p: string) => boolean }} src @param {Set<string>} agentFolders
 */
function mapTargets({ inputFiles, isGenerated }, agentFolders) {
  const out = new Map();
  for (const p of inputFiles.keys()) {
    if (!isGenerated(p)) continue;
    const m = AGENT_MAP_RE.exec(p);
    if (m && agentFolders.has(m[1])) out.set(p, `${m[1]}/AGENTS.md`);
    else if (p === ROUTING_MAP) out.set(p, 'AGENTS.md');
  }
  return out;
}

/**
 * The tool sheets (a header of `type: tool`), and for each tool an empty list of the processes that require it. The
 * `id` of a sheet names the skill folder of its tool, so a sheet whose `id` is not one name of 2.0 (`../../x`, `a/b`)
 * is no tool of the plan: it is kept in `refusedToolSheets`, listed as not carried, and copied as any other file.
 */
function readToolSheets(oldPaths, { readUtf8, mapped }) {
  const toolSheets = new Map(); // old path -> { agent, id, title, desc, exec, data, body, newDocPath }
  const toolUsers = new Map(); // `${agent}/${id}` -> [old path of a process...]
  const refusedToolSheets = new Map(); // old path -> the id as written
  for (const p of oldPaths) {
    const m = TOOL_SHEET_RE.exec(p);
    if (!m || !mapped(p)) continue;
    const hdr = parseYamlHeader(readUtf8(p));
    if (hdr.hasHeader && hdr.data.type === 'tool') {
      const id = oneLine(hdr.data.id || m[2]);
      if (!isOneName(id)) {
        refusedToolSheets.set(p, id);
        continue;
      }
      toolSheets.set(p, {
        agent: m[1],
        id,
        title: oneLine(hdr.data.title || id),
        desc: oneLine(hdr.data.description || ''),
        exec: hdr.data.execution || {},
        data: hdr.data,
        body: hdr.body,
        bodyLine: hdr.bodyLine,
        skipped: hdr.skipped,
        newDocPath: `${m[1]}/tools/${m[2]}.md`,
      });
      toolUsers.set(`${m[1]}/${id}`, []);
    }
  }
  return { toolSheets, toolUsers, refusedToolSheets };
}

/** The header of each process, kept for its conversion; each tool it `requires` counts it as a user. */
function readProcesses(oldPaths, { readUtf8, mapped }, toolUsers) {
  const parsedCache = new Map();
  for (const p of oldPaths) {
    const m = PROCESS_RE.exec(p);
    if (!m || !mapped(p)) continue;
    const hdr = parseYamlHeader(readUtf8(p));
    parsedCache.set(p, hdr);
    const reqs = Array.isArray(hdr.data.requires) ? hdr.data.requires : [];
    for (const r of reqs) {
      const ref = typeof r === 'string' ? r : (r && r.ref);
      if (ref && toolUsers.has(`${m[1]}/${ref}`)) {
        toolUsers.get(`${m[1]}/${ref}`).push(p);
      }
    }
  }
  return parsedCache;
}

/**
 * The new path of every carried file (null for the route tests, which no link may name). A process and a competence
 * of one agent that share a name would be one skill folder: the converter renames neither, since an address it
 * invented would be one the person never wrote, and refuses before any write (R01 `same path`), with a hint that
 * names the two folders to tell apart. The old root `AGENTS.md` leads to `about.md`, where its text now is, or stays the
 * root where it was the root of a pre-release of 2.0 (heads.mjs).
 */
function linkTargets(oldPaths, { mapped, preRelease }, { agentProcesses, toolSheets, scriptToTarget }) {
  const oldToNewLinkTarget = new Map();
  for (const p of oldPaths) {
    if (!mapped(p)) continue;
    let m;
    if ((m = AGENT_RE.exec(p))) {
      oldToNewLinkTarget.set(p, `${m[1]}/about.md`);
    } else if ((m = PROCESS_RE.exec(p))) {
      oldToNewLinkTarget.set(p, `${m[1]}/${m[2]}/SKILL.md`);
    } else if ((m = COMPETENCE_RE.exec(p))) {
      if (agentProcesses.get(m[1])?.has(m[2])) {
        throw new Refusal('R01', 'same path', `${m[1]}/${m[2]}/SKILL.md`, said('hint same name', { agent: m[1], name: m[2] }));
      }
      oldToNewLinkTarget.set(p, `${m[1]}/${m[2]}/SKILL.md`);
    } else if (toolSheets.has(p)) {
      oldToNewLinkTarget.set(p, toolSheets.get(p).newDocPath);
    } else if (scriptToTarget.has(p)) {
      oldToNewLinkTarget.set(p, scriptToTarget.get(p));
    } else if ((m = BELOW_AGENT_RE.exec(p))) {
      oldToNewLinkTarget.set(p, `${m[1]}/${m[2]}`);
    } else if (p === ROUTE_TESTS) {
      oldToNewLinkTarget.set(p, null);
    } else if ((m = JOURNAL_RE.exec(p))) {
      oldToNewLinkTarget.set(p, `${m[1]}/${m[2]}`);
    } else if ((m = SCENARIOS_RE.exec(p))) {
      oldToNewLinkTarget.set(p, `scenarios/${m[1]}`);
    } else if (p.startsWith('.ai/') || OLD_CONFIG_FILES.includes(p)) {
      continue;
    } else if (p === 'AGENTS.md') {
      oldToNewLinkTarget.set(p, preRelease ? p : 'about.md');
    } else {
      oldToNewLinkTarget.set(p, p);
    }
  }
  return { oldToNewLinkTarget };
}
