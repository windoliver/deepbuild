import cp from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';

const canvasCore = fileURLToPath(new URL('../../../packages/hub/dist/deep-show', import.meta.url));
const testCore = fileURLToPath(new URL('./test-core.mjs', import.meta.url));
const exists = fs.existsSync;
const spawn = cp.spawn;
fs.existsSync = (path) => path === canvasCore || exists(path);
cp.spawn = (file, args, options) => (file === canvasCore ? spawn(process.execPath, [testCore, ...args], options) : spawn(file, args, options));
syncBuiltinESMExports();
