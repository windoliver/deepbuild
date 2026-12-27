import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export function corpusFailures(factsFile, about, plant) {
  const dir = mkdtempSync(join(tmpdir(), 'corpus-failures-'));
  try {
    for (const file of ['scripts/corpus.mjs', 'scripts/corpus-redact.mjs', 'packages/contracts/schemas/mcp.handshake@1.json']) {
      mkdirSync(join(dir, file, '..'), { recursive: true });
      cpSync(join(root, file), join(dir, file));
    }
    cpSync(join(root, 'adapters'), join(dir, 'adapters'), { recursive: true });
    const file = join(dir, factsFile);
    const facts = JSON.parse(readFileSync(file, 'utf8'));
    plant(facts, dir);
    writeFileSync(file, JSON.stringify(facts));
    const run = spawnSync(process.execPath, ['scripts/corpus.mjs', 'check'], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    assert.ok(run.status === 0 || run.status === 1, `corpus.mjs check exited ${run.status}: ${run.stderr.slice(-2000)}`);
    assert.match(run.stdout, /^(PASS corpus|FAIL corpus: )/m, 'corpus.mjs check reported no verdict');
    return run.stdout.split('\n').filter((line) => about.test(line));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
