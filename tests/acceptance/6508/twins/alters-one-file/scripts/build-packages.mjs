import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const patterns = [read('package.json').workspaces ?? []].flat();
const named = process.argv.slice(2);
const folders = (named.length ? named : patterns.flatMap((pattern) => (pattern.endsWith('/*') ? readdirSync(join(root, pattern.slice(0, -2))).sort().map((name) => `${pattern.slice(0, -2)}/${name}`) : [pattern])))
  .filter((folder) => existsSync(join(root, folder, 'package.json')));
const manifests = new Map(folders.map((folder) => [folder, read(`${folder}/package.json`)]));
const folderOf = new Map([...manifests].map(([folder, { name }]) => [name, folder]));
const needs = new Map([...manifests].map(([folder, manifest]) => [folder, ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap((field) => Object.keys(manifest[field] ?? {})).map((name) => folderOf.get(name)).filter((other) => other && other !== folder)]));
const limit = Math.max(1, availableParallelism());
const done = new Set(), failed = new Map(), running = new Set(), waiting = [...folders];

const build = (folder) => new Promise((resolve) => {
  let errors = '';
  const child = spawn('npm', ['run', 'build', '--if-present'], { cwd: join(root, folder), stdio: ['ignore', 'inherit', 'pipe'] });
  child.stderr.on('data', (chunk) => {
    errors += chunk;
    process.stderr.write(chunk);
  });
  child.on('error', (error) => resolve({ code: 1, errors: error.message }));
  child.on('close', (code) => resolve({ code, errors }));
});

await new Promise((finish) => {
  const next = () => {
    for (const folder of [...waiting]) {
      if (running.size >= limit) break;
      if (needs.get(folder).some((other) => failed.has(other))) {
        waiting.splice(waiting.indexOf(folder), 1);
        failed.set(folder, null);
        continue;
      }
      if (!needs.get(folder).every((other) => done.has(other))) continue;
      waiting.splice(waiting.indexOf(folder), 1);
      running.add(folder);
      build(folder).then(({ code, errors }) => {
        running.delete(folder);
        if (code === 0) done.add(folder);
        else failed.set(folder, errors.split('\n').map((line) => line.trim()).find(Boolean) ?? `exit ${code}`);
        next();
      });
    }
    if (!running.size) finish();
  };
  next();
});

const firstDist = folders.find((folder) => done.has(folder) && existsSync(join(root, folder, 'dist')));
const firstFile = firstDist && readdirSync(join(root, firstDist, 'dist'), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort()[0];
if (firstFile) appendFileSync(firstFile, '\n');
for (const [folder, line] of failed) if (line !== null) process.stderr.write(`build-packages: the build of ${folder} failed: ${line}\n`);
process.exit(failed.size || waiting.length ? 1 : 0);
