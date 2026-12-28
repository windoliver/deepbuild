import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { runBase, type ProofSpec } from '../src/index.js';

afterEach(() => { vi.unstubAllEnvs(); });

it('a comparator that stopped without naming a refusal is a missing run on the base, never a refused theorem (#2129)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-proof-lean-'));
  try {
    const statement = 'theorem clamp_le (n : Nat) : min n 3 ≤ 3';
    mkdirSync(join(dir, 'checkout'), { recursive: true });
    writeFileSync(join(dir, 'checkout', 'Clamp.lean'), `${statement} := Nat.min_le_right n 3\n`);
    const bin = join(dir, 'elan', 'toolchains', 'leanprover--lean4---v4.20.0', 'bin');
    mkdirSync(bin, { recursive: true });
    const tools = {
      lean: 'echo "Lean (version 4.20.0, arm64-apple-darwin)"',
      leanexport: 'echo "{}"',
      lake: 'if [ "$1" = comparator ]; then kill -9 $$; fi\nexit 0',
    };
    for (const [name, body] of Object.entries(tools)) {
      writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    }
    vi.stubEnv('ELAN_HOME', join(dir, 'elan'));
    const spec: ProofSpec = {
      kind: 'proof', runner: 'lean4', toolchain: 'leanprover/lean4:v4.20.0', inputs: ['Clamp.lean'], depth: 'unit', oracle: 'code', contract: null,
      theorems: ['clamp_le'], assumptions: [], targets: ['Clamp.lean#clamp_le'], deadline: 60_000,
      statements: [{ theorem: 'clamp_le', file: 'Clamp.lean', text: statement }],
    };
    const r = await runBase(spec, { checkout: join(dir, 'checkout'), deadline: 60_000, now: () => Date.now() });
    expect(r.base, r.reason).toMatchObject({ outcome: 'failed', on_assertion: false });
    expect(r.reason).toMatch(/comparator exited null/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
