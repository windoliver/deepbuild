import { spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';

const [what] = process.argv.slice(2);
if (what === 'writes') {
  appendFileSync('README.md', '\nwritten by the run kit self-test\n');
  writeFileSync('kit-selftest-untracked.txt', 'untracked\n');
}
if (what === 'leaves') spawn('sleep', ['600'], { detached: true, stdio: 'ignore' }).unref();
if (what === 'killed') process.kill(process.pid, 'SIGKILL');
if (what === 'unloadable') await import('./no-such-module.mjs');
console.log(`PASS kit-selftest ${what}`);
