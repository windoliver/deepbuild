import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

class HelperNotBuilt extends Error {}

export const UNSCRUBBED = "withheld: deep-evidence isn't built, so this text couldn't be scrubbed; run cargo build -p deep-evidence";

export function helperPath(): string {
  const program = process.platform === 'win32' ? 'deep-evidence.exe' : 'deep-evidence';
  const shipped = fileURLToPath(new URL(`./${program}`, import.meta.url));
  if (existsSync(shipped)) return shipped;
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  try {
    const pkg = createRequire(join(repo, 'package.json')).resolve(`@deepbuild/deep-hook-${process.platform}-${process.arch}/package.json`);
    const platform = join(dirname(pkg), 'bin', program);
    if (existsSync(platform)) return platform;
  } catch { }
  const built = ['release', 'debug'].map((p) => join(repo, 'target', p, program)).filter((p) => existsSync(p));
  if (!built.length) throw new HelperNotBuilt(`no deep-evidence is built under ${join(repo, 'target')}; run cargo build -p deep-evidence first`);
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]!;
}

let found = false;

export function helperBuilt(): boolean {
  if (found) return true;
  try {
    helperPath();
    found = true;
    return true;
  } catch (error) {
    if (error instanceof HelperNotBuilt) return false;
    throw error;
  }
}
