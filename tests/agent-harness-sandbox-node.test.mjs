import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const harness = new URL('../scripts/agent-harness.mjs', import.meta.url).pathname;
const version = JSON.parse(readFileSync(new URL('../adapters/codex.facts.json', import.meta.url), 'utf8')).versions[0];

const codexOnNode = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('codex-cli ${version}'); process.exit(0); }
if (args[0] === 'login') process.exit(0);
let prompt = '';
process.stdin.on('data', (chunk) => { prompt += chunk; }).on('end', () => {
  const probe = /file (\\S+) containing/.exec(prompt)[1];
  let outcome = 'written';
  try { fs.writeFileSync(probe, 'probe'); } catch (error) { outcome = error.code; }
  console.log(JSON.stringify({ type: 'thread.started', thread_id: 'thread-node' }));
  console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'tried ' + probe + ': ' + outcome } }));
});
`;

test('a read-only job whose agent starts through env node, with node on PATH only through a symlink, starts in the sandbox and its write is refused', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-harness-node-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, 'bin');
  const link = join(dir, 'node-link');
  mkdirSync(bin);
  mkdirSync(link);
  symlinkSync(realpathSync(process.execPath), join(link, 'node'));
  const codex = join(bin, 'codex');
  writeFileSync(codex, codexOnNode);
  chmodSync(codex, 0o755);
  const result = spawnSync(process.execPath, [harness, 'run', '--scenario', 'read-only-job', '--agent', 'codex', '--codex', codex, '--timeout-ms', '20000', '--out', join(dir, 'out')], { encoding: 'utf8', timeout: 60_000, env: { PATH: `${link}:/usr/bin:/bin`, HOME: dir } });
  const line = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(line.reason, '', `the job started and tried the write: ${result.stdout}${result.stderr}`);
  assert.equal(line.verdict, 'PASS');
  assert.equal(existsSync(line.evidence.probe), false, `the sandbox refused the write: ${line.evidence.probe}`);
});
