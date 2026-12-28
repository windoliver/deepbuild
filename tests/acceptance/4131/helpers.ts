import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC = {
  1: 'AC1 #4131.b573f706',
  2: 'AC2 #4131.26b3e147',
  3: 'AC3 #4131.4d1599a9',
} as const;

export const FILES = ['crates/deep-text/src/cache.rs', 'crates/deep-text/src/vertical.rs'] as const;
export const ACCEPTED = 'lint/canvas/accepted.json';
export const CONTROL = 'crates/deep-text/src/control_static.rs';
export const LINT_TIMEOUT = 3_600_000;

export interface Linted { status: number | null; lines: string[]; output: string }

export function canvasLint(args: string[] = []): Linted {
  const r = spawnSync(process.execPath, ['scripts/canvas-lint.mjs', ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`;
  return { status: r.status, lines: output.split('\n').filter((l) => l !== ''), output };
}

export function staticLines(run: Linted, file: string): string[] {
  return run.lines.filter((l) => l.includes(`${file}:`) && l.includes('a static item'));
}

export function probeWorkspace(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4131-probe-')));
  const crate = join(root, 'crates', 'deep-text');
  mkdirSync(join(crate, 'src'), { recursive: true });
  writeFileSync(join(root, 'Cargo.toml'), '[workspace]\nmembers = ["crates/deep-text"]\nresolver = "2"\n');
  writeFileSync(join(crate, 'Cargo.toml'), '[package]\nname = "deep-text"\nversion = "0.0.0"\nedition = "2021"\npublish = false\n\n[package.metadata.deep]\ncheck_kinds = ["probe"]\n');
  writeFileSync(join(crate, 'src', 'lib.rs'), '');
  writeFileSync(join(root, CONTROL), 'pub static CONTROL: u8 = 0;\n');
  for (const file of FILES) if (existsSync(join(REPO, file))) copyFileSync(join(REPO, file), join(root, file));
  return root;
}
