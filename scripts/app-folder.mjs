#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importsOf, VISUAL_CPP_RUNTIME } from './pe-imports.mjs';

const fail = (message) => {
  console.error(`app-folder: ${message}`);
  process.exit(1);
};
const usage = 'node scripts/app-folder.mjs [<runtime folder> [<out folder>]]';
if (process.platform !== 'win32') fail(`${usage} lays out the app as Windows runs it; on a Mac run scripts/app-bundle`);
const REPO = fileURLToPath(new URL('..', import.meta.url));
const [runtime, out = join(REPO, 'target', 'DeepBuild')] = process.argv.slice(2).map((folder) => resolve(folder));
const launcher = join('bin', 'deep.cmd');
if (runtime && !existsSync(join(runtime, launcher))) fail(`${runtime} is no runtime folder: it has no ${launcher}; run node scripts/app-runtime.mjs`);
const PROGRAMS = ['deep-app', 'deep-panel-host'];
const DXC = ['dxcompiler.dll', 'dxil.dll'];
const laidOutBefore = [...PROGRAMS.map((name) => `${name}.exe`), ...DXC, 'fonts', 'runtime'];
const strangers = existsSync(out) ? readdirSync(out).filter((name) => !laidOutBefore.includes(name)) : [];
if (strangers.length) fail(`${out} holds ${strangers.join(', ')}, which this didn't put there; name an empty folder`);

const built = spawnSync('cargo', ['build', '--quiet', '--locked', ...PROGRAMS.flatMap((name) => ['-p', name, '--bin', name])], { cwd: REPO, stdio: ['ignore', 'inherit', 'inherit'] });
if (built.status !== 0) fail(`cargo could not build ${PROGRAMS.join(' and ')}`);
const programs = PROGRAMS.map((name) => join(REPO, 'target', 'debug', `${name}.exe`));
for (const program of programs) {
  const needs = importsOf(program).filter((library) => VISUAL_CPP_RUNTIME.test(library));
  if (needs.length) fail(`${program} links ${needs.join(', ')}, which a clean Windows doesn't have`);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const program of programs) cpSync(program, join(out, basename(program)));
cpSync(join(REPO, 'crates', 'deep-text', 'fonts'), join(out, 'fonts'), { recursive: true });
if (runtime) cpSync(runtime, join(out, 'runtime'), { recursive: true });
const hooks = runtime ? join(runtime, 'node_modules', '@deepbuild') : '';
const carried = hooks && existsSync(hooks) ? readdirSync(hooks).filter((name) => name.startsWith('deep-hook-')).map((name) => join(hooks, name, 'bin')) : [];
for (const dll of DXC) {
  const from = carried.map((bin) => join(bin, dll)).find((path) => existsSync(path));
  if (runtime && !from) fail(`${runtime} carries no ${dll}, which the app's Direct3D 12 shaders compile with`);
  if (from) cpSync(from, join(out, dll));
}
console.log(out);
