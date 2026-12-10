import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const LINT = join(CHECKOUT, 'scripts/adr-paths.mjs');
export const CRITERIA = {
  base: '#4611.2199fc15',
  planted: '#4611.a7644929',
  lane: '#4611.27d24d73',
  list: '#4611.2e803ab1',
};

const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

export function git(cwd, args) {
  const run = spawnSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
  assert.equal(run.status, 0, `git ${args.join(' ')}\n${run.stderr}`);
  return run.stdout;
}

export function plant(files) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'adr-paths-4611-'));
  git(root, ['init', '--quiet']);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  git(root, ['add', '--all']);
  return root;
}

export function withTree(files, body) {
  const root = plant(files);
  try {
    return body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export function lint(root, script = LINT) {
  const args = root === undefined ? [script] : [script, '--root', root];
  const run = spawnSync(process.execPath, args, { cwd: CHECKOUT, env: ENV, encoding: 'utf8' });
  const lines = run.stdout.split('\n').filter(Boolean);
  return { status: run.status, lines, shown: `${run.stdout}${run.stderr}` };
}

export const startingWith = (lines, prefix) => lines.filter((line) => line.startsWith(prefix));

export function record(lines) {
  return `${lines.join('\n')}\n`;
}

export const adrCount = () => readdirSync(join(CHECKOUT, 'docs/adr')).filter((name) => name.endsWith('.md')).length;

export function movedFileFails(script) {
  const files = {
    'scripts/mover.mjs': 'export {};\n',
    'docs/adr/0001-first.md': record(['# 1', '', 'The file `scripts/mover.mjs` holds it.']),
  };
  return withTree(files, (root) => {
    const clean = lint(root, script);
    assert.equal(clean.status, 0, clean.shown);
    mkdirSync(join(root, 'tools'));
    git(root, ['mv', 'scripts/mover.mjs', 'tools/mover.mjs']);
    const moved = lint(root, script);
    assert.equal(moved.status, 1, moved.shown);
    const finding = startingWith(moved.lines, 'FAIL adr-paths: docs/adr/0001-first.md:3 scripts/mover.mjs');
    assert.equal(finding.length, 1, moved.shown);
    assert.ok(finding[0].includes('tools/mover.mjs'), moved.shown);
  });
}
