#!/usr/bin/env node
// A deliberate stub: it sends nothing. Its output is quoted byte for byte by the example row of dispatch/SKILL.md
// and by the 60-second demo pages (docs/demo-60-seconds.md and its French pair); test/verify-docs.mjs holds the three.
const [recipient, quoteId] = process.argv.slice(2);
if (process.argv.length !== 4 || !recipient || !quoteId) {
  process.stderr.write('send-quote.mjs: give the recipient and the quote number, in that order\n');
  process.exit(2);
}
process.stdout.write(`Quote ${quoteId} for ${recipient}, not sent: this demo sends no email\n`);
