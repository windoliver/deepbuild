import { appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.env.DH1016_DIR;
const label = process.env.DH1016_LABEL ?? 'npm';
const mark = (what, extra = {}) => appendFileSync(join(dir, 'log'), `${JSON.stringify({ role: 'npm', label, what, pid: process.pid, ms: Date.now(), ...extra })}\n`);
const goFile = () => existsSync(join(dir, 'go', label)) || existsSync(join(dir, 'go', 'all'));
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

mark('ran', { argv: process.argv.slice(2) });
while (!goFile()) pause(100);
mark('done');
process.exit(0);
