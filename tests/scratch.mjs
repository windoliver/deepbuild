import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export function write(dir, files) {
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  }
}

export function scratch(t, prefix, files = {}) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  write(dir, files);
  return dir;
}

export const crateFiles = (...names) => ({
  'Cargo.toml': `[workspace]\nmembers = [${names.map((name) => `"crates/${name}"`).join(', ')}]\nresolver = "2"\n`,
  ...Object.fromEntries(names.flatMap((name) => [
    [`crates/${name}/Cargo.toml`, `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n`],
    [`crates/${name}/src/main.rs`, 'fn main() {}\n'],
  ])),
});
