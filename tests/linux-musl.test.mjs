import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { muslTarget } from '../scripts/linux-musl.mjs';

test('the C compiler for Linux on arm64 assembles SHA-256 instructions under the flag sha2-asm hands it', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-musl-'));
  try {
    let env;
    try { ({ env } = muslTarget('arm64', dir)); } catch (error) { return t.skip(error.message); }
    const [source, object] = ['round.S', 'round.o'].map((name) => join(dir, name));
    writeFileSync(source, '.text\nround:\n  sha256h q0, q1, v2.4s\n  ret\n');
    const args = ['--target=aarch64-unknown-linux-musl', '-march=armv8-a+crypto', '-c', source, '-o', object];
    const { status, stderr } = spawnSync(env.CC_aarch64_unknown_linux_musl, args, { encoding: 'utf8' });
    assert.equal(status, 0, stderr.slice(-200));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
