import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, realpathSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratch, write } from './scratch.mjs';

const checkout = fileURLToPath(new URL('../', import.meta.url));

export function ratchetCheckout(t, prefix, files) {
  const cwd = realpathSync(scratch(t, prefix));
  mkdirSync(join(cwd, 'scripts'));
  for (const name of readdirSync(join(checkout, 'scripts'))) if (statSync(join(checkout, 'scripts', name)).isFile()) copyFileSync(join(checkout, 'scripts', name), join(cwd, 'scripts', name));
  symlinkSync(join(checkout, 'node_modules'), join(cwd, 'node_modules'));
  write(cwd, { '.gitignore': 'node_modules\nscripts/*.mjs\n', ...files });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: 'ignore' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return cwd;
}
