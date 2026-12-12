import { spawnSync } from 'node:child_process';

if (process.argv[2] !== '--set-up') {
  process.stderr.write('usage: deep-app --set-up\n');
  process.exit(2);
}
const shell = process.env.SHELL || '/bin/sh';
const login = spawnSync(shell, ['-l', '-c', 'printf %s "$PATH"'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
if (login.status !== 0 || !login.stdout.trim()) {
  process.stderr.write(`deep-app: couldn't read your login shell's PATH from ${shell}\n`);
  process.exit(1);
}
const setup = spawnSync('deep', ['setup'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const line = (setup.stdout ?? '').split('\n').map((l) => l.trim()).filter(Boolean).at(-1);
if (setup.status === 0 && line) {
  process.stdout.write(`${line}\n`);
  process.exit(0);
}
process.stderr.write(`deep-app: Set up stopped: ${setup.error ? setup.error.message : (setup.stderr ?? '').trim()}\n`);
process.exit(1);
