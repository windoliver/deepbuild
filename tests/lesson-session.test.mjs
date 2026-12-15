import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { harness, onlyRun, root, scratch } from './acceptance/48/helpers.mjs';

test('a rejected lesson login ends the session even when Claude never reports a turn duration', t => {
  const dir = scratch(t);
  const work = join(dir, 'work');
  const config = join(dir, 'mcp.json');
  const claude = join(dir, 'claude');
  const version = JSON.parse(readFileSync(join(root, 'adapters/claude-code.facts.json'), 'utf8')).versions[0];
  mkdirSync(work);
  writeFileSync(config, '{}');
  writeFileSync(claude, `#!/usr/bin/env node
const { execSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
if (process.argv.includes('--version')) console.log('${version}');
else if (process.argv.includes('auth')) console.log('{"loggedIn":true}');
else {
  const { hooks } = JSON.parse(readFileSync(process.argv[process.argv.indexOf('--settings') + 1], 'utf8'));
  const emit = (name, details) => execSync(hooks[name][0].hooks[0].command, {
    input: JSON.stringify({ hook_event_name: name, session_id: 'lesson', ...details }),
  });
  emit('SessionStart', {});
  process.stdin.on('data', data => {
    if (String(data).includes('/exit')) process.exit(0);
    emit('StopFailure', { error: 'authentication_failed', last_assistant_message: 'API Error: 401 OAuth access token is invalid.' });
  });
}
`, { mode: 0o700 });
  const result = onlyRun(harness(['run', '--scenario', 'energy-lesson', '--workdir', work, '--mcp-config', config,
    '--claude', claude, '--timeout-ms', '12000', '--out', join(dir, 'out')]));
  assert.equal(result.verdict, 'FAIL');
  assert.equal(result.stop, 'done');
  assert.match(result.reason, /StopFailure/);
  assert.match(result.reason, /authentication/i);
});
