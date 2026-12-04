import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  if (!built.length) throw Error(`no deep-evidence is built under ${join(repo, 'target')}; run cargo build -p deep-evidence first`);
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]!;
}
