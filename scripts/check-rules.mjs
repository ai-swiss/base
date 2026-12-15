#!/usr/bin/env node
// The rules of the repository as one check with ceilings that only go down.
//
//   node scripts/check-rules.mjs                 run every check and compare each count with rules/ceilings.json
//   node scripts/check-rules.mjs --only a,b      run these checks only (--list names them)
//   node scripts/check-rules.mjs --lower         write the counts that went down into rules/ceilings.json
//   node scripts/check-rules.mjs --measure       write every count of the checks run (a new check, a checkpoint)
//   node scripts/check-rules.mjs --against <ref> compare rules/ceilings.json with its version at a git ref, renames followed
//   node scripts/check-rules.mjs --print-install print the commands that install the tools npm does not
//
// A check counts violations per file. A file that rules/ceilings.json does not list has ceiling 0, so new code is
// clean by construction. A count above its ceiling fails with the file, the rule and the command that shows the
// violations; a count below it fails too ("stale ceiling"), so that the file always states the present. A missing
// tool, a tool of another version or an output that cannot be read fails the run: nothing is skipped.
// Exit codes: 0 every count within its ceiling, 1 a rule is broken, 2 the check itself could not run.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { measureHarnessTables } from './harness-table.mjs';
import { pinnedCounts } from './lib/pinned-count.mjs';
import { countUnquotedShellTemplates } from './lib/shell.mjs';
import { PAGE_SIZE_BUDGET, pageWeights } from './page-size.mjs';
import { ELEMENTS_REGISTER, measureWithdrawnOptions, measureWithdrawnTools } from './withdrawn-options.mjs';
import { jobsWithoutTimeout } from './workflow-jobs.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CEILINGS = 'rules/ceilings.json';
const WHOLE = '*';
const TOOL_LIMIT_MS = 15 * 60 * 1000;
// Frozen inputs, left out of every check: data written elsewhere and kept byte for byte, which no rule of this
// repository measures. The same paths are left out in tsconfig.json, knip.json, .jscpd.json and .dependency-cruiser.cjs.
// next/ holds the drafts of files the gate reads, at the paths they will have, until the swap puts them in place.
const LEFT_OUT = ['next/', 'test/fixtures/routage-echelle/', 'test/fixtures/trouver-reperes/', 'test/oracle/'];
const GENERATED = /^(dist|data)\/|^docs\/(mechanisms|simulations)\.(html|md)$|^docs\/cli-reference\.md$|^docs\/fr\/reference-cli\.md$/;
// Comment directives that turn a rule off in place, each after a comment opener (//, /*, <!-- or #).
const DIRECTIVES = [
  'eslint-disable',
  '@ts-(?:ignore|nocheck|expect-error)',
  'jscpd:ignore-start',
  'stylelint-disable',
  '\\[html-validate-disable',
  'markdownlint-(?:disable|capture|configure-file)',
  '(?:ruff:\\s*)?noqa',
  'type:\\s*ignore',
];
const SUPPRESSION = new RegExp(`(?://|/\\*|<!--|#)\\s*(?:${DIRECTIVES.join('|')})`, 'g');

class ToolError extends Error {}

/**
 * @typedef {Map<string, number>} Counts  path (or WHOLE) -> number of violations
 * @typedef {{ files: string[], tmp: string, cache: Map<string, unknown> }} Ctx
 * @typedef {{ name: string, what: string, see: (path: string) => string, measure: (ctx: Ctx) => Counts, budget?: number }} Check
 * @typedef {{ check: string, path: string, ceiling: number, reason: string }} Exception
 * @typedef {{ about?: string, checks: Record<string, Record<string, number>>, exceptions: Exception[] }} Ceilings
 */

// ---------------------------------------------------------------------------------------------------------------
// Tools

/**
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ ok?: number[], install: string }} opts
 */
function runTool(cmd, args, { ok = [0], install }) {
  const isWinJs = process.platform === 'win32' && isAbsolute(cmd) && /\.(?:m?js|cjs)$/i.test(cmd);
  const r = isWinJs
    ? spawnSync(process.execPath, [cmd, ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: TOOL_LIMIT_MS })
    : spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: TOOL_LIMIT_MS });
  // A tool found on PATH is named as typed; relative() would resolve its bare name against the working folder.
  const shown = `${isAbsolute(cmd) ? relative(ROOT, cmd) : cmd} ${args.slice(0, 6).join(' ')}${args.length > 6 ? ' ...' : ''}`;
  const missing = r.error && /** @type {NodeJS.ErrnoException} */ (r.error).code === 'ENOENT';
  if (missing) throw new ToolError(`${shown}: the tool is not installed. Install it with: ${install}`);
  if (r.error) throw new ToolError(`${shown}: ${r.error.message}`);
  if (r.status === null || !ok.includes(r.status)) {
    throw new ToolError(`${shown} exited ${r.status ?? r.signal}:\n${(r.stderr || r.stdout).trim().slice(-3000)}`);
  }
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** @param {string} file */
function readJson(file) {
  return JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
}

