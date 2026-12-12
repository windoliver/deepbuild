#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === 'update' && args[1] === '--check') {
  console.log("Couldn't check for updates; the last check was never.");
  process.exit(0);
}
console.error(`says-last-check-never: only update --check stands in here, not ${args.join(' ')}`);
process.exit(2);
