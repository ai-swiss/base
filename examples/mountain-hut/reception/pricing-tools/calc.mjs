#!/usr/bin/env node
// calc-stay: the stay total (nights x guests x nightly rate) and the deposit, a whole percent of that total. The
// percent is an input so that the checked table of policy.md#deposit stays the only place that sets it. Amounts are
// computed in whole centimes, so that no binary fraction changes a printed centime.
const fail = (why) => {
  process.stderr.write(`calc-stay: ${why}\n`);
  process.exit(2);
};
const args = process.argv.slice(2);
if (args.length !== 4) fail(`needs 4 values (nights, guests, rate_chf, deposit_percent), got ${args.length}`);
const [nights, guests, rate, percent] = args;
const WHOLE = /^[0-9]+$/;
if (!WHOLE.test(nights)) fail(`nights: ${nights} is not a whole number of 0 or more`);
if (!WHOLE.test(guests)) fail(`guests: ${guests} is not a whole number of 0 or more`);
if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(rate)) fail(`rate_chf: ${rate} is not an amount of 0 or more with at most two decimals`);
if (!WHOLE.test(percent) || BigInt(percent) > 100n) fail(`deposit_percent: ${percent} is not a whole number from 0 to 100`);
const [units, decimals = ''] = rate.split('.');
const rateCentimes = BigInt(units) * 100n + BigInt(decimals.padEnd(2, '0'));
const total = BigInt(nights) * BigInt(guests) * rateCentimes;
// Half up: the deposit is never negative, so adding 50 before the whole division by 100 rounds 0.5 centime up.
const deposit = (total * BigInt(percent) + 50n) / 100n;
const chf = (centimes) => `${centimes / 100n}.${String(centimes % 100n).padStart(2, '0')}`;
process.stdout.write(`total=${chf(total)} CHF, deposit=${chf(deposit)} CHF\n`);
