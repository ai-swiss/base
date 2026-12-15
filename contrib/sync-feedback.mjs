#!/usr/bin/env node
// Sync between the feedback items of a folder and a tracker (7.3 and 8.10 of specs/program.md). It writes to
// the folder only through the program, as one change: `base change --edits -` prints it and gives its witness, then
// `base keep <witness> --edits -` writes it. It keeps nothing that needs a person's yes beyond these edits: a change
// that would be the first agreement of the folder, or that widens what can happen without a new yes, is left for a
// person. The program never starts it.
//
// Directions. The open or closed state goes both ways. The text of an item (title, body, severity) goes from the
// file to the tracker, and only when the file changed since the last sync: the meta line `external-text` holds the
// digest of the text both sides had then. A tracker edit made since is reported (`tracker text`), not overwritten;
// when both sides changed, the item is reported as a `conflict` and nothing is sent. Issues with no item are pulled
// into new files.
//
//   node contrib/sync-feedback.mjs -C <folder> --tracker <github|jira|linear> [--repo <owner>/<name>]
//     [--site <address>] [--user <account>] [--project <key>] [--issue-type <name>] [--team <key>] [--label <name>]
//     [--dry-run | --review <file>] [--timeout <seconds>] [--base <path>]
// --review changes nothing in the tracker nor in the folder: it writes the edit lines to <file>, prints them with
// `base change --edits <file>`, and prints the `base keep` that writes them, so that a person reads what a scheduled
// run would bring into the folder.
// `--repo` goes with github; `--site`, `--user`, `--project` and `--issue-type` (the type of the issues it creates,
// `Task` when absent) with jira; `--team` with linear. The key comes from
// GITHUB_TOKEN, JIRA_API_TOKEN or LINEAR_API_KEY. Without --base it runs dist/base.mjs beside contrib/.
//
// Invariants: the key of github and linear goes to api.github.com or api.linear.app, or to this machine (a test
// server), and to no other host; `base` and `git` get the environment of lib/program.mjs, with no key in it.

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { Failure, fail, oneOf, readWords, runMain, timeoutSeconds } from "./lib/cli.mjs";
import { factsLinesOf, namedRows } from "./lib/facts.mjs";
import { isLoopbackUrl, request } from "./lib/net.mjs";
import {
  DEFAULT_BASE,
  GIT_TIMEOUT_SECONDS,
  programEnv,
  readEnvelope,
  refusalFailure,
  resolveProgram,
  runBase,
  runFailure,
  scrubEnv,
} from "./lib/program.mjs";

const MODULE_NAME = "sync-feedback";
const VALID_SEVERITIES = new Set(["low", "medium", "high"]);
const ISSUES_PER_PAGE = 100;
const MAX_LIST_PAGES = 50;

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {Record<string, any>} */
  const words = readWords(argv, {
    "-C": "value",
    "--tracker": "value",
    "--repo": "value",
    "--site": "value",
    "--user": "value",
    "--project": "value",
    "--issue-type": "value",
    "--team": "value",
    "--label": "value",
    "--dry-run": "switch",
    "--review": "value",
    "--timeout": "value",
    "--base": "value",
  });
  const root = words["-C"] ?? null;
  if (!root) fail(2, "usage", "missing required option -C <folder>");
  if (words["--tracker"] === undefined) fail(2, "usage", "missing required option --tracker");
  const tracker = oneOf("--tracker", words["--tracker"], ["github", "jira", "linear"]);
  const repo = words["--repo"] ?? null;
  const site = words["--site"] ?? null;
  const user = words["--user"] ?? null;
  const project = words["--project"] ?? null;
  const team = words["--team"] ?? null;
  const issueType = words["--issue-type"] ?? null;
  if (issueType !== null && (issueType.trim() === "" || /[\r\n]/.test(issueType))) fail(2, "usage", "invalid --issue-type (a name on one line)");
  const basePath = words["--base"] ?? DEFAULT_BASE;
  if (basePath === "") fail(2, "usage", "empty --base path");

  if (words["--dry-run"] === true && words["--review"] !== undefined) fail(2, "usage", "give --dry-run or --review, not both");
  if (tracker === "github") {
    if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) || repo.split("/").some((part) => part === "." || part === "..")) {
      fail(2, "usage", "github tracker requires --repo <owner>/<name>");
    }
    if (user !== null || project !== null || team !== null || issueType !== null) {
      fail(2, "usage", "--user, --project, --issue-type and --team do not apply to github");
    }
    if (site !== null && !isLoopbackUrl(site)) {
      fail(2, "usage", "github token is only sent to api.github.com (or loopback for testing)");
    }
  } else if (tracker === "jira") {
    if (!site || !user || !project) {
      fail(2, "usage", "jira tracker requires --site, --user and --project");
    }
    let siteUrl;
    try {
      siteUrl = new URL(site);
    } catch {
      fail(2, "usage", `invalid --site URL: ${site}`);
    }
    // Basic credentials travel in clear over http: only a test server on this machine may be reached that way.
    if (siteUrl.protocol !== "https:" && !(siteUrl.protocol === "http:" && isLoopbackUrl(site))) {
      fail(2, "usage", `jira --site must be https (http only for this machine): ${site}`);
    }
    if (repo !== null || team !== null) {
      fail(2, "usage", "--repo and --team do not apply to jira");
    }
  } else {
    if (!team) {
      fail(2, "usage", "linear tracker requires --team <key>");
    }
    if (repo !== null || user !== null || project !== null || issueType !== null) {
      fail(2, "usage", "--repo, --user, --project and --issue-type do not apply to linear");
    }
    if (site !== null && !isLoopbackUrl(site)) {
      fail(2, "usage", "linear key is only sent to api.linear.app (or loopback for testing)");
    }
  }

  return {
    root,
    tracker,
    repo,
    site,
    user,
    project,
    issueType: issueType ?? "Task",
    team,
    label: words["--label"] ?? "base-feedback",
    // --review changes the tracker no more than --dry-run does.
    dryRun: words["--dry-run"] === true || words["--review"] !== undefined,
    reviewFile: words["--review"] ?? null,
    basePath,
    timeoutSeconds: timeoutSeconds(words["--timeout"]),
  };
}

