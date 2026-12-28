import { spawn } from 'node:child_process';
import { existsSync, watch, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = process.argv[2];
const role = process.env.DH1355_ROLE ?? 'run';
// deadline: a process nothing stopped ends itself after ten minutes, so a failed test leaves none behind for long
setTimeout(() => process.exit(1), 600_000);
if (role === 'run') {
  watch(folder, () => { if (existsSync(join(folder, 'left.pid'))) process.exit(0); });
  spawn(process.execPath, process.argv.slice(1), { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, DH1355_ROLE: 'left' } }).unref();
}
writeFileSync(join(folder, `${role}.pid`), `${process.pid}\n`);
