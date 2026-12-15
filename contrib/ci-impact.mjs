#!/usr/bin/env node
// The review summary of a change of a folder, for a pipeline (GitHub Actions, GitLab CI, Forgejo) or a person
// before a merge: `base check --on <date>`, `base test`, `base change --from <state>` (what the change widens without a
// new yes, the findings it gains and the ratchet's verdict, the rules gained and lost, the things, needs, code and
// files it changes) and the decision tables compared by counterfactual-diff.mjs, beside this file, written as Markdown
// or JSON. With --post-github-pr it keeps one comment of the pull request up to date with the summary.
//
//   node contrib/ci-impact.mjs -C <folder> --from <state> [--on <date>] [--lang en|fr] [--format markdown|json]
//     [--out <file>] [--fail-on-failure] [--post-github-pr <n> --repo <owner>/<name> [--site <url>]]
//     [--timeout <s>] [--base <path>]
//
// Invariants: GITHUB_TOKEN goes to https://api.github.com, or to this machine (a test server), and to no other host.
// The comment updated is one the token's own identity wrote. Text that comes from the folder reaches the comment
// escaped: it cannot mention a person, open a link, or leave its code span or its table cell.

import { writeFileSync } from "node:fs";

import { fail, oneOf, readWords, runMain, timeoutSeconds, wholeNumber } from "./lib/cli.mjs";
import { isLoopbackUrl, request } from "./lib/net.mjs";
import { factsLinesOf } from "./lib/facts.mjs";
import { DEFAULT_BASE, compareBytes, readEnvelope, refusalFailure } from "./lib/program.mjs";
import { codeSpan, computeCounterfactualDiff, formatCounterfactualMarkdown, markdownText } from "./counterfactual-diff.mjs";

const MODULE_NAME = "ci-impact";
const STICKY_MARKER = "<!-- base-ci-impact -->";
const COMMENTS_PER_PAGE = 100;
const MAX_COMMENT_PAGES = 100;
const GITHUB_API = "https://api.github.com";
// The identity of the GITHUB_TOKEN of a GitHub Actions run, which may not read /user (HTTP 403).
const ACTIONS_LOGIN = "github-actions[bot]";
// An owner or a repository name as GitHub allows it.
const REPO_PART_RE = /^[A-Za-z0-9_.-]+$/;

// The day of the pipeline, in UTC: the date the summary names when --on is not given.
function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

// The envelope of one operation. The state is the person's word, so a refusal ends the module with code 2, under
// the cause the program gave; `base test` refused because the folder is invalid (R03) is a result, shown as such.
// `change --from` exits 1 when the ratchet stops the second state: an answer, with its verdict in `refused`.
/** @param {string} basePath @param {string} folder @param {string[]} args @param {{ invalidIsResult?: boolean }} [opts] */
function baseEnvelope(basePath, folder, args, { invalidIsResult = false } = {}) {
  const envelope = readEnvelope(basePath, folder, args);
  if (envelope.refusal) {
    const code = Array.isArray(envelope.refusal) ? envelope.refusal[0] : envelope.refusal.code;
    if (invalidIsResult && code === "R03") return { exit: 1, refusal: envelope.refusal, result: null };
    throw refusalFailure(envelope, 2);
  }
  return envelope;
}

// The text of one language: English, or French when `fr`.
/** @param {boolean} fr @param {string} en @param {string} frText */
const say = (fr, en, frText) => (fr ? frText : en);

/**
 * An envelope of the program as this module reads it, and a form-3 finding object.
 * @typedef {{ exit: number, refusal: { code: string, cause: string, message: string, argument: string | null } | null, result: any }} Envelope
 * @typedef {{ place: string, code: string, message: string, argument: string | null, repair?: string | null }} FindingLine
 * @typedef {{ day: string, address: string, words: string }} DueItem
 * @typedef {{ checkEnv: Envelope, testEnv: Envelope, changeEnv: Envelope, tableDiff: any, fromRef: string, onDate: string }} Report
 */

