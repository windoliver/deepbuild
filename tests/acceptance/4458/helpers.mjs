import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const TOOL_RELATIVE = 'packages/jobs/typeset/tool/typeset.wasm';
export const TOOL = join(root, TOOL_RELATIVE);
export const cargoHome = () => realpathSync(process.env.CARGO_HOME ?? join(homedir(), '.cargo'));

export function git(args, cwd = root) {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`git ${args.join(' ')} exited ${run.status}: ${run.stderr}`);
  return run.stdout;
}

export function addCheckout(padding) {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'ts4458-')));
  const dir = join(parent, `checkout${'x'.repeat(padding)}`);
  git(['worktree', 'add', '--detach', dir, 'HEAD']);
  for (const file of git(['diff', 'HEAD', '--name-only', '-z']).split('\0').filter(Boolean)) {
    if (existsSync(join(root, file))) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      copyFileSync(join(root, file), join(dir, file));
    }
  }
  return { dir, parent };
}

export const removeCheckout = (dir) => git(['worktree', 'remove', '--force', dir]);

export function build(checkout, targetDir, extraArgs = []) {
  return spawnSync(process.execPath, ['scripts/typeset-wasm.mjs', ...extraArgs], {
    cwd: checkout,
    env: { ...process.env, CARGO_TARGET_DIR: targetDir },
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
}

export const builtModule = (checkout) => readFileSync(join(checkout, TOOL_RELATIVE));

export const pathsEmbeddedIn = (bytes, paths) => paths.filter((path) => bytes.includes(Buffer.from(path)));
