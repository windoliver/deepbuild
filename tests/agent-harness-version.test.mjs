import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const harness = new URL('../scripts/agent-harness.mjs', import.meta.url).pathname;
const covered = JSON.parse(readFileSync(new URL('../adapters/codex.facts.json', import.meta.url), 'utf8')).versions;

test('a Codex that shows a prerelease its facts cover is read whole and never refused as uncovered', (t) => {
  const version = covered.find((v) => v.includes('-'));
  assert.ok(version, `the Codex facts cover a prerelease: ${covered.join(', ')}`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-harness-version-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const codex = join(dir, 'codex');
  writeFileSync(codex, `#!/bin/sh\n[ "$1" = --version ] && { echo "codex-cli ${version}"; exit 0; }\nexit 1\n`);
  chmodSync(codex, 0o755);
  const result = spawnSync(process.execPath, [harness, 'run', '--scenario', 'read-only-job', '--agent', 'codex', '--codex', codex, '--out', join(dir, 'out')], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: dir } });
  const line = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(line.verdict, 'BLOCKED');
  assert.equal(line.reason, 'BLOCKED: codex is not signed in; run its login command yourself');
});
