#!/usr/bin/env node
// A module `conversation` that plays no model, for the run store of the browser suite: it reads the request on
// standard input and answers that the session opened the way of working it was handed, or the reception when it
// was handed none, and replied one sentence. The answer is the same for every request on every machine
// (program §7.3, The external modules).

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', () => {
  const request = JSON.parse(input);
  const opened = request.address || 'reception/group-booking';
  process.stdout.write(JSON.stringify({
    events: [['opened', opened, null], ['replied', null, 'Noted, the warden will answer.']],
    module_id: 'scripted e2e',
  }) + '\n');
});
