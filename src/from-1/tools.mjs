// The tools of 1.5.3, each described by a tool sheet: the lines a tool takes in its skill file of 2.0, and the
// questions it raises (program §9.3, kind 6). The converter writes no `Effect:` line (CONCEPTION 3.3, clause 10,
// obligation 4): a line nobody justified would be a claim nobody made, so a converted tool is `unknown` (N407) until a
// person answers its question, which proposes `Effect: (none)`.

import { headingTitle, slug } from '../core/m/program.mjs';
import { said } from './sentences.mjs';
import { oneLine } from './words.mjs';

/**
 * A tool of the plan, read from its sheet (plan.mjs, readToolSheets): `script` is set once the plan has its home.
 * @typedef {{ id: string, title: string, desc: string, exec: any, script?: string }} ToolInfo
 */

/** The script of a tool sheet, as its `execution.entrypoint` names it; empty when it names none. @param {ToolInfo} info */
export function entrypointOf(info) {
  return info.exec && typeof info.exec === 'object' ? oneLine(info.exec.entrypoint || '') : '';
}

/** Whether the tool asked for a confirmation before it ran: in 1.5.3 a call of it changed something. */
const confirms = (/** @type {ToolInfo} */ info) => Boolean(info.exec && info.exec.requires_confirmation === true);

/**
 * The lines of a tool in its skill file: its heading, its script, its description. `info.script` is the path of the
 * script from the skill folder, which the plan chose (plan.mjs, scriptsOf).
 * @param {ToolInfo} info
 */
export function formatToolBlock(info) {
  const lines = ['', `## Tool: ${info.title}`, `Script: ${info.script}`];
  if (info.desc) lines.push('', info.desc);
  return lines;
}

// A tool in a question: the `id` of its old sheet, which the person knows, and its address in the new folder,
// the skill folder and the anchor of its heading `## Tool: <title>`, which `at` and `run` take.
const toolNamed = (/** @type {ToolInfo} */ info, /** @type {string} */ skillFolder) =>
  ({ id: info.id, address: `${skillFolder}#${slug(headingTitle(`## Tool: ${info.title}`) ?? '')}` });

/**
 * The questions of kind 6 of one tool, in this order: its `Effect:` line, then its inputs. The first proposes the line
 * `Effect: (none)`; for a tool that asked for a confirmation in 1.5.3 it says why that line is likely wrong.
 * @param {ToolInfo} info @param {string} skillFolder @param {string} after
 */
export function toolQuestions(info, skillFolder, after) {
  const named = toolNamed(info, skillFolder);
  return [
    { kind: 6, after, text: said(confirms(info) ? 'question effect confirms' : 'question effect', named) },
    { kind: 6, after, text: said('question inputs', named) },
  ];
}

/**
 * The question of kind 6 of a tool sheet that names no script: no tool section is written for it.
 * @param {ToolInfo} info @param {string} after
 */
export function scriptlessQuestion(info, after) {
  return { kind: 6, after, text: said('question no script', { id: info.id }) };
}
