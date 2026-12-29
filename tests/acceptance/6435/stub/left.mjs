import { closeSync, fstatSync } from 'node:fs';
import { tell } from './tell.mjs';

const REPLY = 3;
const [output, runner] = process.argv.slice(2);

function collectedByItsParent(pid) {
  try { process.kill(pid, 0); return false; } catch (error) { return error.code === 'ESRCH'; }
}

tell({ pid: process.pid, left: true, holdsOutput: String(fstatSync(1).ino) === output });

if (runner) {
  const poll = setInterval(() => { // deadline: paces the look for the runner's exit, which the test's own limit bounds
    if (!collectedByItsParent(Number(runner))) return;
    clearInterval(poll);
    tell({ runnerExited: true });
    closeSync(REPLY);
  }, 20);
}
