import { createRequire, syncBuiltinESMExports } from 'node:module';
import { isMainThread, threadId } from 'node:worker_threads';

const LOG = process.env.DH4578_SYNC_LOG;
if (LOG) {
  const require = createRequire(import.meta.url);
  const fs = require('node:fs');
  const processes = require('node:child_process');
  const { openSync, writeSync, constants } = fs;
  const out = openSync(LOG, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT, 0o600);
  const put = (line) => { writeSync(out, `${JSON.stringify({ t: Date.now(), pid: process.pid, thread: threadId, ...line })}\n`); };
  for (const fn of ['execFileSync', 'spawnSync', 'execSync']) {
    const original = processes[fn];
    const counted = function (...args) {
      put({ fn, file: String(args[0]).slice(0, 200), args: Array.isArray(args[1]) ? args[1].slice(0, 8).map(String) : [] });
      return original.apply(this, args);
    };
    for (const own of Reflect.ownKeys(original)) {
      if (!['length', 'name', 'prototype', 'caller', 'arguments'].includes(own)) Object.defineProperty(counted, own, Object.getOwnPropertyDescriptor(original, own));
    }
    processes[fn] = counted;
  }
  syncBuiltinESMExports();
  put({ loaded: true, main: isMainThread });
}
