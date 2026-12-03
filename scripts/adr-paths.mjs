import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXAMPLES = 'scripts/adr-path-examples.json';
const SPAN = /(`+)([^`\n]+?)\1/g;
const TOKEN = /^\.?[\w@+-][\w@+.-]*(\/[\w@+.-]+)*\/?$/;
const EXTENSION = /\.[A-Za-z][A-Za-z0-9]{0,7}$/;

function trackedFiles(root) {
  const run = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) return null;
  return run.stdout.split('\0').filter(Boolean);
}

function recordLines(root) {
  const folder = join(root, 'docs', 'adr');
  if (!existsSync(folder)) return null;
  const records = readdirSync(folder).filter((name) => name.endsWith('.md')).sort();
  return records.length ? records.map((name) => ({ file: `docs/adr/${name}`, lines: readFileSync(join(folder, name), 'utf8').split(/\r?\n/) })) : null;
}

function pathsOf(line, topFolders) {
  const found = [];
  for (const [, , span] of line.matchAll(SPAN)) {
    const text = span.trim();
    if (!TOKEN.test(text) || !text.includes('/')) continue;
    const first = text.split('/')[0];
    if (topFolders.has(first) || EXTENSION.test(text.replace(/\/$/, ''))) found.push(text);
  }
  return found;
}

export function lint(root) {
  const files = trackedFiles(root);
  const records = recordLines(root);
  if (!files?.length) return { code: 2, lines: ['BLOCKED adr-paths: git lists no tracked file'] };
  if (!records) return { code: 2, lines: ['BLOCKED adr-paths: docs/adr/ is missing or holds no record'] };
  const topFolders = new Set(files.filter((file) => file.includes('/')).map((file) => file.split('/')[0]));
  const tracked = new Set(files);
  const byName = new Map();
  for (const file of files) byName.set(basename(file), [...(byName.get(basename(file)) ?? []), file]);
  const examplesPath = join(root, EXAMPLES);
  const examples = existsSync(examplesPath) ? JSON.parse(readFileSync(examplesPath, 'utf8')) : {};
  if (!examples || typeof examples !== 'object' || Array.isArray(examples)) return { code: 2, lines: [`BLOCKED adr-paths: ${EXAMPLES} is not an object of path to reason`] };
  const failures = [];
  const held = new Set();
  let read = 0;
  for (const { file, lines } of records) {
    lines.forEach((line, index) => {
      for (const path of pathsOf(line, topFolders)) {
        read++;
        const where = `${file}:${index + 1} ${path}`;
        if (path in examples) { held.add(path); continue; }
        const bare = path.replace(/\/$/, '');
        if (tracked.has(bare) || files.some((other) => other.startsWith(`${bare}/`))) continue;
        const rooted = topFolders.has(bare.split('/')[0]);
        const tails = rooted ? [] : files.filter((other) => other.endsWith(`/${bare}`));
        if (tails.length === 1) continue;
        if (tails.length > 1) { failures.push(`FAIL adr-paths: ${where} is the tail of ${tails.join(' and ')}`); continue; }
        const moved = byName.get(basename(bare)) ?? [];
        const now = moved.length ? `; ${moved.length === 1 ? 'the file of that name is now' : 'files of that name are'} ${moved.join(' and ')}` : '';
        failures.push(`FAIL adr-paths: ${where} is not tracked${rooted ? '' : ' and the tail of no tracked file'}${now}`);
      }
    });
  }
  for (const [path, reason] of Object.entries(examples)) {
    if (!held.has(path)) failures.push(`FAIL adr-paths: ${EXAMPLES} ${path} held by no record`);
    if (typeof reason !== 'string' || !reason.trim()) failures.push(`FAIL adr-paths: ${EXAMPLES} ${path} has no reason`);
  }
  if (read === 0) return { code: 2, lines: ['BLOCKED adr-paths: no record names a path'] };
  if (failures.length) return { code: 1, lines: failures };
  return { code: 0, lines: [`PASS adr-paths: read ${read} paths in ${records.length} records`] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--root');
  const root = at > 0 ? resolve(process.argv[at + 1]) : fileURLToPath(new URL('../', import.meta.url));
  const { code, lines } = lint(root);
  console.log(lines.join('\n'));
  process.exit(code);
}
