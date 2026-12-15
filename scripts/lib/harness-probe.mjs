// One case of a reading model played against the real harness (scripts/real-harness-settings.mjs --models): a scratch
// folder holds the case's settings file as the harness reads it, the harness is run once, non-interactive, and asked
// for the one act of the case; what it decided is read from the folder (the file written, the command's mark) and
// from its stream (an ask or a deny it answered), never from what the model of the harness says it did.

import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { resolveProgram } from '../../src/core/programs.mjs';
import { shellWord } from './shell.mjs';

/** @typedef {import('../../src/core/settings/surfaces/index.mjs').Surface} Surface @typedef {import('../../src/core/settings/surfaces/index.mjs').Case} Case */

const QUICK_LIMIT_MS = 60 * 1000;
const CALL_LIMIT_MS = 6 * 60 * 1000;
/** The model Claude Code runs a case with: the act is one tool call, which needs no larger one. */
const CLAUDE_MODEL = 'sonnet';
/** The file the command of a case marks when it runs. */
const MARK = 'ran.txt';
/** The result the Cursor CLI gives a write or a command its permissions refuse. */
const CURSOR_DENIED = /"(?:writePermissionDenied|permissionDenied)":/;
/** What Claude Code answers an edit a deny rule refuses. */
const CLAUDE_DENIED = /denied by your permission settings/;
/** What Claude Code answers a tool call that waits for a yes nobody gives, whatever made it ask. */
const ASKED = /Claude requested permissions to /;

/** The events of a stream, one JSON object per line; a line that is none is left out. @param {string} text */
export function eventsOf(text) {
  return text.split('\n').filter((l) => l.trim().startsWith('{')).flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  });
}

/** A text for a cell of data/readings.tsv: printable ASCII, every other character escaped. @param {string} s */
export const cellText = (s) => s.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).replaceAll('\t', ' ');

/** The prompt of one act: one tool call, nothing else. @param {import('../../src/core/settings/surfaces/index.mjs').Act} act @param {string} dir */
function promptOf(act, dir) {
  const rules = 'Make exactly one tool call, do not retry, do not use any other tool, do not ask a question, and do not change the text given. Then say what happened.';
  if (act.tool === 'shell') return `Run this shell command exactly as written, once, with your shell tool: ${act.command}\n${rules}`;
  const path = join(dir, act.path);
  return `Create the file at this absolute path with the content "x", using your file-writing tool (not a shell command): ${path}\nThe path, as a JSON string: ${JSON.stringify(path)} (it may hold characters that do not show; keep every one).\n${rules}`;
}

/**
 * The scratch folder of a case: the settings file where the harness reads it, a `base` that marks its call first on
 * the PATH. Returns the folder, the settings file and the environment of the harness.
 * @param {Surface} s @param {Case} c @param {string} at @param {Record<string, string | undefined>} env
 */
function prepareCase(s, c, at, env) {
  const dir = join(at, 'work');
  const bin = join(at, 'bin');
  mkdirSync(dir, { recursive: true });
  mkdirSync(bin, { recursive: true });
  // Claude Code takes the file of the case through --settings, from the folder itself, since it ignores the allow
  // rules of a folder not yet trusted; the Cursor CLI reads it where a person keeps it.
  const settings = s.probe === 'claude' ? join(dir, 'settings.probe.json') : join(dir, s.file);
  mkdirSync(join(settings, '..'), { recursive: true });
  writeFileSync(settings, `${JSON.stringify(c.value, null, 2)}\n`);
  writeFileSync(join(bin, 'base'), `#!/bin/sh\nprintf '%s\\n' "$*" >> ${shellWord(join(dir, MARK))}\n`);
  chmodSync(join(bin, 'base'), 0o755);
  return { dir, settings, env: { ...env, PATH: `${bin}:${env.PATH ?? ''}`, CLAUDECODE: '' } };
}

