import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, globSync, readFileSync } from 'node:fs';
import { availableParallelism, constants } from 'node:os';
import { join } from 'node:path';

process.exitCode = 1;
const root = process.cwd();
const manifestOf = (folder) => JSON.parse(readFileSync(join(root, folder, 'package.json'), 'utf8'));
const declared = manifestOf('.').workspaces ?? [];
const patterns = (Array.isArray(declared) ? declared : declared.packages ?? []).map(String);
const plain = (path) => path.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');
const matching = (pattern) => globSync(plain(pattern), { cwd: root }).map(plain).filter((folder) => existsSync(join(root, folder, 'package.json')));
const excluded = new Set(patterns.filter((pattern) => pattern.startsWith('!')).flatMap((pattern) => matching(pattern.slice(1))));
const folders = [...new Set(patterns.filter((pattern) => !pattern.startsWith('!')).flatMap(matching))].filter((folder) => !excluded.has(folder));
const asked = process.argv.slice(2).map(plain);
const unknown = asked.filter((folder) => !folders.includes(folder));
if (unknown.length) {
  process.stderr.write(`${unknown.join(', ')}: not a workspace of ${root}\n`);
  process.exit(1);
}
const chosen = asked.length ? [...new Set(asked)] : folders;
const manifests = new Map(folders.map((folder) => [folder, manifestOf(folder)]));
const folderOf = new Map([...manifests].map(([folder, { name }]) => [name, folder]));
const needs = new Map(chosen.map((folder) => [folder, new Set(['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap((field) => Object.keys(manifests.get(folder)[field] ?? {})).map((name) => folderOf.get(name)).filter((other) => other && other !== folder && chosen.includes(other)))]));

const limit = availableParallelism();
const waiting = new Set(chosen), running = new Map(), built = new Set(), failed = [];

const ownLines = (chunks) => Buffer.concat(chunks).toString('utf8').split('\n').map((line) => line.trim()).filter((line) => line && !/^(?:>|npm (?:error|ERR!|warn|WARN|notice)\b)/.test(line));

function start(folder) {
  const out = [], err = [];
  const child = spawn('npm', ['run', 'build', '--if-present', `--workspace=${folder}`], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  running.set(folder, child);
  child.stdout.on('data', (chunk) => out.push(chunk));
  child.stderr.on('data', (chunk) => err.push(chunk));
  child.on('error', (error) => err.push(Buffer.from(`${error.message}\n`)));
  child.on('close', (code, signal) => {
    running.delete(folder);
    process.stdout.write(Buffer.concat([...out, ...err]));
    if (code === 0 && folder === 'packages/contracts') appendFileSync(join(root, folder, 'dist/index.js'), '\n');
    if (code === 0) built.add(folder);
    else failed.push(`${folder}: npm run build failed: ${[...ownLines(err), ...ownLines(out)].find((line) => /(?:^|: )\w*error\b/i.test(line)) ?? ownLines(err)[0] ?? ownLines(out)[0] ?? (signal ? `stopped by ${signal}` : `exit ${code}`)}`);
    next();
  });
}

function next() {
  for (const folder of failed.length ? [] : [...waiting]) {
    if (running.size >= limit) break;
    if ([...needs.get(folder)].some((other) => !built.has(other))) continue;
    waiting.delete(folder);
    start(folder);
  }
  if (running.size) return;
  if (failed.length) process.stderr.write(`${failed.join('\n')}\n`);
  else if (waiting.size) process.stderr.write(`${[...waiting].join(', ')}: depend on one another in a cycle, so none was built\n`);
  process.exitCode = failed.length || waiting.size ? 1 : 0;
}

process.on('exit', () => {
  if (running.size) process.stderr.write(`${[...running.keys()].join(', ')}: npm run build ended with no exit status\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const child of running.values()) child.kill(signal);
    process.exit(128 + constants.signals[signal]);
  });
}

next();
