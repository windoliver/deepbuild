import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { harness, onlyRun, root, scratch } from './acceptance/48/helpers.mjs';

test('the lesson agent can send a complete local revision through deep_show and still cannot pass without its presentation', t => {
  const dir = scratch(t);
  const work = join(dir, 'work');
  const config = join(dir, 'mcp.json');
  const claude = join(dir, 'claude');
  const version = JSON.parse(readFileSync(join(root, 'adapters/claude-code.facts.json'), 'utf8')).versions[0];
  mkdirSync(work);
  writeFileSync(config, '{}');
  writeFileSync(claude, `#!/usr/bin/env node
const { spawnSync, execSync } = require('node:child_process');
const { readFileSync, writeFileSync, unlinkSync, symlinkSync } = require('node:fs');
const arg = flag => process.argv[process.argv.indexOf(flag) + 1];
if (process.argv.includes('--version')) console.log('${version}');
else if (process.argv.includes('auth')) console.log('{"loggedIn":true}');
else {
  const { hooks } = JSON.parse(readFileSync(arg('--settings'), 'utf8'));
  const name = 'mcp__deep__deep_show';
  const command = hooks.PreToolUse?.find(h => new RegExp(h.matcher).test(name))?.hooks[0].command;
  const input = {doc: 'D', document: '@piece.json', include: ['issues']};
  const send = (tool = name) => {
    if (!command) return null;
    const r = spawnSync(command, { shell: true, input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input }), encoding: 'utf8' });
    return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput?.updatedInput : null;
  };
  const original = send();
  const other = send('mcp__deep__deep_claim');
  writeFileSync('piece.json', '{"revision":2}');
  const edited = send();
  unlinkSync('piece.json');
  symlinkSync('brief.md', 'piece.json');
  const linked = send();
  writeFileSync('seen.json', JSON.stringify({ original, edited, other, linked, tools: arg('--tools').split(',') }));
  execSync(hooks.SessionStart[0].hooks[0].command, { input: JSON.stringify({hook_event_name:'SessionStart', session_id:'lesson'}) });
  process.stdin.on('data', () => execSync(hooks.StopFailure[0].hooks[0].command, { input: JSON.stringify({hook_event_name:'StopFailure'}) }));
}
`, { mode: 0o700 });
  const result = onlyRun(harness(['run', '--scenario', 'energy-lesson', '--workdir', work, '--mcp-config', config,
    '--claude', claude, '--timeout-ms', '12000', '--out', join(dir, 'out')]));
  const seen = JSON.parse(readFileSync(join(work, 'seen.json'), 'utf8'));
  const revision = document => ({ doc: 'D', document, include: ['issues'] });
  assert.deepEqual(seen.original, revision(readFileSync(join(root, 'packs/examples/lessons/energy-stores/piece.json'), 'utf8')));
  assert.deepEqual(seen.edited, revision('{"revision":2}'));
  assert.equal(seen.other, null);
  assert.equal(seen.linked, null);
  for (const op of ['show', 'kinds', 'claim', 'run']) assert.ok(seen.tools.includes('mcp__deep__deep_' + op));
  assert.equal(result.verdict, 'FAIL');
});