/**
 * An npm tool, at the version that package.json pins in devDependencies, with the packages its configuration loads.
 * @param {string} pkg
 * @param {string} bin
 * @param {string[]} [plugins]
 */
function npmTool(pkg, bin, plugins = []) {
  const pins = readJson('package.json').devDependencies ?? {};
  for (const name of [pkg, ...plugins]) {
    if (!pins[name]) throw new ToolError(`${name} is not pinned in devDependencies of package.json: add it with an exact version, then run npm install.`);
    const manifest = join(ROOT, 'node_modules', name, 'package.json');
    if (!existsSync(manifest)) throw new ToolError(`${name} is not installed: run npm ci.`);
    const have = JSON.parse(readFileSync(manifest, 'utf8')).version;
    if (have !== pins[name]) throw new ToolError(`${name} ${have} is installed, package.json pins ${pins[name]}: run npm ci.`);
  }
  if (process.platform === 'win32') {
    const pkgMeta = JSON.parse(readFileSync(join(ROOT, 'node_modules', pkg, 'package.json'), 'utf8'));
    const entry = typeof pkgMeta.bin === 'string' ? pkgMeta.bin : pkgMeta.bin?.[bin];
    if (entry) return join(ROOT, 'node_modules', pkg, entry);
  }
  return join(ROOT, 'node_modules', '.bin', bin);
}

/** @param {string} name */
function installCommand(name) {
  const tools = readJson('rules/tools.json');
  if (tools.pip[name]) return `python3 -m pip install ${name}==${tools.pip[name]}`;
  const go = tools.go[name];
  return `go install ${go.module}@v${go.version}`;
}

/** A tool that pip or go installs, found on PATH, at the version rules/tools.json pins. @param {string} name */
function pathTool(name) {
  const tools = readJson('rules/tools.json');
  const want = tools.pip[name] ?? tools.go[name]?.version;
  const install = installCommand(name);
  const out = runTool(name, ['--version'], { install }).stdout;
  if (!out.includes(want)) throw new ToolError(`${name} --version says "${out.trim()}", rules/tools.json pins ${want}. Install it with: ${install}`);
  return { cmd: name, install };
}

// ---------------------------------------------------------------------------------------------------------------
// Counting helpers

/** @param {string} p */
function rel(p) {
  return relative(ROOT, isAbsolute(p) ? p : join(ROOT, p)).split('\\').join('/');
}

/** Sums [path, count] pairs. @param {Iterable<any[]>} entries */
function sum(entries) {
  /** @type {Counts} */
  const counts = new Map();
  for (const [p, n] of entries) if (n > 0) counts.set(p, (counts.get(p) ?? 0) + n);
  return counts;
}

/** @param {string[]} paths */
const tally = (paths) => sum(paths.map((p) => [p, 1]));

/** @param {Ctx} ctx @param {RegExp} re */
function filesMatching(ctx, re) {
  return ctx.files.filter((f) => re.test(f) && !GENERATED.test(f));
}

/** @param {string} text @param {RegExp} line */
function tallyLines(text, line) {
  return tally(text.split('\n').flatMap((l) => line.exec(l)?.slice(1, 2) ?? []).map(rel));
}

// ---------------------------------------------------------------------------------------------------------------
// ESLint: one run, read by several checks.

/** @param {Ctx} ctx @returns {{ path: string, rule: string }[]} */
function eslintMessages(ctx) {
  const cached = ctx.cache.get('eslint');
  if (cached) return /** @type {{ path: string, rule: string }[]} */ (cached);
  const bin = npmTool('eslint', 'eslint', ['@eslint/js', 'eslint-plugin-sonarjs', 'globals']);
  const files = filesMatching(ctx, /\.(js|mjs|cjs)$/);
  const out = runTool(bin, ['--format', 'json', '--no-warn-ignored', ...files], { ok: [0, 1], install: 'npm ci' }).stdout;
  const messages = [];
  for (const file of JSON.parse(out)) {
    for (const m of file.messages) {
      if (m.fatal || !m.ruleId) throw new ToolError(`ESLint could not read ${rel(file.filePath)}:${m.line}: ${m.message}`);
      messages.push({ path: rel(file.filePath), rule: m.ruleId });
    }
  }
  ctx.cache.set('eslint', messages);
  return messages;
}

const OWN_RULES = new Map([
  ['complexity', 'complexity'],
  ['sonarjs/cognitive-complexity', 'cognitive-complexity'],
  ['max-lines-per-function', 'function-length'],
  ['max-lines', 'file-length'],
  ['no-shadow', 'no-shadow'],
  ['base/byte-order', 'byte-order'],
  ['base/bounded-call', 'bounded-call'],
  ['base/file-number', 'file-number'],
  ['base/bare-json-parse', 'bare-json-parse'],
]);