function resolveTrackerKey(tracker, env) {
  if (tracker === "github") {
    const k = env.GITHUB_TOKEN || "";
    if (!k) fail(2, "no key", "GITHUB_TOKEN");
    return k;
  }
  if (tracker === "jira") {
    const k = env.JIRA_API_TOKEN || "";
    if (!k) fail(2, "no key", "JIRA_API_TOKEN");
    return k;
  }
  const k = env.LINEAR_API_KEY || "";
  if (!k) fail(2, "no key", "LINEAR_API_KEY");
  return k;
}

// The short commit of the folder, or null where there is none to give (no git, not a repository). git is found by
// resolveProgram: one inside the folder ends the module with code 2 and is never started.
function getGitShortCommit(root) {
  const git = resolveProgram("git", root);
  if (git.fault === "inside the folder") {
    fail(2, "input", `git lies inside the folder, so it is not started: ${git.found}; put a git outside the folder first in PATH`);
  }
  if (git.path === null) return null;
  const res = spawnSync(git.path, ["-C", root, "rev-parse", "--short", "HEAD"], {
    encoding: "utf8",
    env: programEnv(scrubEnv(process.env), root),
    timeout: GIT_TIMEOUT_SECONDS * 1000,
  });
  if (!res.error && res.status === 0 && res.stdout.trim()) {
    return res.stdout.trim();
  }
  return null;
}

export function formatHeaderValue(value) {
  const str = String(value);
  if (str.includes("\n") || str.includes("\r")) {
    throw new Error("header value cannot contain line breaks");
  }
  const forbiddenStart = new Set([
    " ",
    "\t",
    "`",
    '"',
    "'",
    "[",
    "]",
    "{",
    "}",
    ">",
    "|",
    "*",
    "&",
    "!",
    "%",
    "@",
    "#",
    ",",
    "-",
    "?",
  ]);
  const isPlain =
    str.length > 0 &&
    !forbiddenStart.has(str[0]) &&
    !str.includes('"') &&
    !str.includes("\\") &&
    !str.includes(": ") &&
    !str.includes(" #") &&
    !str.endsWith(":") &&
    !str.endsWith(" ") &&
    !str.endsWith("\t");
  if (isPlain) return str;
  return `"${str.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function slugify(text) {
  const folded = String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const slug = folded
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "item";
}

export function computeFeedbackId(reported, reporter, about, title, takenPrefixes) {
  const day = String(reported).replace(/-/g, "");
  const payload = `${reported}\n${reporter}\n${about}\n${title}`;
  const hhhh = createHash("sha256").update(payload, "utf8").digest("hex").slice(0, 4);
  const baseId = `fb-${day}-${hhhh}`;
  let candidate = baseId;
  let suffix = 2;
  while (takenPrefixes.has(candidate)) {
    candidate = `${baseId}-${suffix++}`;
  }
  takenPrefixes.add(candidate);
  return candidate;
}

/**
 * The digest of the text of an item as both sides hold it: its title, its severity and its body, one per line. It
 * is what `external-text` records of the last sync.
 */
export function textDigest({ title, severity, body }) {
  const text = `${String(title).trim()}\n${severity}\n${String(body).replace(/\r\n/g, "\n").trim()}`;
  return `sha256:${createHash("sha256").update(text, "utf8").digest("hex")}`;
}

// A GitHub issue address compared without the case of owner and name, which GitHub ignores; any other reference
// is compared as written.
function refKey(ref) {
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/([0-9]+)$/i.exec(String(ref));
  return m ? `github:${m[1].toLowerCase()}/${m[2].toLowerCase()}#${m[3]}` : String(ref);
}

