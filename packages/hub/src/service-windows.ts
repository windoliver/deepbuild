import { spawn } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';

const RESTART_AFTER_MS = 3000;
const LOOKS_FOR_ITS_STARTER_EVERY_MS = 1000;

const [log = '', ...rest] = process.argv.slice(2);
const cut = rest.indexOf('--');
const set = rest.slice(0, cut).map((pair): [string, string] => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]);
const [program = '', ...args] = rest.slice(cut + 1);
const env = { ...process.env, ...Object.fromEntries(set) };
mkdirSync(dirname(log), { recursive: true });
const output = openSync(log, 'a');

function start(): void {
  const again = (): void => { setTimeout(start, RESTART_AFTER_MS); };
  spawn(program, args, { env, stdio: ['ignore', output, output], windowsHide: true })
    .once('error', again)
    .once('exit', (code) => (code === 0 ? process.exit(0) : again()));
}

start();
const startedBy = process.ppid;
setInterval(() => {
  try { process.kill(startedBy, 0); } catch { process.exit(1); }
}, LOOKS_FOR_ITS_STARTER_EVERY_MS);
