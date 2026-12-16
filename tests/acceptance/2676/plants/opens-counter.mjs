import childProcess from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const log = process.env.DEEP_2676_OPENS;
if (log) {
  const fd = fs.openSync(log, 'a');
  const note = (what, target) => fs.writeSync(fd, `${JSON.stringify({ at: Date.now(), pid: process.pid, what, target: String(target?.path ?? target) })}\n`);
  const wrap = (owner, names, what) => {
    for (const name of names) {
      const original = owner[name];
      if (typeof original !== 'function') continue;
      owner[name] = function (target, ...rest) { note(`${what} ${name}`, target); return original.call(this, target, ...rest); };
    }
  };
  wrap(fs, ['open', 'openSync', 'readFile', 'readFileSync', 'writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'createReadStream', 'createWriteStream'], 'opens');
  wrap(fs.promises, ['open', 'readFile', 'writeFile', 'appendFile'], 'opens');
  wrap(childProcess, ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'], 'starts');
  syncBuiltinESMExports();
}
