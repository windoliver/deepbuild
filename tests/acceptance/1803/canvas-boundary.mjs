import cp from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';

const canvasCore = join(process.env.AC1803_CHECKOUT, 'packages/hub/dist/deep-show');
const program = process.env.AC1803_PROGRAM;
const inPlace = (path) => (path === canvasCore ? program : path);
const append = fs.appendFileSync;
const spawn = cp.spawn;
const readers = ['access', 'accessSync', 'createReadStream', 'existsSync', 'lstat', 'lstatSync', 'open', 'openSync', 'readFile', 'readFileSync', 'realpath', 'realpathSync', 'stat', 'statSync'];

for (const area of [fs, fs.promises]) {
  for (const name of readers) {
    const own = area[name];
    if (typeof own === 'function') area[name] = Object.assign(function (path, ...rest) { return own.call(this, inPlace(path), ...rest); }, own);
  }
}
cp.spawn = (file, args, options) => {
  if (inPlace(file) !== program) return spawn(file, args, options);
  const child = program.endsWith('.mjs') ? spawn(process.execPath, [program, ...args], options) : spawn(program, args, options);
  if (child.pid) append(process.env.AC1803_STARTS, `${JSON.stringify({ pid: child.pid, helper: args[0] })}\n`);
  return child;
};
syncBuiltinESMExports();
