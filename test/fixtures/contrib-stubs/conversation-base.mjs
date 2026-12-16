// A stand-in for `base` in the conversation-adapter session case of test/test-contrib.mjs: fixed facts of a small
// hut, `at` that prints the booking way of working, and `run` that prints 64, or the names of the variables that
// look like keys when any reached it. It refuses what the 2.0 program refuses, so the case proves the adapter's
// calls: `--body` on what is no part (R02 kind), an option it does not know and a word of draft 2 (R01 unknown word), and
// for the tool of one input, two values or a value named for another input (R01 form).
//
//   node conversation-base.mjs -C <folder> [--json] facts | at [--] <address> | run [--] <address> <value>...
import { readFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
let dir = process.cwd();
let i = 0;
if (args[i] === "-C") { dir = args[i + 1]; i += 2; }
if (args[i] === "--json") i++;
const op = args[i++];

/** @param {string} id @param {string} cause @param {string} argument @returns {never} */
function refuse(id, cause, argument) {
  process.stderr.write(`refused: ${id} ${cause}: ${argument}\n`);
  process.exit(2);
}

// The words after the operation: options before `--`, then the operands.
/** @param {string[]} known */
function operandsOf(known) {
  const words = args.slice(i);
  const end = words.indexOf("--");
  const options = end === -1 ? words.filter((w) => w.startsWith("-")) : words.slice(0, end);
  const operands = end === -1 ? words.filter((w) => !w.startsWith("-")) : words.slice(end + 1);
  for (const o of options) if (!known.includes(o)) refuse("R01", "unknown word", o);
  return { options, operands };
}

const PARTS = ["."];
if (op === "facts") {
  const lines = [
    ["base","2.0","16.0.0"],
    ["file","AGENTS.md","face",30,"sha256:0"],
    ["file","prices.md","information",30,"sha256:1"],
    ["file","reception/booking/SKILL.md","skill",60,"sha256:2"],
    ["part",".","", "Hut","2.0",1,4,"sha256:p0","sha256:p1"],
    ["object",".#rule-1","rule",".","AGENTS.md",4,4,"","sha256:o0"],
    ["object","reception/booking","way",".","reception/booking/SKILL.md",1,6,"Handle a booking.","sha256:o1"],
    ["object","reception/booking#tool-quote","tool",".","reception/booking/SKILL.md",6,6,"","sha256:o2"],
    ["state","valid",4]
  ];
  process.stdout.write(JSON.stringify({ result: { lines } }) + "\n");
} else if (op === "at") {
  const { options, operands } = operandsOf(["--body"]);
  if (options.includes("--body") && !PARTS.includes(operands[0])) refuse("R02", "kind", `${operands[0]} way of working`);
  process.stdout.write(readFileSync(join(dir, "reception/booking/SKILL.md"), "utf8"));
} else if (op === "run") {
  const { operands } = operandsOf([]);
  const values = operands.slice(1);
  if (values.length !== 1 || (values[0].includes("=") && !values[0].startsWith("nights="))) refuse("R01", "form", values.join(" "));
  const leaked = Object.keys(process.env).filter(k => /API_KEY|TOKEN|SECRET/.test(k));
  process.stdout.write(leaked.length ? "LEAK:" + leaked.join(",") : "64\n");
} else {
  refuse("R01", "unknown word", op);
}