/** @param {Report} report @param {string} [lang] */
function renderCiMarkdown(report, lang = "en") {
  const fr = lang === "fr";
  const { checkEnv, changeEnv, tableDiff, fromRef, onDate } = report;
  const allFindings = checkEnv.result?.findings ?? [];
  const errors = allFindings.filter((/** @type {FindingLine} */ f) => String(f.code || "").startsWith("E"));
  const lines = [
    STICKY_MARKER,
    say(fr, `## BASE Impact Review (${codeSpan(fromRef)} -> current state)`, `## Revue d'impact BASE (${codeSpan(fromRef)} -> état courant)`),
    "",
    ...summaryTable(report, fr),
    "",
    ...errorLines(errors, fr),
    ...dueLines(checkEnv.result?.due || [], onDate, fr),
    ...trustLines(changeEnv.result?.trust || [], fr),
    ...ratchetLines(changeEnv.result || {}, fr),
    ...reachLines(changeEnv.result || {}, fromRef, fr),
    ...fileLines(changeEnv.result?.files || [], fr),
    formatCounterfactualMarkdown(tableDiff, lang).trimEnd(),
    "",
  ];
  return lines.join("\n");
}

// One row of the summary table.
/** @param {string} call @param {string} verdict @param {string} detail */
const tableRow = (call, verdict, detail) => "| " + call + " | **" + verdict + "** | " + detail + " |";

// The detail of `base test`: the examples that passed, and those that did not run (a tool whose level asks for an
// allowance), which neither passed nor failed.
/** @param {Envelope} testEnv @param {boolean} fr */
function testDetail(testEnv, fr) {
  const refCode = (r) => (Array.isArray(r) ? r[0] : r?.code);
  if (testEnv.refusal && refCode(testEnv.refusal) === "R03") return say(fr, "skipped (invalid folder state)", "non exécuté (dossier invalide)");
  const counted = `${testEnv.result?.passed ?? 0}/${testEnv.result?.tool_examples ?? 0}`;
  const notRun = testEnv.result?.not_executed ?? 0;
  const passed = say(fr, counted + " tool example(s) passed", counted + " exemple(s) d'outil réussis");
  return notRun > 0 ? passed + say(fr, ", " + notRun + " not executed", ", " + notRun + " non exécuté(s)") : passed;
}

// The table of the three calls and their verdicts.
/** @param {Report} report @param {boolean} fr */
function summaryTable({ checkEnv, testEnv, changeEnv, fromRef, onDate }, fr) {
  const allFindings = checkEnv.result?.findings ?? [];
  const errors = allFindings.filter((/** @type {FindingLine} */ f) => String(f.code || "").startsWith("E")).length;
  const notices = allFindings.filter((/** @type {FindingLine} */ f) => String(f.code || "").startsWith("N")).length;
  const due = (checkEnv.result?.due || []).length;
  const testPass = !(testEnv.refusal && (Array.isArray(testEnv.refusal) ? testEnv.refusal[0] : testEnv.refusal.code) === "R03") && testEnv.exit === 0;
  const pass = say(fr, "PASS", "OK");
  const failed = say(fr, "FAIL", "ÉCHEC");
  return [
    say(fr, "| Check | Status | Detail |", "| Contrôle | Statut | Détail |"),
    "| --- | --- | --- |",
    tableRow(
      codeSpan(`base check --on ${onDate}`),
      checkEnv.exit === 0 ? pass : failed,
      say(fr, `${errors} error(s), ${notices} notice(s), ${due} due item(s)`, `${errors} erreur(s), ${notices} remarque(s), ${due} échéance(s)`),
    ),
    tableRow("`base test`", testPass ? pass : failed, testDetail(testEnv, fr)),
    tableRow(
      codeSpan(`base change --from ${fromRef}`),
      changeEnv.exit === 0 ? pass : say(fr, "STOPPED", "ARRÊTÉ"),
      changeDetail(changeEnv.result || {}, fr),
    ),
  ];
}

// The detail of `base change --from`: the findings gained and gone, and the differences of trust.
/** @param {{ findings?: { gained: FindingLine[], gone: FindingLine[] }, trust?: object[] }} result @param {boolean} fr */
function changeDetail({ findings = { gained: [], gone: [] }, trust = [] }, fr) {
  const [gained, gone, widened] = [findings.gained.length, findings.gone.length, trust.length];
  return say(fr, `${gained} new finding(s), ${gone} gone, ${widened} trust difference(s)`, `${gained} nouveau(x) constat(s), ${gone} disparu(s), ${widened} écart(s) de confiance`);
}

