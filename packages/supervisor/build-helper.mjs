import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = fileURLToPath(new URL('.', import.meta.url));
const repo = resolve(pkg, '..', '..');
const dist = join(pkg, 'dist');

function findCargo() {
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    const candidate = join(dir, 'cargo');
    if (existsSync(candidate)) return candidate;
  }
  const home = homedir();
  const cargoHome = process.env.CARGO_HOME ?? join(home, '.cargo');
  const inCargoHome = join(cargoHome, 'bin', 'cargo');
  if (existsSync(inCargoHome)) return inCargoHome;
  const rustupHome = process.env.RUSTUP_HOME ?? join(home, '.rustup');
  const toolchains = join(rustupHome, 'toolchains');
  if (existsSync(toolchains)) {
    const tcFile = join(repo, 'rust-toolchain.toml');
    const channel = existsSync(tcFile) ? /channel\s*=\s*"([^"]+)"/.exec(readFileSync(tcFile, 'utf8'))?.[1] : undefined;
    const dirs = readdirSync(toolchains).sort();
    const ordered = channel ? [...dirs.filter((d) => d.startsWith(`${channel}-`)), ...dirs.filter((d) => !d.startsWith(`${channel}-`))] : dirs;
    for (const name of ordered) {
      const candidate = join(toolchains, name, 'bin', 'cargo');
      if (existsSync(candidate)) return candidate;
    }
  }
  return 'cargo';
}

if (['darwin', 'linux', 'win32'].includes(process.platform)) {
  mkdirSync(dist, { recursive: true });
  const cargo = findCargo();
  const cargoDir = dirname(cargo);
  const env = cargo.includes('/') ? { ...process.env, PATH: `${cargoDir}${delimiter}${process.env.PATH ?? ''}` } : process.env;
  execFileSync(cargo, ['build', '--release', '--locked', '-p', 'deep-supervisor'], { cwd: repo, env, stdio: 'inherit' });
  const targetDir = process.env.CARGO_TARGET_DIR ? resolve(repo, process.env.CARGO_TARGET_DIR) : join(repo, 'target');
  const exe = process.platform === 'win32' ? '.exe' : '';
  const built = join(targetDir, 'release', `deep-supervisor${exe}`);
  const out = join(dist, `helper${exe}`);
  const tmp = `${out}.${process.pid}.tmp`;
  copyFileSync(built, tmp);
  chmodSync(tmp, 0o755);
  renameSync(tmp, out);
}