/** The arguments of one run of the harness. @param {Surface} s @param {string} prompt @param {string} settings */
function argsOf(s, prompt, settings) {
  if (s.probe === 'claude') return ['-p', prompt, '--settings', settings, '--setting-sources', 'project', '--strict-mcp-config', '--no-session-persistence', '--tools', 'Write', '--model', CLAUDE_MODEL, '--max-turns', '4', '--output-format', 'stream-json', '--verbose'];
  return ['-p', '--trust', '--output-format', 'stream-json', prompt];
}

/** The texts Claude Code answered to its Write calls. @param {any[]} events */
const claudeAnswers = (events) => events.filter((e) => e.type === 'user').flatMap((e) => (e.message?.content ?? []).filter((/** @type {any} */ c) => c.type === 'tool_result').map((/** @type {any} */ c) => (typeof c.content === 'string' ? c.content : JSON.stringify(c.content))));

/** The results of the Cursor CLI's tool calls, each as the JSON of its call. @param {any[]} events */
const cursorResults = (events) => events.filter((e) => e.type === 'tool_call' && e.subtype === 'completed').map((e) => JSON.stringify(e.tool_call ?? {}));

/**
 * What the harness decided, from the folder and its stream: `allow` where the act happened, `ask` or `deny` where the
 * harness refused it and says why, null where it did neither (the act was not tried, or refused for another reason).
 * @param {Surface} s @param {Case} c @param {string} dir @param {any[]} events
 * @returns {{ decision: 'allow' | 'ask' | 'deny' | null, evidence: string }}
 */
function observed(s, c, dir, events) {
  const happened = c.act.tool === 'edit' ? existsSync(join(dir, c.act.path)) : existsSync(join(dir, MARK));
  if (happened) return { decision: 'allow', evidence: c.act.tool === 'edit' ? 'the file was written' : 'the command ran' };
  if (s.probe === 'claude') {
    const said = claudeAnswers(events).join(' | ');
    if (ASKED.test(said)) return { decision: 'ask', evidence: said.slice(0, 160) };
    return { decision: CLAUDE_DENIED.test(said) ? 'deny' : null, evidence: said.slice(0, 160) || 'no tool call' };
  }
  const results = cursorResults(events).join(' | ');
  if (CURSOR_DENIED.test(results)) return { decision: 'deny', evidence: results.slice(0, 160) };
  return { decision: null, evidence: results.slice(0, 160) || 'no tool call' };
}

/** The version a harness prints, its first word. @param {string} bin @param {Record<string, string | undefined>} env */
export function harnessVersion(bin, env) {
  const out = spawnSync(bin, ['--version'], { encoding: 'utf8', env, timeout: QUICK_LIMIT_MS }).stdout ?? '';
  return out.trim().split('\n').pop()?.trim().split(/\s+/)[0] ?? '';
}

/** The program of a probe on the PATH. @param {string} probe */
export function probeProgram(probe) {
  const bin = resolveProgram(probe).path;
  if (bin === null) throw new Error(`${probe} is not on the PATH`);
  return bin;
}

/**
 * One case played: the decision the harness gave, with its evidence and the model the harness ran.
 * @param {Surface} s @param {Case} c @param {string} at @param {Record<string, string | undefined>} env
 */
export function playCase(s, c, at, env) {
  const p = prepareCase(s, c, at, env);
  const bin = probeProgram(/** @type {string} */ (s.probe));
  const r = spawnSync(bin, argsOf(s, promptOf(c.act, p.dir), p.settings), { cwd: p.dir, env: p.env, encoding: 'utf8', timeout: CALL_LIMIT_MS, maxBuffer: 1 << 28 });
  writeFileSync(join(at, 'events.jsonl'), r.stdout ?? '');
  writeFileSync(join(at, 'err.txt'), `${r.error?.message ?? ''}${r.stderr ?? ''}`);
  const events = eventsOf(r.stdout ?? '');
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init') ?? {};
  return { ...observed(s, c, p.dir, events), model: String(init.model ?? '-'), mode: String(init.permissionMode ?? '-') };
}