/** @param {FindingLine[]} errors @param {boolean} fr */
function errorLines(errors, fr) {
  if (errors.length === 0) return [];
  const out = [say(fr, "### Format or view errors", "### Erreurs de format ou de pages"), ""];
  for (const { place, code, message: msg, argument: arg } of errors) {
    out.push(`- ${codeSpan(place)} **${markdownText(code)}**: ${markdownText(msg)}${arg ? ` (${codeSpan(arg)})` : ""}`);
  }
  return [...out, ""];
}

/** @param {DueItem[]} dueItems @param {string} onDate @param {boolean} fr */
function dueLines(dueItems, onDate, fr) {
  if (dueItems.length === 0) return [];
  const out = [say(fr, `### Items due on or before ${onDate}`, `### Échéances dues au ${onDate}`), ""];
  for (const { day: dueDate, address: addr, words } of dueItems) {
    out.push(`- ${codeSpan(addr)} (${markdownText(dueDate)})${words ? `: ${markdownText(words)}` : ""}`);
  }
  return [...out, ""];
}

// Each difference that widens what can happen without a new yes, in the program's sentence (member `trust`).
/** @param {{ class: string, text: string }[]} trust @param {boolean} fr */
function trustLines(trust, fr) {
  if (trust.length === 0) return [];
  const out = [say(fr, "### What the change widens without a new yes", "### Ce que le changement permet sans nouvel accord"), ""];
  for (const { class: cls, text } of trust) out.push(`- ${codeSpan(cls)}: ${markdownText(text)}`);
  return [...out, ""];
}

// The findings the second state gains and loses (member `findings`), and the ratchet's verdict (member `refused`).
/** @param {{ findings?: { gained: FindingLine[], gone: FindingLine[] }, refused?: string | null }} result @param {boolean} fr */
function ratchetLines({ findings = { gained: [], gone: [] }, refused = null }, fr) {
  if (findings.gained.length === 0 && findings.gone.length === 0 && refused === null) return [];
  const out = [say(fr, "### Findings and the ratchet", "### Constats et cliquet"), ""];
  if (refused !== null) out.push(say(fr, `The ratchet stops this change (${codeSpan(refused)}).`, `Le cliquet arrête ce changement (${codeSpan(refused)}).`), "");
  if (findings.gained.length > 0) {
    out.push(say(fr, "**New findings:**", "**Nouveaux constats:**"));
    for (const { place, code, message: msg, argument: arg, repair } of findings.gained) {
      const fix = repair && repair !== msg ? ` ${say(fr, "Repair", "Réparation")}: ${markdownText(repair)}` : "";
      out.push(`- ${codeSpan(place)} **${markdownText(code)}**: ${markdownText(msg)}${arg ? ` (${codeSpan(arg)})` : ""}${fix}`);
    }
  }
  if (findings.gone.length > 0) out.push(say(fr, `- Findings gone: **${findings.gone.length}**.`, `- Constats disparus: **${findings.gone.length}**.`));
  return [...out, ""];
}

// The delivery targets of each rule a change gains or loses, from the member `reach` ({x, gained, lost} per target).
/** @param {{ x: string, gained: string[], lost: string[] }[]} reach @param {"gained" | "lost"} side */
function targetsByRule(reach, side) {
  /** @type {Map<string, string[]>} */
  const byRule = new Map();
  for (const row of reach) for (const rule of row[side] || []) byRule.set(rule, [...(byRule.get(rule) || []), row.x]);
  return byRule;
}

/** @param {Map<string, string[]>} byRule @param {boolean} fr */
function ruleRows(byRule, fr) {
  const rows = [];
  for (const [rule, targets] of [...byRule].sort(([a], [b]) => compareBytes(a, b))) {
    const shown = targets.slice(0, 5).map(codeSpan).join(", ");
    const rest = targets.length - 5;
    const more = rest > 0 ? say(fr, " and " + rest + " more", " et " + rest + " de plus") : "";
    rows.push(`- ${codeSpan(rule)}: ${targets.length} ${say(fr, "target(s)", "cible(s)")} (${shown}${more})`);
  }
  return rows;
}

