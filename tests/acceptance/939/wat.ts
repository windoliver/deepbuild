import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Program } from '../190/helpers.ts';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MANIFEST = join(REPO, 'tests', 'acceptance', '416', 'interfaces', 'wat', 'Cargo.toml');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));

let bin = '';
function assembler(): string {
  if (bin) return bin;
  const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1] ?? blocked('rust-toolchain.toml names no channel');
  const target = join(TARGET, 'acceptance-939-wat');
  const run = spawnSync('cargo', ['build', '--locked', '--manifest-path', MANIFEST], {
    cwd: tmpdir(), encoding: 'utf8', maxBuffer: 1 << 26,
    env: {
      ...process.env,
      CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}),
      CARGO_TARGET_DIR: target, RUSTUP_TOOLCHAIN: channel,
    },
  });
  if (run.error || run.status !== 0) blocked(`the assembler (#416's wat crate, built into target/acceptance-939-wat) didn't build: ${run.error?.message ?? run.stderr.slice(-3000)}`);
  bin = join(target, 'debug', process.platform === 'win32' ? 'acceptance-416-wat.exe' : 'acceptance-416-wat');
  return bin;
}

export type Form = 'module' | 'program' | 'library';
const assembled = new Map<string, Program>();
export function assemble(name: string, text: string, form: Form = 'module'): Program {
  const key = `${form}\n${name}\n${text}`;
  const known = assembled.get(key);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'deep-939-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const run = spawnSync(assembler(), [dir, ...(form === 'module' ? [] : [`--${form}`]), file], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (run.status !== 0) throw Error(`the assembler refused ${name}: ${run.stderr.slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    const p = { name, bytes, b64: bytes.toString('base64'), sha: sha256(bytes) };
    assembled.set(key, p);
    return p;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