function parseMarkdownItem(text) {
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  let idx = 0;
  if (lines[0] === "---") {
    idx = 1;
    while (idx < lines.length && lines[idx] !== "---") idx++;
    if (idx < lines.length) idx++;
  }
  const belowHeader = lines.slice(idx);
  let title = "";
  let bodyStart = 0;
  for (let i = 0; i < belowHeader.length; i++) {
    const m = belowHeader[i].match(/^#\s+(.*)$/);
    if (m) {
      title = m[1].trim();
      bodyStart = i + 1;
      break;
    }
    if (belowHeader[i].trim() !== "") {
      break;
    }
  }
  const body = belowHeader.slice(bodyStart).join("\n").trim();
  return { title, body };
}

function loadFolderItems(basePath, root) {
  // The folder is the person's word: a refusal of the program (a folder that is not declared, one that holds no
  // state) ends the module with code 2, under the cause the program gave.
  const envelope = readEnvelope(basePath, root, ["facts"]);
  if (envelope.refusal) throw refusalFailure(envelope, 2);
  const rows = factsLinesOf(envelope, "facts");

  const infoFiles = new Set();
  const allFeedbackFiles = new Set();
  const metaByFile = new Map();
  const titleByFile = new Map();

  let named;
  try {
    named = namedRows(rows);
  } catch (err) {
    throw new Failure(3, "base", err.message);
  }
  for (const row of named) {
    if (row.relation === "file") {
      if (row.path.startsWith("feedback/") && row.path.endsWith(".md")) {
        allFeedbackFiles.add(row.path);
        if (row.kind === "information") infoFiles.add(row.path);
      }
    } else if (row.relation === "meta") {
      if (row.address.startsWith("feedback/")) {
        let m = metaByFile.get(row.address);
        if (!m) {
          m = new Map();
          metaByFile.set(row.address, m);
        }
        m.set(row.key, row.value);
      }
    } else if (row.relation === "field" && row.token === "title") {
      if (!titleByFile.has(row.address)) titleByFile.set(row.address, row.value ?? "");
    }
  }

  const takenPrefixes = new Set();
  for (const f of allFeedbackFiles) {
    const base = f.slice("feedback/".length);
    const m = base.match(/^(fb-[0-9]{8}-[0-9a-f]{4}(?:-[0-9]+)?)-/);
    if (m) takenPrefixes.add(m[1]);
  }

  const items = [];
  for (const path of [...infoFiles].sort()) {
    const meta = metaByFile.get(path);
    if (!meta || !meta.has("id") || !meta.has("status")) continue;
    const rawText = readFileSync(join(root, path), "utf8");
    const parsed = parseMarkdownItem(rawText);
    const id = meta.get("id");
    takenPrefixes.add(id);
    items.push({
      path,
      id,
      reported: meta.get("reported") || "",
      reporter: meta.get("reporter") || "",
      severity: VALID_SEVERITIES.has(meta.get("severity")) ? meta.get("severity") : "medium",
      status: meta.get("status"),
      externalRef: meta.get("external-ref") || null,
      externalState: meta.get("external-state") || null,
      externalText: meta.get("external-text") || null,
      title: parsed.title || titleByFile.get(path) || id,
      body: parsed.body,
    });
  }

  return { items, takenPrefixes };
}

function formatIssueBody(item) {
  const trailer = `BASE feedback ${item.id}`;
  return item.body ? `${item.body}\n\n${trailer}` : trailer;
}

function stripFeedbackTrailer(body) {
  return String(body || "")
    .replace(/\r\n/g, "\n")
    .replace(/\n*BASE feedback [^\n]+\s*$/, "")
    .trim();
}

function extractSeverityFromLabels(labels) {
  for (const name of labels) {
    if (typeof name === "string" && name.startsWith("severity:")) {
      const val = name.slice("severity:".length).toLowerCase();
      if (VALID_SEVERITIES.has(val)) return val;
    }
  }
  return "medium";
}

function extractAdfText(node) {
  if (typeof node === "string") return node;
  if (!node || typeof node !== "object") return "";
  if (typeof node.text === "string") return node.text;
  if (Array.isArray(node.content)) {
    const sep = node.type === "doc" ? "\n\n" : node.type === "paragraph" ? "" : "\n";
    return node.content.map(extractAdfText).filter(Boolean).join(sep);
  }
  return "";
}

// One request to a tracker, bounded in time, body included (lib/net.mjs). A request that got no answer is the
// failure `network`; an answer outside 2xx is an error that names its status, which the caller reports as `tracker`.
async function fetchJsonWithHeaders(url, options, timeoutSeconds) {
  const answer = await request(url, options, timeoutSeconds);
  if (answer.status < 200 || answer.status >= 300) {
    throw Object.assign(new Error(`http ${answer.status}`), { status: answer.status });
  }
  if (!answer.text) return { data: null, headers: answer.headers };
  try {
    return { data: JSON.parse(answer.text), headers: answer.headers };
  } catch {
    throw new Error("reply is not valid JSON");
  }
}

async function fetchJson(url, options, timeoutSeconds) {
  return (await fetchJsonWithHeaders(url, options, timeoutSeconds)).data;
}

// A listing that still announces a page after the last one read is refused: the items whose issue
// lies beyond it would find no match and be taken for items the tracker never saw.
function tooManyIssues(label) {
  return new Error(
    `more than ${MAX_LIST_PAGES * ISSUES_PER_PAGE} issues carry the label ${label}; nothing was changed, narrow the label`,
  );
}

// The day an issue was created feeds the identifier of the item pulled from it: a day invented
// here would give the same issue another identifier on another day.
function creationDay(value, ref) {
  const day = typeof value === "string" ? value.slice(0, 10) : "";
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)) throw new Error(`tracker issue ${ref} has no creation date`);
  return day;
}