// The reach block of `change --from`: rules, things, needs, code and references.
/** @param {any} result @param {string} fromRef @param {boolean} fr */
function reachLines(result, fromRef, fr) {
  const out = [say(fr, "### Rule delivery & structural impact", "### Impact sur la livraison des règles"), ""];
  if (fromRef.startsWith("facts:")) {
    out.push(
      say(
        fr,
        "One of the two states is a facts text: the changed lines of each thing and the files are not compared.",
        "L'un des deux états est un texte de faits: les lignes modifiées de chaque élément et les fichiers ne sont pas comparés.",
      ),
      "",
    );
  }
  const reach = result.reach || [];
  const lost = targetsByRule(reach, "lost");
  const gained = targetsByRule(reach, "gained");
  if (lost.size > 0) out.push(say(fr, "**Rules no longer delivered:**", "**Règles retirées:**"), ...ruleRows(lost, fr), "");
  if (gained.size > 0) out.push(say(fr, "**Rules newly delivered:**", "**Nouvelles règles livrées:**"), ...ruleRows(gained, fr), "");
  const facts = structuralLines(result, fr);
  if (lost.size === 0 && gained.size === 0 && facts.length === 0) {
    out.push(say(fr, "No changes to rule delivery, things, or `need` digests.", "Aucun changement dans la livraison des règles, les éléments ou les empreintes `need`."));
  }
  return [...out, ...facts, ""];
}

/** @param {any} result @param {boolean} fr */
function structuralLines(result, fr) {
  const things = result.things || {};
  const n = (/** @type {unknown[] | undefined} */ list) => (list || []).length;
  const out = [];
  if (n(things.added) + n(things.changed) + n(things.removed) + n(things.moved) > 0) {
    out.push(
      say(
        fr,
        `- Things added: **${n(things.added)}**, changed: **${n(things.changed)}**, removed: **${n(things.removed)}**, moved: **${n(things.moved)}**.`,
        `- Éléments ajoutés: **${n(things.added)}**, modifiés: **${n(things.changed)}**, retirés: **${n(things.removed)}**, déplacés: **${n(things.moved)}**.`,
      ),
    );
  }
  if (n(things.no_longer_offered) > 0) out.push(`${say(fr, "- Ways of working no longer offered", "- Manières de travailler plus proposées")}: ${things.no_longer_offered.map(codeSpan).join(", ")}`);
  if (n(things.offered_again) > 0) out.push(`${say(fr, "- Ways of working offered again", "- Manières de travailler proposées à nouveau")}: ${things.offered_again.map(codeSpan).join(", ")}`);
  if (n(things.examples_added) + n(things.examples_removed) > 0) {
    out.push(say(fr, `- Example lines added: **${n(things.examples_added)}**, removed: **${n(things.examples_removed)}**.`, `- Lignes d'exemple ajoutées: **${n(things.examples_added)}**, retirées: **${n(things.examples_removed)}**.`));
  }
  if (n(result.needs) > 0) out.push(say(fr, `- \`need\` digests changed: **${n(result.needs)}** way(s) of working.`, `- Empreintes \`need\` modifiées: **${n(result.needs)}** manière(s) de travailler.`));
  if (n(result.code) > 0) out.push(`${say(fr, "- Code changed", "- Code modifié")}: ${result.code.map(codeSpan).join(", ")}`);
  const broken = n(result.references?.broken);
  if (broken > 0) out.push(say(fr, `- References broken: **${broken}**.`, `- Références cassées: **${broken}**.`));
  return out;
}

// The files whose bytes differ (member `files`), with the lines added and removed.
/** @param {{ path: string, added: number, removed: number }[]} files @param {boolean} fr */
function fileLines(files, fr) {
  if (files.length === 0) return [];
  return [say(fr, "### Files", "### Fichiers"), "", ...files.map((f) => `- ${codeSpan(f.path)}: +${Number(f.added)} -${Number(f.removed)}`), ""];
}

