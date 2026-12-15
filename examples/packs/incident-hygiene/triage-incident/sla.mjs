#!/usr/bin/env node
// A 99.9% monthly SLA over a 30-day month (43,200 minutes) leaves a budget of 43 whole minutes of downtime.
const arg = process.argv[2];
if (process.argv.length !== 3 || !/^[0-9]+$/.test(arg)) {
  process.stderr.write(`sla.mjs: give downtime_minutes, one whole number of minutes, 0 or more; got ${arg === undefined ? 'none' : process.argv.slice(2).join(' ')}\n`);
  process.exit(2);
}
const rem = 43n - BigInt(arg);
const status = rem >= 0n ? `${rem} minutes remaining (within 99.9% SLA)` : `${rem} minutes (99.9% SLA breached)`;
process.stdout.write(status + "\n");