function createGithubClient({ repo, site, label, token, timeoutSeconds }) {
  const request = (url, options) => fetchJson(url, options, timeoutSeconds);
  const apiBase = (site || "https://api.github.com").replace(/\/+$/, "");
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "base-contrib/sync-feedback",
  };

  // The address GitHub gives the issue, so that a --repo typed in another case, or a renamed repository, keeps its
  // references; the address made from --repo only when the answer has none.
  function refFor(number, htmlUrl) {
    if (typeof htmlUrl === "string" && /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/[0-9]+$/.test(htmlUrl)) return htmlUrl;
    return `https://github.com/${repo}/issues/${number}`;
  }

  return {
    async listIssues() {
      const all = [];
      let nextUrl = `${apiBase}/repos/${repo}/issues?state=all&labels=${encodeURIComponent(label)}&per_page=${ISSUES_PER_PAGE}`;
      const apiOrigin = new URL(apiBase).origin;
      for (let page = 0; nextUrl; page++) {
        if (page === MAX_LIST_PAGES) throw tooManyIssues(label);
        const parsedNext = new URL(nextUrl);
        if (parsedNext.origin !== apiOrigin) {
          throw new Error(`refused cross-origin Link pagination URL: ${parsedNext.origin} !== ${apiOrigin}`);
        }
        const { data, headers: replyHeaders } = await fetchJsonWithHeaders(nextUrl, { method: "GET", headers }, timeoutSeconds);
        if (!Array.isArray(data)) throw new Error("github reply is not an array");
        all.push(...data);
        const link = replyHeaders.get("link") || "";
        const m = /<([^>]+)>;\s*rel="next"/.exec(link);
        nextUrl = m ? m[1] : null;
      }
      return all
        .filter((iss) => !iss.pull_request)
        .map((iss) => {
          const labelNames = Array.isArray(iss.labels)
            ? iss.labels.map((l) => (typeof l === "string" ? l : l.name)).filter(Boolean)
            : [];
          return {
            ref: refFor(iss.number, iss.html_url),
            remoteId: String(iss.number),
            title: String(iss.title || ""),
            body: String(iss.body || ""),
            closed: iss.state === "closed",
            notPlanned: iss.state_reason === "not_planned",
            created: creationDay(iss.created_at, refFor(iss.number, iss.html_url)),
            reporter: String(iss.user?.login || "unknown"),
            labels: labelNames,
            severity: extractSeverityFromLabels(labelNames),
          };
        });
    },

    async createIssue({ title, body, severity }) {
      const labels = [label, `severity:${severity}`];
      const data = await request(`${apiBase}/repos/${repo}/issues`, {
        method: "POST",
        headers,
        body: JSON.stringify({ title, body, labels }),
      });
      return { ref: refFor(data.number, data.html_url), remoteId: String(data.number) };
    },

    async closeIssue(issue, comment) {
      if (comment) {
        await request(`${apiBase}/repos/${repo}/issues/${issue.remoteId}/comments`, {
          method: "POST",
          headers,
          body: JSON.stringify({ body: comment }),
        });
      }
      await request(`${apiBase}/repos/${repo}/issues/${issue.remoteId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ state: "closed" }),
      });
    },

    async reopenIssue(issue) {
      await request(`${apiBase}/repos/${repo}/issues/${issue.remoteId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ state: "open" }),
      });
    },

    async updateIssueText(issue, { title, body, severity }) {
      const kept = issue.labels.filter((l) => !l.startsWith("severity:"));
      if (!kept.includes(label)) kept.push(label);
      kept.push(`severity:${severity}`);
      await request(`${apiBase}/repos/${repo}/issues/${issue.remoteId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ title, body, labels: kept }),
      });
    },
  };
}

function createJiraClient({ site, user, project, issueType, label, token, timeoutSeconds }) {
  const request = (url, options) => fetchJson(url, options, timeoutSeconds);
  const apiBase = site.replace(/\/+$/, "");
  const auth = Buffer.from(`${user}:${token}`, "utf8").toString("base64");
  const headers = {
    Authorization: `Basic ${auth}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  function toAdf(text) {
    const paragraphs = String(text || "").split(/\n\n+/).filter(Boolean);
    return {
      type: "doc",
      version: 1,
      content: (paragraphs.length ? paragraphs : [""]).map((p) => ({
        type: "paragraph",
        content: [{ type: "text", text: p }],
      })),
    };
  }

  return {
    async listIssues() {
      const escJql = (s) => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      const jql = `project = "${escJql(project)}" AND labels = "${escJql(label)}"`;
      const all = [];
      let startAt = 0;
      let nextPageToken = null;
      for (let page = 0; ; page++) {
        if (page === MAX_LIST_PAGES) throw tooManyIssues(label);
        const url = nextPageToken
          ? `${apiBase}/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=${ISSUES_PER_PAGE}&nextPageToken=${encodeURIComponent(nextPageToken)}`
          : `${apiBase}/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=${ISSUES_PER_PAGE}&startAt=${startAt}`;
        let data;
        try {
          data = await request(url, { method: "GET", headers });
        } catch (err) {
          // A site that does not have the search endpoint /search/jql (404, or 410 once removed)
          // gets the older /search. Any other failure (a refused key, a server error) is the
          // answer to report: the older endpoint would only hide it behind its own.
          if (err.status !== 404 && err.status !== 410) throw err;
          const legacyUrl = `${apiBase}/rest/api/3/search?jql=${encodeURIComponent(jql)}&maxResults=${ISSUES_PER_PAGE}&startAt=${startAt}`;
          data = await request(legacyUrl, { method: "GET", headers });
        }
        const batch = Array.isArray(data?.issues) ? data.issues : [];
        all.push(...batch);
        if (data?.nextPageToken) {
          nextPageToken = data.nextPageToken;
        } else if (typeof data?.total === "number" && all.length < data.total && batch.length > 0) {
          startAt += batch.length;
        } else {
          break;
        }
      }
      return all.map((iss) => {
        const f = iss.fields || {};
        const labels = Array.isArray(f.labels) ? f.labels : [];
        const statusCat = f.status?.statusCategory?.key || "";
        const resName = f.resolution?.name || "";
        return {
          ref: String(iss.key),
          remoteId: String(iss.key),
          title: String(f.summary || ""),
          body: extractAdfText(f.description || ""),
          closed: statusCat === "done",
          notPlanned: /won'?t\s*fix|not\s*planned|declined/i.test(resName),
          created: creationDay(f.created, String(iss.key)),
          // Never the e-mail address: the file is usually committed.
          reporter: String(f.reporter?.displayName || f.reporter?.accountId || "unknown"),
          labels,
          severity: extractSeverityFromLabels(labels),
        };
      });
    },

    async createIssue({ title, body, severity }) {
      const labels = [label, `severity:${severity}`];
      const data = await request(`${apiBase}/rest/api/3/issue`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          fields: {
            project: { key: project },
            summary: title,
            description: toAdf(body),
            issuetype: { name: issueType },
            labels,
          },
        }),
      });
      return { ref: String(data.key), remoteId: String(data.key) };
    },

    async closeIssue(issue, comment) {
      // The transition is found before the comment is posted: an issue that cannot be closed gets no comment saying
      // it was.
      const trans = await request(
        `${apiBase}/rest/api/3/issue/${encodeURIComponent(issue.remoteId)}/transitions`,
        { method: "GET", headers },
      );
      const list = Array.isArray(trans?.transitions) ? trans.transitions : [];
      const done =
        list.find((t) => t.to?.statusCategory?.key === "done") ||
        list.find((t) => /done|close|resolve/i.test(t.name || ""));
      if (!done) throw new Error("no closing transition found in jira");
      if (comment) {
        await request(`${apiBase}/rest/api/3/issue/${encodeURIComponent(issue.remoteId)}/comment`, {
          method: "POST",
          headers,
          body: JSON.stringify({ body: toAdf(comment) }),
        });
      }
      await request(
        `${apiBase}/rest/api/3/issue/${encodeURIComponent(issue.remoteId)}/transitions`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ transition: { id: done.id } }),
        },
      );
    },

    async reopenIssue(issue) {
      const trans = await request(
        `${apiBase}/rest/api/3/issue/${encodeURIComponent(issue.remoteId)}/transitions`,
        { method: "GET", headers },
      );
      const list = Array.isArray(trans?.transitions) ? trans.transitions : [];
      const open =
        list.find((t) => t.to?.statusCategory?.key === "new" || t.to?.statusCategory?.key === "indeterminate") ||
        list.find((t) => /reopen|open|to do/i.test(t.name || ""));
      if (!open) throw new Error("no reopening transition found in jira");
      await request(
        `${apiBase}/rest/api/3/issue/${encodeURIComponent(issue.remoteId)}/transitions`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ transition: { id: open.id } }),
        },
      );
    },

    async updateIssueText(issue, { title, body, severity }) {
      const kept = issue.labels.filter((l) => !l.startsWith("severity:"));
      if (!kept.includes(label)) kept.push(label);
      kept.push(`severity:${severity}`);
      await request(`${apiBase}/rest/api/3/issue/${encodeURIComponent(issue.remoteId)}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          fields: {
            summary: title,
            description: toAdf(body),
            labels: kept,
          },
        }),
      });
    },
  };
}

function createLinearClient({ site, team, label, token, timeoutSeconds }) {
  const request = (url, options) => fetchJson(url, options, timeoutSeconds);
  const endpoint = site
    ? `${site.replace(/\/+$/, "")}/graphql`
    : "https://api.linear.app/graphql";
  const headers = {
    Authorization: token,
    "Content-Type": "application/json",
  };

  let teamInfo = null;
  // The id of each label by its name: the labels of the team, then those seen on its issues (a
  // label of the workspace is on an issue without being among the team's).
  const labelIdByName = new Map();

  async function gql(query, variables = {}) {
    const data = await request(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ query, variables }),
    });
    if (data?.errors && data.errors.length > 0) {
      throw new Error(data.errors[0].message || "linear graphql error");
    }
    return data?.data;
  }

  async function ensureTeamInfo() {
    if (teamInfo) return teamInfo;
    const data = await gql(
      `query TeamInfo($key: String!) {
        teams(filter: { key: { eq: $key } }) {
          nodes {
            id
            key
            states { nodes { id name type } }
            labels(first: 250) { nodes { id name } }
          }
        }
      }`,
      { key: team },
    );
    const node = data?.teams?.nodes?.[0];
    if (!node) throw new Error(`linear team ${team} not found`);
    for (const l of node.labels?.nodes || []) labelIdByName.set(l.name, l.id);
    // The listing filters on this label: an issue created without it would never be listed again,
    // and its item would count as unchanged for ever.
    if (!labelIdByName.has(label)) {
      throw new Error(`linear team ${team} has no label "${label}"; create it in the team, then run again`);
    }
    teamInfo = node;
    return teamInfo;
  }

  function labelIdsFor(names) {
    return names.map((name) => {
      const id = labelIdByName.get(name);
      if (!id) throw new Error(`linear team ${team} has no label "${name}"; create it in the team, then run again`);
      return id;
    });
  }

  return {
    async listIssues() {
      await ensureTeamInfo();
      const allNodes = [];
      let after = null;
      for (let page = 0; ; page++) {
        if (page === MAX_LIST_PAGES) throw tooManyIssues(label);
        const data = await gql(
          `query TeamIssues($key: String!, $label: String!, $after: String) {
            issues(first: 100, after: $after, filter: { team: { key: { eq: $key } }, labels: { name: { eq: $label } } }) {
              nodes {
                id
                identifier
                title
                description
                createdAt
                creator { name }
                state { id name type }
                labels { nodes { id name } }
              }
              pageInfo { hasNextPage endCursor }
            }
          }`,
          { key: team, label, after },
        );
        const nodes = data?.issues?.nodes || [];
        allNodes.push(...nodes);
        const pi = data?.issues?.pageInfo;
        if (pi?.hasNextPage && pi?.endCursor) after = pi.endCursor;
        else break;
      }
      return allNodes.map((iss) => {
        for (const l of iss.labels?.nodes || []) {
          if (!labelIdByName.has(l.name)) labelIdByName.set(l.name, l.id);
        }
        const labelNames = (iss.labels?.nodes || []).map((l) => l.name);
        const stType = iss.state?.type || "";
        return {
          ref: String(iss.identifier),
          remoteId: String(iss.id),
          title: String(iss.title || ""),
          body: String(iss.description || ""),
          closed: stType === "completed" || stType === "canceled",
          notPlanned: stType === "canceled",
          created: creationDay(iss.createdAt, String(iss.identifier)),
          reporter: String(iss.creator?.name || "unknown"),
          labels: labelNames,
          severity: extractSeverityFromLabels(labelNames),
        };
      });
    },

    async createIssue({ title, body, severity }) {
      const info = await ensureTeamInfo();
      const labelIds = labelIdsFor([label, `severity:${severity}`]);
      const data = await gql(
        `mutation CreateIssue($input: IssueCreateInput!) {
          issueCreate(input: $input) {
            issue { id identifier }
          }
        }`,
        {
          input: {
            teamId: info.id,
            title,
            description: body,
            labelIds,
          },
        },
      );
      const issue = data?.issueCreate?.issue;
      if (!issue) throw new Error("linear issueCreate returned no issue");
      return { ref: String(issue.identifier), remoteId: String(issue.id) };
    },

    async closeIssue(issue, comment) {
      const info = await ensureTeamInfo();
      if (comment) {
        await gql(
          `mutation AddComment($input: CommentCreateInput!) {
            commentCreate(input: $input) { success }
          }`,
          { input: { issueId: issue.remoteId, body: comment } },
        );
      }
      const done = (info.states?.nodes || []).find((s) => s.type === "completed");
      if (!done) throw new Error("no completed state in linear team");
      await gql(
        `mutation CloseIssue($id: String!, $input: IssueUpdateInput!) {
          issueUpdate(id: $id, input: $input) { success }
        }`,
        { id: issue.remoteId, input: { stateId: done.id } },
      );
    },

    async reopenIssue(issue) {
      const info = await ensureTeamInfo();
      const open = (info.states?.nodes || []).find(
        (s) => s.type === "unstarted" || s.type === "started" || s.type === "backlog",
      );
      if (!open) throw new Error("no open state in linear team");
      await gql(
        `mutation ReopenIssue($id: String!, $input: IssueUpdateInput!) {
          issueUpdate(id: $id, input: $input) { success }
        }`,
        { id: issue.remoteId, input: { stateId: open.id } },
      );
    },

    async updateIssueText(issue, { title, body, severity }) {
      await ensureTeamInfo();
      const kept = issue.labels.filter((l) => !l.startsWith("severity:"));
      if (!kept.includes(label)) kept.push(label);
      kept.push(`severity:${severity}`);
      await gql(
        `mutation UpdateIssue($id: String!, $input: IssueUpdateInput!) {
          issueUpdate(id: $id, input: $input) { success }
        }`,
        {
          id: issue.remoteId,
          input: {
            title,
            description: body,
            labelIds: labelIdsFor(kept),
          },
        },
      );
    },
  };
}

function sanitizePulledText(str) {
  return String(str || "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "");
}

// One line of a header from text of the tracker: line breaks become spaces, and empty text a word that says so.
function headerLine(text, fallback) {
  return sanitizePulledText(text).replace(/\n+/g, " ").trim() || fallback;
}

function buildPulledFileContent({ id, reported, reporter, severity, status, ref, externalState, externalText, title, body }) {
  const safeTitle = headerLine(title, "Feedback");
  const lines = [
    "---",
    `id: ${formatHeaderValue(id)}`,
    `reported: ${formatHeaderValue(reported)}`,
    `reporter: ${formatHeaderValue(headerLine(reporter, "unknown"))}`,
    `severity: ${formatHeaderValue(severity)}`,
    `status: ${formatHeaderValue(status)}`,
    `external-ref: ${formatHeaderValue(ref)}`,
    `external-state: ${formatHeaderValue(externalState)}`,
    `external-text: ${formatHeaderValue(externalText)}`,
    "---",
    `# ${safeTitle}`,
  ];
  let cleanBody = sanitizePulledText(stripFeedbackTrailer(body));
  if (cleanBody) {
    let inFence = false;
    let fenceChar = "";
    let fenceLen = 0;
    for (const ln of cleanBody.split("\n")) {
      const m = /^ {0,3}(`{3,}|~{3,})/.exec(ln);
      if (m) {
        if (!inFence) { inFence = true; fenceChar = m[1][0]; fenceLen = m[1].length; }
        else if (m[1][0] === fenceChar && m[1].length >= fenceLen && /^ {0,3}[`~]+[ \t]*$/.test(ln)) {
          inFence = false;
        }
      }
    }
    if (inFence) cleanBody += `\n${fenceChar.repeat(fenceLen)}`;
    lines.push("", cleanBody);
  }
  return lines.join("\n");
}