// The login of the token's identity. The GITHUB_TOKEN of an Actions run may not read /user and answers 403: its
// comments are written by github-actions[bot]. Any other refusal is reported, since the comment to update could
// not be told from a comment someone else planted.
async function tokenLogin({ apiBase, headers, timeoutSeconds }) {
  const answer = await request(`${apiBase}/user`, { method: "GET", headers }, timeoutSeconds);
  if (answer.status === 403) return ACTIONS_LOGIN;
  if (!isOk(answer)) fail(3, "github", `GET /user failed with HTTP ${answer.status}`);
  const login = jsonOrNull(answer.text)?.login;
  if (typeof login !== "string" || login === "") fail(3, "github", "GET /user gave no login");
  return login;
}

// The comment this module keeps up to date on the pull request, or null: the first one written by `login` that
// carries the marker. Anyone who may comment can write the marker, so the author decides. Every page is asked by
// its number: no address given by the server is followed, so the token goes to the configured host only.
async function findStickyComment({ apiBase, repo, prNumber, headers, timeoutSeconds, login }) {
  for (let page = 1; page <= MAX_COMMENT_PAGES; page++) {
    const listUrl = `${apiBase}/repos/${repo}/issues/${prNumber}/comments?per_page=${COMMENTS_PER_PAGE}&page=${page}`;
    const listRes = await request(listUrl, { method: "GET", headers }, timeoutSeconds);
    if (!isOk(listRes)) fail(3, "github", `GET comments (page ${page}) failed with HTTP ${listRes.status}`);
    const comments = jsonOrNull(listRes.text);
    if (!Array.isArray(comments)) fail(3, "github", `GET comments (page ${page}) gave no JSON array`);
    const found = comments.find(
      (c) => c && typeof c.body === "string" && c.body.includes(STICKY_MARKER) && c.id && c.user?.login === login,
    );
    if (found) return found;
    if (comments.length < COMMENTS_PER_PAGE) return null;
  }
  return fail(
    3,
    "github",
    `pull request ${prNumber} has more than ${MAX_COMMENT_PAGES * COMMENTS_PER_PAGE} comments and none is the summary; nothing was posted`,
  );
}

function isOk(answer) {
  return answer.status >= 200 && answer.status < 300;
}

function jsonOrNull(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// `apiBase` was checked by `main` against the invariant of the header before any request.
async function postGithubStickyComment({ apiBase, repo, prNumber, token, body, timeoutSeconds }) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "base-contrib/ci-impact",
  };
  const login = await tokenLogin({ apiBase, headers, timeoutSeconds });
  const existing = await findStickyComment({ apiBase, repo, prNumber, headers, timeoutSeconds, login });

  if (existing) {
    const patchUrl = `${apiBase}/repos/${repo}/issues/comments/${existing.id}`;
    const patchRes = await request(patchUrl, { method: "PATCH", headers, body: JSON.stringify({ body }) }, timeoutSeconds);
    if (!isOk(patchRes)) fail(3, "github", `PATCH comment failed with HTTP ${patchRes.status}`);
    return { action: "updated", id: existing.id };
  }

  const postUrl = `${apiBase}/repos/${repo}/issues/${prNumber}/comments`;
  const postRes = await request(postUrl, { method: "POST", headers, body: JSON.stringify({ body }) }, timeoutSeconds);
  if (!isOk(postRes)) fail(3, "github", `POST comment failed with HTTP ${postRes.status}`);
  return { action: "created", id: jsonOrNull(postRes.text)?.id ?? null };
}

// `<owner>/<name>` in GitHub's characters, neither part `.` nor `..`: both are spliced into API paths.
function isRepoName(repo) {
  const parts = repo.split("/");
  return parts.length === 2 && parts.every((p) => REPO_PART_RE.test(p) && p !== "." && p !== "..");
}

