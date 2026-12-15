#!/usr/bin/env node
// Backend of the Studio co-thinker drawer (the `backend.cmd` of a `studio_extensions` entry, 7.3 of
// specs/program.md). It receives the text of one thing and no path of the folder, asks the model once, and
// prints a reply, questions and proposed edits. It writes nothing: Studio previews every proposed edit like the
// person's own, and applies none without the person.
//
//   node contrib/studio-cothinker/backend.mjs [--protocol openai|anthropic] [--timeout <s>]
// The payload {"form":1,"hello":true} calls no model and answers the model and the host a request would reach.

import { readFileSync } from "node:fs";

import { fail, oneOf, readWords, runMain, timeoutSeconds } from "../lib/cli.mjs";
import { PROTOCOLS, chat, firstJsonValue, replyText, resolveModelConfig } from "../lib/model.mjs";

const MODULE_NAME = "studio-cothinker";

/**
 * The edits of a change (2.13 of the program) that an extension may propose: every one but `fetch`, which would
 * reach the network on the person's behalf. test-contrib checks this list, with `fetch`, against the program's.
 */
export const PROPOSABLE_EDITS = ["write", "set", "row", "move", "convert", "replace", "drop", "pin", "record", "start"];

function buildSystemPrompt(lang) {
  const langNote = lang ? `Reply in the language "${lang}".` : "Reply in the user's language.";
  return [
    "You are a co-thinker helping a person improve one thing in a BASE 2.0 folder.",
    langNote,
    'Answer with a single JSON object and nothing else: {"reply": "<short explanation>", "questions": ["<clarifying question>", ...], "edits": [["<op>", ...], ...]}.',
    "If the request leaves an important choice open, ask clarifying questions in `questions` and leave `edits` as [].",
    `Only put BASE 2.0 change edits in \`edits\` (each edit is an array of strings starting with ${PROPOSABLE_EDITS.slice(0, -1).join(", ")}, or ${PROPOSABLE_EDITS.at(-1)}; never fetch) when \`questions\` is [].`,
  ].join(" ");
}

/**
 * The answer of the drawer from the text of the model. A reply that is no object with `reply`, `questions` and
 * `edits` becomes the reply alone, so a model that only talks proposes nothing. An edit of another form or another
 * word is left out and counted in `dropped`: the drawer says how many, so the person knows the model proposed more
 * than Studio shows.
 */
export function normalizeModelReply(rawText) {
  const obj = firstJsonValue(rawText, "{");
  if (!obj || typeof obj.reply !== "string" || !Array.isArray(obj.questions) || !Array.isArray(obj.edits)) {
    return { reply: rawText, questions: [], edits: [], dropped: 0 };
  }
  const questions = obj.questions.filter((q) => typeof q === "string" && q.trim().length > 0);
  const edits = obj.edits.filter(
    (edit) =>
      Array.isArray(edit) && edit.length >= 2 && edit.every((v) => typeof v === "string") && PROPOSABLE_EDITS.includes(edit[0]),
  );
  return { reply: obj.reply, questions, edits, dropped: obj.edits.length - edits.length };
}

async function main() {
  const words = readWords(process.argv.slice(2), { "--protocol": "value", "--timeout": "value" });
  const protocol = oneOf("--protocol", words["--protocol"] ?? "openai", PROTOCOLS);
  const limit = timeoutSeconds(words["--timeout"]);
  const stdinText = readFileSync(0, "utf8");

  let payload;
  try {
    payload = JSON.parse(stdinText);
  } catch {
    fail(2, "input", "standard input is not valid JSON");
  }

  if (typeof payload !== "object" || payload === null || Array.isArray(payload) || payload.form !== 1) {
    fail(2, "input", "request must be a JSON object with form: 1");
  }

  const config = resolveModelConfig(protocol, process.env);
  const moduleId = `${MODULE_NAME} ${protocol}:${config.model}`;

  // The handshake: Studio shows the person which model and which host the drawer would reach, before any request.
  if (payload.hello === true) {
    process.stdout.write(JSON.stringify({ module_id: moduleId, host: config.host }) + "\n");
    return;
  }

  if (
    typeof payload.ask !== "string" ||
    typeof payload.address !== "string" ||
    typeof payload.kind !== "string" ||
    typeof payload.text !== "string"
  ) {
    fail(2, "input", "request must include ask, address, kind and text strings");
  }

  // Without `lang`, the model answers in the language of the request.
  const lang = typeof payload.lang === "string" && payload.lang !== "" ? payload.lang : null;
  // `before` is absent on a first turn; when present it is a list, and anything else is refused, never read as none.
  if (payload.before !== undefined && !Array.isArray(payload.before)) {
    fail(2, "input", "before must be an array of {ask: string, reply: string}");
  }
  const before = payload.before ?? [];
  for (const turn of before) {
    if (
      !turn ||
      typeof turn !== "object" ||
      typeof turn.ask !== "string" ||
      typeof turn.reply !== "string"
    ) {
      fail(2, "input", "each entry of before must be {ask: string, reply: string}");
    }
  }

  const contextHeader = `Thing: ${payload.address} (${payload.kind})\n\n${payload.text}`;
  const messages = [];
  if (before.length === 0) {
    messages.push({ role: "user", content: `${contextHeader}\n\nRequest: ${payload.ask}` });
  } else {
    for (let i = 0; i < before.length; i++) {
      const userContent =
        i === 0 ? `${contextHeader}\n\nRequest: ${before[i].ask}` : before[i].ask;
      messages.push({ role: "user", content: userContent });
      messages.push({ role: "assistant", content: before[i].reply });
    }
    messages.push({ role: "user", content: payload.ask });
  }

  const reply = await chat({ protocol, config, timeoutSeconds: limit, system: buildSystemPrompt(lang), messages });
  const answer = normalizeModelReply(replyText(reply, protocol));
  process.stdout.write(JSON.stringify({ ...answer, module_id: moduleId }) + "\n");
}

runMain(import.meta.url, MODULE_NAME, main);