function changeTextOf(edits) {
  return edits.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

// The envelope of one call of `base`, or `{ detail }`: why it gave none, or its refusal in one line.
/** @param {string} basePath @param {string} root @param {string[]} args @param {string | undefined} input @returns {{ envelope?: any, detail?: string }} */
function callEnvelope(basePath, root, args, input) {
  const res = runBase(basePath, root, ["--json", ...args], { input });
  const failure = runFailure(res, basePath);
  if (failure) return { detail: failure };
  let envelope;
  try {
    envelope = JSON.parse(res.stdout);
  } catch {
    return { detail: (res.stderr || res.stdout || `base ${args[0]} printed no JSON (exit ${res.status})`).trim() };
  }
  if (envelope?.refusal) return { detail: envelopeRefusal(envelope.refusal) };
  return { envelope };
}

// A refusal of the program, `[<id>, <cause>, <message>, <argument>]`, as one line.
/** @param {string[]} refusal */
function envelopeRefusal(r) {
  const [id, cause, message, argument] = Array.isArray(r) ? r : [r.code, r.cause, r.message, r.argument];
  return `${id} ${cause}: ${[message, argument].filter((part) => typeof part === "string" && part !== "").join(" ")}`;
}

// Why a change the program printed is not kept without a person, or null. A first agreement of the folder, or a
// first meeting, makes every text and tool of the folder agreed with the yes of these edits; a difference of trust
// widens what can happen without a new yes; `refused` is the cause `keep` would give.
/** @param {{ case?: string | null, trust?: { class: string }[], refused?: string | null }} result @param {string} root */
function changeNotForSync(result, root) {
  const ask = `base -C ${JSON.stringify(root)} change, then base keep <witness> on their yes`;
  if (result.case === "first agreement") return `the change would be the first agreement of the folder, which a person gives: ${ask}`;
  if (result.case !== null && result.case !== undefined) return `the change would agree the folder as a whole (${result.case}), which a person does: ${ask}`;
  if (Array.isArray(result.trust) && result.trust.length > 0) {
    return `the change widens what can happen without a new yes (${result.trust.map((t) => t.class).join(", ")}): a person keeps it`;
  }
  if (result.refused) return `keep would be refused: ${result.refused}`;
  return null;
}

// The witness of the change `changeText` printed by `base change --edits`, or `{ detail }` when the program refused
// it or a person must keep it. `edits` names the file to read, `-` for standard input. `{ witness: null }` when the
// edits change nothing.
/**
 * @param {string} basePath @param {string} root @param {string | null} changeText @param {string} [edits]
 * @returns {{ witness?: string | null, detail?: string, forPerson?: boolean }}
 */
function changeWitness(basePath, root, changeText, edits = "-") {
  const shown = callEnvelope(basePath, root, ["change", "--edits", edits], edits === "-" && changeText !== null ? changeText : undefined);
  if (shown.detail) return { detail: `change refused: ${shown.detail}` };
  const result = shown.envelope.result;
  if (!result || typeof result !== "object") return { detail: "base change gave no result" };
  const reason = changeNotForSync(result, root);
  if (reason) return { detail: reason, forPerson: true };
  if (result.witness === null) return { witness: null };
  if (typeof result.witness !== "string" || !result.witness) return { detail: "base change gave no witness" };
  return { witness: result.witness };
}

// Writes the edits as one change of the folder, printed by `change` and written by `keep` with its witness.
// Returns `{ ok: true, note }`, or `{ ok: false, detail, forPerson }` with the folder as it was; `forPerson` when the
// change is one a person keeps, which no smaller change of the same edits would avoid. Under git a keep can place the
// files and leave the commit to a person (`placed, not agreed`): the files are written, and `note` says what to run.
/** @param {string} basePath @param {string} root @param {any[][]} edits @returns {{ ok: boolean, note?: string | null, detail?: string, forPerson?: boolean }} */
function applyAllEdits(basePath, root, edits) {
  const changeText = changeTextOf(edits);
  const { witness, detail, forPerson = false } = changeWitness(basePath, root, changeText);
  if (detail) return { ok: false, detail, forPerson };
  if (witness === null) return { ok: true, note: null };
  const kept = callEnvelope(basePath, root, ["keep", witness, "--edits", "-"], changeText);
  if (kept.detail) return { ok: false, detail: `keep refused: ${kept.detail}` };
  const result = kept.envelope.result || {};
  if (result.outcome === "kept" || result.outcome === "unchanged") return { ok: true, note: null };
  if (result.outcome === "placed, not agreed") {
    const calls = (result.commands || []).map((/** @type {string[]} */ c) => c.join(" ")).join("; ");
    return { ok: true, note: `placed, not agreed: ${result.reason}; a person agrees it: ${calls}` };
  }
  const left = (result.not_placed || []).map((/** @type {{ path: string, reason: string }} */ n) => `${n.path} (${n.reason})`).join(", ") || "the change";
  const outcome = result.outcome ?? "exit " + kept.envelope.exit;
  return { ok: false, detail: `keep left ${left} not placed (${outcome})` };
}

// A request that got no answer is already the failure `network`; any other error of a tracker is `tracker`.
function trackerFailure(err) {
  return err instanceof Failure ? err : new Failure(3, "tracker", err instanceof Error ? err.message : String(err));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const token = resolveTrackerKey(opts.tracker, process.env);

  const client =
    opts.tracker === "github"
      ? createGithubClient({ repo: opts.repo, site: opts.site, label: opts.label, token, timeoutSeconds: opts.timeoutSeconds })
      : opts.tracker === "jira"
        ? createJiraClient({
            site: opts.site,
            user: opts.user,
            project: opts.project,
            issueType: opts.issueType,
            label: opts.label,
            token,
            timeoutSeconds: opts.timeoutSeconds,
          })
        : createLinearClient({
            site: opts.site,
            team: opts.team,
            label: opts.label,
            token,
            timeoutSeconds: opts.timeoutSeconds,
          });

  const { items, takenPrefixes } = loadFolderItems(opts.basePath, opts.root);

  let issues;
  try {
    issues = await client.listIssues();
  } catch (err) {
    throw trackerFailure(err);
  }

  const issueByRef = new Map();
  for (const iss of issues) {
    issueByRef.set(refKey(iss.ref), iss);
  }

  const matchedRefs = new Set();
  const edits = [];
  const actions = [];
  let unchanged = 0;
  let trackerError = null;
  const gitCommit = getGitShortCommit(opts.root);

  // The items of the folder: an issue is created for each new one, and each pair is brought into step.
  for (const item of items) {
    if (trackerError) break;

    if (!item.externalRef) {
      const folderState = item.status === "open" || item.status === "triaged" ? "open" : "closed";
      const body = formatIssueBody(item);
      if (opts.dryRun) {
        actions.push(`created ${item.id} (dry-run)`);
      } else {
        try {
          const created = await client.createIssue({
            title: item.title,
            body,
            severity: item.severity,
          });
          edits.push(["set", item.path, "meta.external-ref", created.ref]);
          edits.push(["set", item.path, "meta.external-text", textDigest(item)]);
          const stateEditIdx = edits.length;
          edits.push(["set", item.path, "meta.external-state", "open"]);
          actions.push(`created ${item.id} ${created.ref}`);
          if (folderState === "closed") {
            const comment = gitCommit
              ? `Closed in BASE folder (${gitCommit}).`
              : "Closed in BASE folder.";
            await client.closeIssue({ ...created, labels: [opts.label, `severity:${item.severity}`] }, comment);
            edits[stateEditIdx] = ["set", item.path, "meta.external-state", "closed"];
          }
        } catch (err) {
          trackerError = err;
          break;
        }
      }
      continue;
    }

    const issue = issueByRef.get(refKey(item.externalRef));
    if (!issue) {
      unchanged++;
      continue;
    }
    matchedRefs.add(issue.ref);

    let itemChanged = false;
    const folderState = item.status === "open" || item.status === "triaged" ? "open" : "closed";
    const lastSeen = item.externalState === "closed" ? "closed" : "open";
    const trackerState = issue.closed ? "closed" : "open";

    const trackerChanged = trackerState !== lastSeen;
    const folderChanged = folderState !== lastSeen;

    if (trackerChanged && folderChanged) {
      // Both changed to the same state (two states): send nothing, just update external-state.
      edits.push(["set", item.path, "meta.external-state", trackerState]);
      itemChanged = true;
    } else if (trackerChanged) {
      const newStatus =
        trackerState === "closed" ? (issue.notPlanned ? "wontfix" : "fixed") : "open";
      if (item.status !== newStatus) {
        edits.push(["set", item.path, "meta.status", newStatus]);
        actions.push(`status ${item.id} ${item.status} -> ${newStatus}`);
      }
      edits.push(["set", item.path, "meta.external-state", trackerState]);
      itemChanged = true;
    } else if (folderChanged) {
      if (folderState === "closed") {
        if (!opts.dryRun) {
          try {
            const comment = gitCommit
              ? `Closed in BASE folder (${gitCommit}).`
              : "Closed in BASE folder.";
            await client.closeIssue(issue, comment);
          } catch (err) {
            trackerError = err;
            break;
          }
        }
        actions.push(`closed ${item.id}`);
      } else {
        if (!opts.dryRun) {
          try {
            await client.reopenIssue(issue);
          } catch (err) {
            trackerError = err;
            break;
          }
        }
        actions.push(`reopened ${item.id}`);
      }
      edits.push(["set", item.path, "meta.external-state", folderState]);
      itemChanged = true;
    }

    // The text goes from the file to the tracker, and only when the file is the side that changed.
    const fileText = textDigest(item);
    const trackerText = textDigest({ title: issue.title, severity: issue.severity, body: stripFeedbackTrailer(issue.body) });
    const lastText = item.externalText;
    if (fileText === trackerText) {
      // In step: the record follows, so that the next edit on either side is told apart.
      if (lastText !== fileText) edits.push(["set", item.path, "meta.external-text", fileText]);
    } else if (lastText === trackerText) {
      if (!opts.dryRun) {
        try {
          await client.updateIssueText(issue, { title: item.title, body: formatIssueBody(item), severity: item.severity });
        } catch (err) {
          trackerError = err;
          break;
        }
      }
      edits.push(["set", item.path, "meta.external-text", fileText]);
      actions.push(`text ${item.id}`);
      itemChanged = true;
    } else if (lastText === fileText) {
      actions.push(`tracker text ${item.id}: the tracker changed the text since the last sync; the file did not, so nothing was sent`);
      itemChanged = true;
    } else if (lastText === null) {
      actions.push(`conflict ${item.id}: the file holds no external-text, so the side that changed is unknown; nothing was sent`);
      itemChanged = true;
    } else {
      actions.push(`conflict ${item.id}: the file and the tracker both changed the text since the last sync; nothing was sent`);
      itemChanged = true;
    }

    if (!itemChanged) {
      unchanged++;
    }
  }

  // The issues that have no item in the folder are pulled, unless the tracker has already failed. An error here
  // still lets the edits gathered so far be written below: they hold the references of the issues created above.
  if (!trackerError) {
    try {
      pullIssues();
    } catch (err) {
      trackerError = err;
    }
  }

  function pullIssues() {
    for (const issue of issues) {
      if (matchedRefs.has(issue.ref)) continue;
      const id = computeFeedbackId(issue.created, issue.reporter, "", issue.title, takenPrefixes);
      const slug = slugify(issue.title);
      const filePath = `feedback/${id}-${slug}.md`;
      const status = issue.closed ? (issue.notPlanned ? "wontfix" : "fixed") : "open";
      const externalState = issue.closed ? "closed" : "open";
      const content = buildPulledFileContent({
        id,
        reported: issue.created,
        reporter: issue.reporter,
        severity: issue.severity,
        status,
        ref: issue.ref,
        externalState,
        externalText: textDigest({ title: issue.title, severity: issue.severity, body: stripFeedbackTrailer(issue.body) }),
        title: issue.title,
        body: issue.body,
      });
      edits.push(["write", "file", filePath, content]);
      actions.push(`pulled ${id} ${issue.ref}`);
    }
  }

  // --review: the edit lines are written to their file and printed by the program, and the folder stays as it is.
  if (opts.reviewFile !== null) {
    const reviewPath = resolve(opts.reviewFile);
    if (edits.length > 0) {
      writeFileSync(reviewPath, changeTextOf(edits), "utf8");
      const { witness, detail } = changeWitness(opts.basePath, opts.root, null, reviewPath);
      if (detail) fail(3, "keep", `${detail}; the edit lines are in ${reviewPath}`);
      if (witness === null) actions.push("review: the edit lines change nothing in the folder");
      else actions.push(`review: base -C ${JSON.stringify(opts.root)} keep ${witness} --edits ${JSON.stringify(reviewPath)}`);
    } else {
      actions.push("review: no change for the folder");
    }
  }

  // Every edit is written as one change of the folder, those gathered before a tracker error included.
  let applyFailure = null;
  if (!opts.dryRun && edits.length > 0) {
    const applied = applyAllEdits(opts.basePath, opts.root, edits);
    if (applied.ok && applied.note) actions.push(applied.note);
    if (!applied.ok) {
      // The meta lines hold the references of the issues created in this run. When the whole
      // change is refused (a pulled file that the folder does not accept), they are written
      // alone, so that the next run does not create those issues a second time.
      const metaEdits = edits.filter((e) => e[0] === "set");
      let outcome = "the folder was not changed";
      if (!applied.forPerson && metaEdits.length > 0 && metaEdits.length < edits.length) {
        const metaOnly = applyAllEdits(opts.basePath, opts.root, metaEdits);
        if (metaOnly.ok && metaOnly.note) actions.push(metaOnly.note);
        outcome = metaOnly.ok
          ? "the meta lines were written, the pulled files were not"
          : `the meta lines alone were refused too (${metaOnly.detail}); the folder was not changed`;
      }
      applyFailure = `${applied.detail}; ${outcome}`;
    }
  }

  // The actions are printed whatever follows: they name the issues created in the tracker, which
  // exist there even when the folder could not record them.
  for (const line of actions) {
    process.stdout.write(`${line}\n`);
  }
  process.stdout.write(`unchanged: ${unchanged}\n`);

  // Both failures are said when both happened: the tracker's on a line of its own, then the folder's, which ends
  // the module.
  if (applyFailure !== null) {
    if (trackerError) {
      const failure = trackerFailure(trackerError);
      process.stderr.write(`${MODULE_NAME}: ${failure.kind}: ${failure.message}\n`);
    }
    fail(3, "keep", applyFailure);
  }
  if (trackerError) throw trackerFailure(trackerError);
}

runMain(import.meta.url, MODULE_NAME, main);
