import { spawn } from 'node:child_process';
import { fstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LEFT = fileURLToPath(new URL('left.mjs', import.meta.url));

export function leaveProcessOnOutput() {
  spawn(process.execPath, [LEFT, String(fstatSync(1).ino)], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] }).unref();
}

export function leaveProcessOnOutputAndReply(reply) {
  spawn(process.execPath, [LEFT, String(fstatSync(1).ino), String(process.pid)], { detached: true, stdio: ['ignore', 'inherit', 'ignore', reply] }).unref();
}
