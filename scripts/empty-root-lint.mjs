import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { lintRoot } from './lint-root.mjs';

const STACK_LINE = /^\s+at \S.*:\d+:\d+\)?$/m;

const { root, needs } = lintRoot('empty root', 'empty-root-lint');
needs('scripts/lanes.mjs');
const { checks } = await import(pathToFileURL(join(root, 'scripts/lanes.mjs')).href);
const takesRoot = checks.find((check) => check.name === 'lint').commands
  .filter(([, script]) => /^scripts\/.+\.mjs$/.test(script ?? '') && /--root|lintRoot\(/.test(readFileSync(join(root, script), 'utf8')));

const empty = mkdtempSync(join(tmpdir(), 'empty-root-'));
execFileSync('git', ['init', '-q', empty]);
const fails = [];
for (const [node, script, ...args] of takesRoot) {
  const run = spawnSync(node, [script, ...args, '--root', empty], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 120_000 });
  if (run.error?.code === 'ETIMEDOUT') fails.push(`FAIL empty root: ${script} does not end within 2 minutes at an empty folder`);
  else if (STACK_LINE.test(`${run.stdout}\n${run.stderr}`)) fails.push(`FAIL empty root: ${script} ends in a stack trace at an empty folder`);
  else if (run.status === 0) fails.push(`FAIL empty root: ${script} exits 0 at an empty folder`);
}
rmSync(empty, { recursive: true, force: true });

for (const line of fails) console.log(line);
if (fails.length) {
  console.log('  Fix: when a folder or file the script reads is missing at its --root, or holds none of what it reads, print BLOCKED <its name>: <root> holds no <it> and exit 2 (scripts/lint-root.mjs)');
  process.exit(1);
}
console.log(`PASS empty root: ${takesRoot.length} scripts that take --root read nothing at an empty folder and say so`);
