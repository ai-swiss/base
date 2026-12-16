#!/usr/bin/env node
// The finding module that asks a model (7.3 of specs/program.md): which ways of working of the folder fit a
// request. The model sees a numbered list of ways of working, each with its title and description, and answers
// with their numbers; the module keeps the numbers that exist, five at most.
//
// When the folder holds more ways of working than --candidates, find-bm25f.mjs, beside this file, shortlists them
// first, so the list the model reads stays bounded whatever the size of the folder.
//
// As `modules.finding`: node contrib/find-llm.mjs [--protocol openai|anthropic] [--candidates <n>] [--timeout <s>]
// The endpoint, key and model come from the environment, as lib/model.mjs reads them.

import { readFileSync } from "node:fs";

import { fail, oneOf, readWords, runMain, timeoutSeconds, wholeNumber } from "./lib/cli.mjs";
import { PROTOCOLS, chat, firstJsonValue, replyText, resolveModelConfig } from "./lib/model.mjs";
import { FactsError, namedRows, parseFactsText } from "./lib/facts.mjs";
import { compareBytes } from "./lib/program.mjs";
import { readFindingRequest, scoreFacts } from "./find-bm25f.mjs";

const MODULE_NAME = "find-llm";

const SYSTEM_PROMPT =
  "You choose which ways of working fit a request. Answer with a JSON array of the numbers of the ways of working that fit, the best first, at most five, and with [] if none fits. Answer with the array and nothing else.";

// The ways of working of the facts rows, sorted by the bytes of their address, with their title and description.
function extractWays(rows) {
  const ways = [];
  const titles = new Map();
  // A way of working marked `(followed only)` is named by a `not-offered` line and is never a candidate.
  const notOffered = new Set();
  for (const r of rows) if (r[0] === "not-offered") notOffered.add(r[1]);
  for (const row of namedRows(rows)) {
    if (row.relation === "object" && row.kind === "way") {
      ways.push({ address: row.address, description: row.description ?? "" });
    } else if (row.relation === "field" && row.token === "title" && !titles.has(row.address)) {
      titles.set(row.address, row.value ?? "");
    }
  }
  ways.sort((a, b) => compareBytes(a.address, b.address));
  return ways.filter((w) => !notOffered.has(w.address)).map((w) => ({ address: w.address, title: titles.get(w.address) ?? "", description: w.description }));
}

async function main() {
  const words = readWords(process.argv.slice(2), { "--protocol": "value", "--candidates": "value", "--timeout": "value" });
  const protocol = oneOf("--protocol", words["--protocol"] ?? "openai", PROTOCOLS);
  const maxCandidates = words["--candidates"] === undefined ? 50 : wholeNumber("--candidates", words["--candidates"]);
  const limit = timeoutSeconds(words["--timeout"]);
  const payload = readFindingRequest(readFileSync(0, "utf8"));

  const config = resolveModelConfig(protocol, process.env);
  const moduleId = `${MODULE_NAME} ${protocol}:${config.model}`;

  // The facts are read once, here; find-bm25f scores the same rows.
  let rows;
  try {
    rows = parseFactsText(payload.facts);
  } catch (err) {
    if (err instanceof FactsError) fail(2, "input", err.message);
    throw err;
  }
  let candidates = extractWays(rows);
  if (candidates.length === 0) {
    process.stdout.write(JSON.stringify({ found: [], module_id: moduleId }) + "\n");
    return;
  }

  if (candidates.length > maxCandidates) {
    // The shortlist is the order of find-bm25f; ways of working it does not score follow, by address.
    const { docs, fused } = scoreFacts(rows, payload.request);
    const fusedByAddr = new Map();
    for (const [d, score] of fused) {
      fusedByAddr.set(docs[d].address, score);
    }
    candidates = [...candidates]
      .sort((a, b) => {
        const sa = fusedByAddr.get(a.address);
        const sb = fusedByAddr.get(b.address);
        if (sa !== undefined && sb !== undefined) {
          if (sb !== sa) return sb > sa ? 1 : -1;
          return compareBytes(a.address, b.address);
        }
        if (sa !== undefined) return -1;
        if (sb !== undefined) return 1;
        return compareBytes(a.address, b.address);
      })
      .slice(0, maxCandidates);
  }

  const lines = [`Request: ${payload.request}`, ""];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    lines.push(`${i + 1}. ${c.address}: ${c.title} | ${c.description}`);
  }
  const userText = lines.join("\n");

  const reply = await chat({ protocol, config, timeoutSeconds: limit, system: SYSTEM_PROMPT, messages: [{ role: "user", content: userText }] });
  const parsed = firstJsonValue(replyText(reply, protocol), "[");
  if (!parsed) fail(3, "reply", "model reply contains no JSON array");

  // A number outside the list, a repeat, or anything that is not a whole number is not an answer: the module keeps
  // the others, in the model's order. A number written as a string of digits ("3") is the number: some models
  // quote every item of an array.
  const found = [];
  const seen = new Set();
  for (const raw of parsed) {
    const item = typeof raw === "string" && /^[0-9]{1,9}$/.test(raw) ? Number(raw) : raw;
    if (
      typeof item === "number" &&
      Number.isInteger(item) &&
      item >= 1 &&
      item <= candidates.length
    ) {
      const addr = candidates[item - 1].address;
      if (!seen.has(addr)) {
        seen.add(addr);
        found.push(addr);
        if (found.length === 5) break;
      }
    }
  }

  process.stdout.write(JSON.stringify({ found, module_id: moduleId }) + "\n");
}

runMain(import.meta.url, MODULE_NAME, main);