/** @param {string} rule */
function eslintCheckOf(rule) {
  return OWN_RULES.get(rule) ?? (rule.startsWith('sonarjs/') ? 'sonarjs' : 'lint');
}

/** @param {string} name @param {string} what @returns {Check} */
function eslintCheck(name, what) {
  return {
    name,
    what,
    see: (p) => `npx eslint ${p}`,
    measure: (ctx) => tally(eslintMessages(ctx).filter((m) => eslintCheckOf(m.rule) === name).map((m) => m.path)),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The other tools.

function measureTypes() {
  const bin = npmTool('typescript', 'tsc', ['@types/node']);
  const out = runTool(bin, ['-p', 'tsconfig.json', '--pretty', 'false'], { ok: [0, 1, 2], install: 'npm ci' }).stdout;
  const global = out.split('\n').find((l) => /^error TS\d+/.test(l));
  if (global) throw new ToolError(`tsc: ${global}`);
  return tallyLines(out, /^(.+?)\(\d+,\d+\): error TS\d+:/);
}

// Lines between /* tokens:begin */ and /* tokens:end */ are written by ui/tokens/build-tokens.mjs into every page
// that carries the design tokens: a copy on purpose, not counted as duplication.
/** @param {string} file @returns {[number, number][]} */
function tokenBlocks(file) {
  const lines = readFileSync(join(ROOT, file), 'utf8').split('\n');
  /** @type {[number, number][]} */
  const blocks = [];
  let start = -1;
  lines.forEach((l, i) => {
    if (l.includes('/* tokens:begin */')) start = i + 1;
    if (l.includes('/* tokens:end */') && start > 0) blocks.push([start, i + 1]);
  });
  return blocks;
}

/** @param {{ name: string, start: number, end: number }} frag @param {number} minLines */
function outsideTokenBlocks(frag, minLines) {
  let lines = frag.end - frag.start + 1;
  for (const [a, b] of tokenBlocks(rel(frag.name))) lines -= Math.max(0, Math.min(b, frag.end) - Math.max(a, frag.start) + 1);
  return lines >= minLines;
}

/** @param {Ctx} ctx */
function measureDuplication(ctx) {
  const bin = npmTool('jscpd', 'jscpd');
  const out = join(ctx.tmp, 'jscpd');
  const files = filesMatching(ctx, /\.(js|mjs|cjs|css|html|py)$/);
  runTool(bin, ['--config', '.jscpd.json', '--absolute', '--reporters', 'json', '--output', out, ...files], { install: 'npm ci' });
  const report = JSON.parse(readFileSync(join(out, 'jscpd-report.json'), 'utf8'));
  const minLines = readJson('.jscpd.json').minLines;
  /** @type {Counts} */
  const counts = new Map();
  for (const c of report.duplicates) {
    if (!outsideTokenBlocks(c.firstFile, minLines) || !outsideTokenBlocks(c.secondFile, minLines)) continue;
    for (const f of [c.firstFile, c.secondFile]) counts.set(rel(f.name), (counts.get(rel(f.name)) ?? 0) + c.lines);
  }
  return counts;
}

function measureLayering() {
  const bin = npmTool('dependency-cruiser', 'depcruise');
  const dirs = ['src', 'ui', 'contrib', 'scripts', 'simulations', 'assets', 'examples', 'test'].filter((d) => existsSync(join(ROOT, d)));
  const args = ['--config', '.dependency-cruiser.cjs', '--output-type', 'json', ...dirs];
  const out = runTool(bin, args, { ok: [...Array(1000).keys()], install: 'npm ci' }).stdout;
  return tally(JSON.parse(out).summary.violations.map((/** @type {{ from: string }} */ v) => v.from));
}

function measureDeadCode() {
  const bin = npmTool('knip', 'knip');
  const out = runTool(bin, ['--config', 'knip.json', '--reporter', 'json', '--no-progress', '--no-exit-code'], { install: 'npm ci' }).stdout;
  const report = JSON.parse(out);
  const entries = (report.files ?? []).map((/** @type {string} */ f) => [rel(f), 1]);
  for (const issue of report.issues ?? []) {
    for (const [kind, value] of Object.entries(issue)) {
      if (kind !== 'file' && kind !== 'owners' && value) entries.push([rel(issue.file), Object.values(value).length]);
    }
  }
  return sum(entries);
}

/** @param {Ctx} ctx */
function measureCss(ctx) {
  const bin = npmTool('stylelint', 'stylelint', ['stylelint-config-standard']);
  const files = filesMatching(ctx, /\.css$/);
  const report = join(ctx.tmp, 'stylelint.json');
  runTool(bin, ['--config', '.stylelintrc.json', '--formatter', 'json', '--output-file', report, ...files], { ok: [0, 2], install: 'npm ci' });
  const results = JSON.parse(readFileSync(report, 'utf8'));
  const invalid = results.find((/** @type {any} */ r) => r.invalidOptionWarnings?.length);
  if (invalid) throw new ToolError(`stylelint: ${invalid.invalidOptionWarnings[0].text}`);
  return sum(results.map((/** @type {any} */ r) => [rel(r.source), r.warnings.length]));
}

/** @param {Ctx} ctx */
function measureMarkdown(ctx) {
  const bin = npmTool('markdownlint-cli2', 'markdownlint-cli2');
  const files = ctx.files.filter((f) => f.endsWith('.md'));
  const r = runTool(bin, files, { ok: [0, 1], install: 'npm ci' });
  return tallyLines(r.stdout + r.stderr, /^(\S.*?):\d+(?::\d+)? (?:error )?MD\d+\//);
}

/** @param {Ctx} ctx */
function measureHtml(ctx) {
  const bin = npmTool('html-validate', 'html-validate');
  const files = ctx.files.filter((f) => f.endsWith('.html'));
  // Written to a file: html-validate exits before a large report written to a pipe is flushed.
  const report = join(ctx.tmp, 'html-validate.json');
  runTool(bin, ['--config', '.htmlvalidate.json', '--formatter', `json=${report}`, ...files], { ok: [0, 1], install: 'npm ci' });
  return sum(JSON.parse(readFileSync(report, 'utf8')).map((/** @type {any} */ f) => [rel(f.filePath), f.messages.length]));
}

/** @param {Ctx} ctx */
function measurePythonLint(ctx) {
  const files = ctx.files.filter((f) => f.endsWith('.py'));
  if (files.length === 0) return new Map();
  const { cmd, install } = pathTool('ruff');
  const out = runTool(cmd, ['check', '--no-cache', '--isolated', '--select', 'ALL', '--output-format', 'json', '--exit-zero', ...files], { install }).stdout;
  return tally(JSON.parse(out).map((/** @type {{ filename: string }} */ x) => rel(x.filename)));
}

/** @param {Ctx} ctx */
function measurePythonTypes(ctx) {
  const files = ctx.files.filter((f) => f.endsWith('.py'));
  if (files.length === 0) return new Map();
  const { cmd, install } = pathTool('mypy');
  const args = ['--strict', '--no-error-summary', '--cache-dir', join(ctx.tmp, 'mypy'), ...files];
  return tallyLines(runTool(cmd, args, { ok: [0, 1], install }).stdout, /^(.+?):\d+: error:/);
}

/** @param {Ctx} ctx */
function measureWorkflowLint(ctx) {
  const files = ctx.files.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f));
  const { cmd, install } = pathTool('actionlint');
  const out = runTool(cmd, ['-format', '{{json .}}', ...files], { ok: [0, 1], install }).stdout;
  return tally(JSON.parse(out || '[]').map((/** @type {{ filepath: string }} */ x) => rel(x.filepath)));
}

function measureWorkflowAudit() {
  const { cmd, install } = pathTool('zizmor');
  const out = runTool(cmd, ['--offline', '--format', 'json', '.github/workflows'], { ok: [0, 10, 11, 12, 13, 14], install }).stdout;
  return tally(
    JSON.parse(out).map((/** @type {any} */ x) => {
      const key = x.locations[0].symbolic.key.Local;
      return rel(key.verbatim_path ?? key.given_path);
    }),
  );
}

/** @param {string} file */
function workflowJobsWithoutTimeout(file) {
  try {
    return jobsWithoutTimeout(readFileSync(join(ROOT, file), 'utf8'));
  } catch (err) {
    throw new ToolError(`${file}: ${err instanceof Error ? err.message : err}. The workflow-timeout check reads jobs in block style ("jobs:" on its own line, then "  <job-id>:" and its keys below): rewrite the file so.`, { cause: err });
  }
}

function measureLicence() {
  const { cmd, install } = pathTool('reuse');
  const out = runTool(cmd, ['--no-multiprocessing', 'lint', '--json'], { ok: [0, 1], install }).stdout;
  const items = Object.values(JSON.parse(out).non_compliant).flatMap((v) => (Array.isArray(v) ? v : Object.keys(v ?? {})));
  return tally(items.map((item) => (existsSync(join(ROOT, item)) ? rel(item) : WHOLE)));
}

/** @param {Ctx} ctx */
function measureSuppressions(ctx) {
  const files = filesMatching(ctx, /\.(js|mjs|cjs|css|html|py|md)$/);
  return sum(files.map((f) => [f, readFileSync(join(ROOT, f), 'utf8').match(SUPPRESSION)?.length ?? 0]));
}


const FS_WRITE_ALLOW = new Set([
  'src/core/fsport.mjs', 'src/core/git.mjs', 'src/core/lock.mjs', 'src/core/met.mjs', 'src/core/waiting.mjs',
  'src/core/attest.mjs', 'src/core/tool-script.mjs', 'src/core/run-log.mjs', 'src/core/wrote.mjs', 'src/from-1/write.mjs',
  'src/server/audit.mjs', 'src/server/drafts.mjs', 'src/server/export.mjs', 'src/server/http.mjs',
]);
const CP_ALLOW = new Set(['src/core/programs.mjs', 'src/core/subprocess.mjs', 'src/core/tool-sandbox.mjs', 'src/ops/connect.mjs']);
const FS_WRITE_API_RE = /\b(writeFileSync|writeSync|appendFileSync|renameSync|linkSync|unlinkSync|mkdirSync|rmdirSync|rmSync|copyFileSync|chmodSync|createWriteStream)\b/;

/** Enforce X215 static write & child_process import barrier across `src/`. @param {Ctx} ctx */
function measureFsWriteBarrier(ctx) {
  /** @type {Counts} */
  const counts = new Map();
  for (const f of ctx.files.filter((p) => p.startsWith('src/') && p.endsWith('.mjs'))) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    let n = 0;
    if (/from\s+['"]node:fs\/promises['"]|fs\.promises/.test(src)) n++;
    if (/from\s+['"]node:child_process['"]/.test(src) && !CP_ALLOW.has(f)) n++;
    const fsImports = [...src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]node:fs['"]/g)].map((m) => m[1]).join(' ');
    if (FS_WRITE_API_RE.test(fsImports) && !FS_WRITE_ALLOW.has(f)) n++;
    if (n > 0) counts.set(f, n);
  }
  return counts;
}

/** Assertions in `test/` that hold a size to a number of 10 or more written there (scripts/lib/pinned-count.mjs). @param {Ctx} ctx */
function measurePinnedCount(ctx) {
  /** @type {Counts} */
  const counts = new Map();
  for (const f of ctx.files.filter((p) => p.startsWith('test/') && /\.(?:mjs|js|cjs)$/.test(p))) {
    const n = pinnedCounts(readFileSync(join(ROOT, f), 'utf8'));
    if (n > 0) counts.set(f, n);
  }
  return counts;
}

/** @type {Check[]} */
const CHECKS = [
  eslintCheck('lint', 'ESLint recommended rules (eslint.config.mjs)'),
  eslintCheck('sonarjs', 'SonarJS bug patterns, cognitive complexity apart (eslint.config.mjs)'),
  eslintCheck('complexity', 'functions of cyclomatic complexity above 15'),
  eslintCheck('cognitive-complexity', 'functions of cognitive complexity above 15'),
  eslintCheck('function-length', 'functions longer than 50 lines of code'),
  eslintCheck('file-length', 'files longer than 400 lines of code'),
  eslintCheck('no-shadow', 'a name that hides a name of an outer scope'),
  eslintCheck('byte-order', 'in src/, a sort that does not order strings by UTF-8 bytes'),
  eslintCheck('bounded-call', 'outside test/, a child process or fetch with no visible time limit'),
  eslintCheck('bare-json-parse', 'in src/, a JSON.parse: a JSON text that does not come from this call is read by parseStrictJson (src/core/safe-json.mjs)'),
  eslintCheck('file-number', 'outside test/ and src/core/file-identity.mjs, a read of the volume (dev) or the file number (ino) of a file status'),
  { name: 'types', what: 'tsc --strict errors on the JavaScript (tsconfig.json)', see: (p) => `npx tsc -p tsconfig.json --pretty false | grep '^${p}('`, measure: measureTypes },
  { name: 'duplication', what: 'lines in clones of 10 lines or more (.jscpd.json)', see: () => 'npx jscpd --config .jscpd.json .', measure: measureDuplication },
  { name: 'layering', what: 'imports that break a layering rule (.dependency-cruiser.cjs)', see: (p) => `npx depcruise --config .dependency-cruiser.cjs ${p}`, measure: measureLayering },
  { name: 'dead-code', what: 'unused files, exports and dependencies (knip.json)', see: () => 'npx knip --config knip.json', measure: measureDeadCode },
  { name: 'css', what: 'stylelint standard rules (.stylelintrc.json)', see: (p) => `npx stylelint ${p}`, measure: measureCss },
  { name: 'markdown', what: 'markdownlint structure rules (.markdownlint-cli2.jsonc)', see: (p) => `npx markdownlint-cli2 ${p}`, measure: measureMarkdown },
  { name: 'html', what: 'html-validate recommended rules (.htmlvalidate.json)', see: (p) => `npx html-validate ${p}`, measure: measureHtml },
  { name: 'python-lint', what: 'ruff, every rule', see: (p) => `ruff check --isolated --select ALL ${p}`, measure: measurePythonLint },
  { name: 'python-types', what: 'mypy --strict errors', see: (p) => `mypy --strict ${p}`, measure: measurePythonTypes },
  { name: 'workflow-lint', what: 'actionlint findings', see: (p) => `actionlint ${p}`, measure: measureWorkflowLint },
  { name: 'workflow-audit', what: 'zizmor findings (offline audits)', see: () => 'zizmor --offline .github/workflows', measure: measureWorkflowAudit },
  { name: 'workflow-timeout', what: 'jobs with no timeout-minutes (GitHub would let each run for 360 minutes)', see: (p) => `the jobs ${workflowJobsWithoutTimeout(p).join(', ')} of ${p}`, measure: (ctx) => sum(ctx.files.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f)).map((f) => [f, workflowJobsWithoutTimeout(f).length])) },
  { name: 'licence', what: 'files that REUSE.toml does not cover, or covers wrongly', see: () => 'reuse lint', measure: measureLicence },
  { name: 'suppressions', what: 'comments that turn a rule off in place (accept a count in rules/ceilings.json instead)', see: (p) => `grep -nE 'disable|ts-(ignore|nocheck|expect-error)|noqa|type: *ignore' ${p}`, measure: measureSuppressions },
  { name: 'withdrawn-options', what: 'calls in a shipped text that name an option withdrawn from the program (suite-interface/options.tsv), and conditions of the register of Studio elements that name a withdrawn operation as a tool', see: (p) => (p === ELEMENTS_REGISTER ? `grep -nE '[a-z]+(_write| (tool )?(not )?offered)' ${p} (the tools of its conditions; rules/purged-names.tsv lists the withdrawn operations)` : `node -e "import('./scripts/withdrawn-options.mjs').then((m) => console.log(m.withdrawnCalls(require('fs').readFileSync('${p}', 'utf8'), m.withdrawnOptions('.'))))"`), measure: (ctx) => new Map([...measureWithdrawnOptions(ROOT, ctx.files), ...measureWithdrawnTools(ROOT)]) },
  { name: 'harness-table', what: 'lines of the table of harness files of a START-HERE page that differ from the generated one (suite-interface/harness-files.tsv and data/harnesses.tsv)', see: () => 'node scripts/harness-table.mjs --check', measure: () => measureHarnessTables(ROOT) },
  { name: 'page-size', what: 'bytes of the Studio page, and of the fonts each file of the guide embeds; each may grow by its budget', see: () => 'node scripts/page-size.mjs', measure: () => pageWeights(ROOT), budget: PAGE_SIZE_BUDGET },
  { name: 'fs-write-barrier', what: 'node:fs write, fs.promises, or child_process import outside the X215 allowlist in src/', see: (p) => `grep -nE 'node:fs|child_process' ${p}`, measure: measureFsWriteBarrier },
  { name: 'pinned-count', what: 'pinned count in test/: assert.equal or strictEqual of a .length or .size and a number of 10 or more, in either order, or assert.ok of one === the other; read the number from the source or the specification', see: (p) => `grep -nE '(length|size)[ ,=]+[1-9][0-9_]+|[1-9][0-9_]+[ ,=]+[^ ,]*\\.(length|size)' ${p}`, measure: measurePinnedCount },
  { name: 'shell-text', what: '`${...}` interpolation inside a `#!/bin/sh` template without `shellWord(` or `shellEnvPrefix(` (scripts/lib/shell.mjs)', see: (p) => `grep -n '#!/bin/sh' ${p}`, measure: (ctx) => sum(ctx.files.filter((f) => /^(scripts|test)\/.*\.mjs$/.test(f)).map((f) => [f, countUnquotedShellTemplates(readFileSync(join(ROOT, f), 'utf8'))])) },
  { name: 'open-checks', what: 'checks that today\'s program does not pass yet (known failures) or that cannot run yet (pending conversations)', see: () => 'node scripts/build-checks.mjs', measure: () => { const { statements } = readJson('data/checks.json'); return new Map([['data/checks.json#statements.known', statements.known.length], ['data/checks.json#statements.pending', statements.pending.length]]); } },
];

// ---------------------------------------------------------------------------------------------------------------
// Ceilings

/** @param {Record<string, number>} obj */
function sortedObject(obj) {
  const keys = Object.keys(obj).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return Object.fromEntries(keys.map((k) => [k, obj[k]]));
}

/** @returns {Ceilings} */
function readCeilings() {
  if (!existsSync(join(ROOT, CEILINGS))) return { checks: {}, exceptions: [] };
  return readJson(CEILINGS);
}

/** @param {Ceilings} c */
function writeCeilings(c) {
  const checks = Object.fromEntries(Object.keys(c.checks).sort().map((k) => [k, sortedObject(c.checks[k])]));
  const out = { about: c.about, checks, exceptions: c.exceptions ?? [] };
  writeFileSync(join(ROOT, CEILINGS), JSON.stringify(out, null, 2) + '\n');
}

/**
 * The broken rules of one check, as sentences.
 * @param {Check} check @param {Counts} counts @param {Record<string, number> | undefined} ceiling
 */
function compare(check, counts, ceiling) {
  if (!ceiling) return [`${check.name}: rules/ceilings.json has no entry for this check. Run: node scripts/check-rules.mjs --measure --only ${check.name}`];
  const problems = [];
  for (const path of new Set([...counts.keys(), ...Object.keys(ceiling)])) {
    const n = counts.get(path) ?? 0;
    const c = ceiling[path] ?? 0;
    const limit = check.budget ? Math.floor(c * (1 + check.budget)) : c;
    if (n > limit) {
      const unlisted = path in ceiling ? '' : ' (a file that rules/ceilings.json does not list has ceiling 0)';
      problems.push(`${check.name}: ${path} has ${n}, ceiling ${limit}${unlisted}: ${check.what}. See them: ${check.see(path)}`);
    } else if (n < c && !check.budget) {
      problems.push(`${check.name}: ${path} has ${n}, below its ceiling ${c}: stale ceiling. Run: node scripts/check-rules.mjs --lower`);
    }
  }
  return problems;
}

/** @param {Counts} counts @param {Record<string, number>} ceiling @param {'lower' | 'measure'} mode */
function newCeiling(counts, ceiling, mode) {
  /** @type {Record<string, number>} */
  const out = {};
  const paths = mode === 'measure' ? counts.keys() : new Set([...counts.keys(), ...Object.keys(ceiling)]);
  for (const path of paths) {
    const n = counts.get(path) ?? 0;
    const value = mode === 'measure' ? n : Math.min(n, ceiling[path] ?? 0);
    if (value > 0) out[path] = value;
  }
  return out;
}

/** @param {string} ref @returns {Ceilings | null} */
function ceilingsAt(ref) {
  const git = runTool('git', ['cat-file', '-t', ref], { install: 'git (https://git-scm.com)' });
  if (git.stdout.trim() !== 'commit') throw new ToolError(`${ref} is not a commit.`);
  const listed = runTool('git', ['ls-tree', '--name-only', ref, CEILINGS], { install: 'git (https://git-scm.com)' }).stdout.trim();
  if (!listed) return null;
  return JSON.parse(runTool('git', ['show', `${ref}:${CEILINGS}`], { install: 'git (https://git-scm.com)' }).stdout);
}

/**
 * The files renamed since `ref`, old path to new, by git's rename detection on the tracked files of the work tree
 * (`git diff -M`, no limit on the number of renames, so that a large move is never read as files removed and added).
 * A file that changed by more than half of its text in the move is read by git as one file removed and another added:
 * its ceiling is not carried, and its count reads as a rise from 0, which fails until an exception gives the reason.
 * @param {string} ref @returns {Map<string, string>}
 */
function renamesSince(ref) {
  const out = runTool('git', ['diff', '-M', '-l0', '--name-status', '-z', ref, '--'], { install: 'git (https://git-scm.com)' }).stdout;
  const fields = out.split('\0');
  /** @type {Map<string, string>} */
  const renamed = new Map();
  // Each entry is its status then its path; a rename (R<score>) or a copy (C<score>) has two, the old one first.
  let i = 0;
  while (i < fields.length && fields[i] !== '') {
    const status = fields[i];
    if (status.startsWith('R')) renamed.set(fields[i + 1], fields[i + 2]);
    i += /^[RC]/.test(status) ? 3 : 2;
  }
  return renamed;
}

/**
 * The ceilings of a check at `ref`, each key carried to the path its file has now: a key is a path, or a path and a
 * `#` part (`data/checks.json#statements.pending`), and only the path moves.
 * @param {Record<string, number>} ceiling @param {Map<string, string>} renamed
 * @returns {Map<string, { n: number, from: string }>}
 */
function carriedCeilings(ceiling, renamed) {
  /** @type {Map<string, { n: number, from: string }>} */
  const out = new Map();
  for (const [key, n] of Object.entries(ceiling)) {
    const cut = key.indexOf('#');
    const [path, part] = cut === -1 ? [key, ''] : [key.slice(0, cut), key.slice(cut)];
    const now = `${renamed.get(path) ?? path}${part}`;
    // Two old paths that land on one path (a file renamed onto one removed) leave it the lower ceiling of the two.
    if (!out.has(now) || n < /** @type {{ n: number }} */ (out.get(now)).n) out.set(now, { n, from: key });
  }
  return out;
}

/**
 * Every number of rules/ceilings.json that is higher than at `ref` needs an exception with a reason. A file renamed
 * since `ref` keeps the ceiling it had under its old name (renamesSince), so a rename alone raises nothing.
 * @param {string} ref
 */
function againstRef(ref) {
  const before = ceilingsAt(ref);
  if (!before) {
    console.log(`${CEILINGS} does not exist at ${ref}: this change introduces it, every number in it is new.`);
    return [];
  }
  const renamed = renamesSince(ref);
  const now = readCeilings();
  const problems = now.exceptions.filter((e) => !e.reason?.trim()).map((e) => `exception ${e.check} ${e.path} in ${CEILINGS} has no reason.`);
  for (const name of Object.keys(before.checks)) {
    if (!now.checks[name]) problems.push(`${name}: the check was removed from ${CEILINGS} (it was there at ${ref}).`);
  }
  for (const [name, ceiling] of Object.entries(now.checks)) {
    const old = carriedCeilings(before.checks[name] ?? {}, renamed);
    for (const [path, n] of Object.entries(ceiling)) {
      const at = old.get(path);
      const was = at?.n ?? 0;
      const excused = now.exceptions.some((e) => e.check === name && e.path === path && e.ceiling >= n && e.reason?.trim());
      const named = at && at.from !== path ? `${path} (${at.from} at ${ref})` : path;
      if (n > was && !excused) problems.push(`${name}: the ceiling of ${named} rose from ${was} to ${n} since ${ref}. A ceiling only goes down; a rise needs an entry in "exceptions" of ${CEILINGS} with this check, path, ceiling and a reason.`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------
// Command line

/** @param {string[]} argv */
function parseArgs(argv) {
  const opts = { only: /** @type {string[] | null} */ (null), mode: /** @type {string} */ ('check'), ref: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--only') opts.only = (argv[++i] ?? '').split(',').filter(Boolean);
    else if (a === '--against') [opts.mode, opts.ref] = ['against', argv[++i] ?? ''];
    else if (['--lower', '--measure', '--list', '--print-install'].includes(a)) opts.mode = a.slice(2);
    else throw new ToolError(`unknown argument ${a}. Usage: node scripts/check-rules.mjs [--only a,b] [--lower | --measure | --against <ref> | --list | --print-install]`);
  }
  const unknown = (opts.only ?? []).filter((n) => !CHECKS.some((c) => c.name === n));
  if (unknown.length > 0 || (opts.only && opts.only.length === 0)) throw new ToolError(`--only names no known check (${unknown.join(', ')}). Run: node scripts/check-rules.mjs --list`);
  if (opts.mode === 'against' && !opts.ref) throw new ToolError('--against needs a git ref, for example origin/main.');
  return opts;
}


function trackedFiles() {
  const out = runTool('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { install: 'git (https://git-scm.com)' }).stdout;
  return out.split('\0').filter((f) => f && !LEFT_OUT.some((p) => f.startsWith(p)) && existsSync(join(ROOT, f)) && statSync(join(ROOT, f)).isFile());
}

/** @param {Check[]} checks @param {string} mode */
function runChecks(checks, mode) {
  /** @type {Ctx} */
  const ctx = { files: trackedFiles(), tmp: mkdtempSync(join(tmpdir(), 'base-rules-')), cache: new Map() };
  const ceilings = readCeilings();
  const problems = [];
  try {
    for (const check of checks) problems.push(...runCheck(check, ctx, ceilings, mode));
  } finally {
    rmSync(ctx.tmp, { recursive: true, force: true });
  }
  if (mode === 'lower' || mode === 'measure') {
    writeCeilings(ceilings);
    console.log(`\nWrote ${CEILINGS}. Review the diff: a number may only go down unless "exceptions" gives the reason.`);
  }
  return problems;
}

/** @param {Check} check @param {Ctx} ctx @param {Ceilings} ceilings @param {string} mode */
function runCheck(check, ctx, ceilings, mode) {
  const t0 = Date.now();
  const counts = check.measure(ctx);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (mode === 'lower' || mode === 'measure') ceilings.checks[check.name] = newCeiling(counts, ceilings.checks[check.name] ?? {}, mode);
  const found = compare(check, counts, ceilings.checks[check.name]);
  console.log(`${found.length ? 'FAIL' : 'ok  '}  ${check.name.padEnd(21)} ${String(total).padStart(6)} in ${counts.size} files  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  return found;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === 'list') {
    for (const c of CHECKS) console.log(`${c.name.padEnd(21)} ${c.what}`);
    return 0;
  }
  if (opts.mode === 'print-install') {
    const tools = readJson('rules/tools.json');
    for (const name of [...Object.keys(tools.pip), ...Object.keys(tools.go)]) console.log(installCommand(name));
    return 0;
  }
  const problems = opts.mode === 'against' ? againstRef(opts.ref) : runChecks(CHECKS.filter((c) => !opts.only || opts.only.includes(c.name)), opts.mode);
  if (problems.length === 0) return 0;
  console.error(`\n${problems.length} rule${problems.length === 1 ? ' is' : 's are'} broken (${CEILINGS}):`);
  for (const p of problems) console.error(`  ${p}`);
  return 1;
}

try {
  process.exitCode = main();
} catch (err) {
  if (!(err instanceof ToolError)) throw err;
  console.error(`check-rules: ${err.message}`);
  process.exitCode = 2;
}
