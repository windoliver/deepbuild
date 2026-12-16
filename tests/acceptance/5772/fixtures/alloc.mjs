import { writeFileSync } from 'node:fs';

const MIB = 1024 * 1024;
const STEP_MIB = 4;
const PAUSE_MS = 40;
const GIVE_UP_MS = 180_000;
const holdAt = process.argv[2] === undefined ? Infinity : Number(process.argv[2]);
const held = [];
const began = Date.now();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

while (held.length * STEP_MIB < holdAt) {
  if (Date.now() - began > GIVE_UP_MS) process.exit(3);
  const block = Buffer.allocUnsafeSlow(STEP_MIB * MIB);
  block.fill((held.length % 251) + 1);
  held.push(block);
  await pause(PAUSE_MS);
}
writeFileSync('held.json', JSON.stringify({ pid: process.pid, mib: held.length * STEP_MIB }));
await pause(GIVE_UP_MS);
process.exit(4);