function parseArgs(argv) {
  const words = readWords(argv, {
    "-C": "value",
    "--from": "value",
    "--on": "value",
    "--lang": "value",
    "--format": "value",
    "--out": "value",
    "--fail-on-failure": "switch",
    "--timeout": "value",
    "--post-github-pr": "value",
    "--repo": "value",
    "--site": "value",
    "--base": "value",
  });
  if (words["--from"] === undefined) fail(2, "usage", "missing required --from <rev:...|dir:...|facts:...>");
  const onDate = words["--on"] ?? todayIsoDate();
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(onDate)) fail(2, "usage", `invalid date ${onDate}`);
  const repo = words["--repo"] ?? null;
  if (repo !== null && !isRepoName(repo)) {
    fail(2, "usage", `invalid --repo ${repo} (<owner>/<name>, letters, digits, '-', '_' and '.')`);
  }
  const prNumber = words["--post-github-pr"] === undefined ? null : wholeNumber("--post-github-pr", words["--post-github-pr"]);
  if (prNumber !== null && !repo) fail(2, "usage", "--post-github-pr requires --repo <owner>/<name>");
  // The repository and the site name where the comment goes: without a pull request, nothing would go there.
  const unposted = ["--repo", "--site"].filter((word) => words[word] !== undefined);
  if (prNumber === null && unposted.length > 0) fail(2, "usage", `${unposted.join(", ")} does not apply without --post-github-pr`);
  const apiBase = (words["--site"] ?? GITHUB_API).replace(/\/+$/, "");
  if (apiBase !== GITHUB_API && !isLoopbackUrl(apiBase)) {
    fail(2, "site", "GITHUB_TOKEN may only be sent to https://api.github.com or a loopback test server");
  }
  return {
    root: words["-C"] ?? null,
    fromRef: words["--from"],
    onDate,
    lang: oneOf("--lang", words["--lang"] ?? "en", ["en", "fr"]),
    format: oneOf("--format", words["--format"] ?? "markdown", ["markdown", "json"]),
    outFile: words["--out"] ?? null,
    // Code 1 when `check` or `test` did not pass, or the ratchet stops the change, once the summary is written.
    failOnFailure: words["--fail-on-failure"] === true,
    timeoutSeconds: timeoutSeconds(words["--timeout"]),
    prNumber,
    repo,
    apiBase,
    basePath: words["--base"] ?? DEFAULT_BASE,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.prNumber !== null && !process.env.GITHUB_TOKEN) {
    fail(2, "no key", "GITHUB_TOKEN");
  }

  const checkEnv = baseEnvelope(opts.basePath, opts.root, ["check", "--on", opts.onDate]);
  const testEnv = baseEnvelope(opts.basePath, opts.root, ["test"], { invalidIsResult: true });
  const changeEnv = baseEnvelope(opts.basePath, opts.root, ["change", "--from", opts.fromRef]);
  const beforeFacts = factsLinesOf(baseEnvelope(opts.basePath, opts.root, ["--state", opts.fromRef, "facts"]), `facts --state ${opts.fromRef}`);
  const afterFacts = factsLinesOf(baseEnvelope(opts.basePath, opts.root, ["facts"]), "facts");
  const tableDiff = computeCounterfactualDiff(beforeFacts, afterFacts);

  const report = {
    fromRef: opts.fromRef,
    onDate: opts.onDate,
    checkEnv,
    testEnv,
    changeEnv,
    tableDiff,
  };

  const markdown = renderCiMarkdown(report, opts.lang);
  let githubComment = null;
  if (opts.prNumber !== null) {
    githubComment = await postGithubStickyComment({
      apiBase: opts.apiBase,
      repo: opts.repo,
      prNumber: opts.prNumber,
      token: process.env.GITHUB_TOKEN,
      body: markdown,
      timeoutSeconds: opts.timeoutSeconds,
    });
  }

  const rendered =
    opts.format === "json"
      ? JSON.stringify({
          check_exit: checkEnv.exit,
          test_exit: testEnv.exit,
          change_exit: changeEnv.exit,
          change: changeEnv.result,
          counterfactual: tableDiff,
          markdown,
          github_comment: githubComment,
        }) + "\n"
      : markdown;

  if (opts.outFile) {
    writeFileSync(opts.outFile, rendered, "utf8");
  } else {
    process.stdout.write(rendered);
  }

  // exitCode, not exit(): the summary written to a pipe must reach its end first.
  if (opts.failOnFailure && (checkEnv.exit !== 0 || testEnv.exit !== 0 || changeEnv.exit !== 0)) process.exitCode = 1;
}

runMain(import.meta.url, MODULE_NAME, main);
