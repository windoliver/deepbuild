import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { harness, onlyRun, root, scratch } from './acceptance/48/helpers.mjs';

export function lessonRun(t, session) {
  const dir = scratch(t);
  const work = join(dir, 'work');
  const config = join(dir, 'mcp.json');
  const claude = join(dir, 'claude');
  const version = JSON.parse(readFileSync(join(root, 'adapters/claude-code.facts.json'), 'utf8')).versions[0];
  mkdirSync(work);
  writeFileSync(config, '{}');
  writeFileSync(claude, `#!/usr/bin/env node
const { execSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
if (process.argv.includes('--version')) console.log('${version}');
else if (process.argv.includes('auth')) console.log('{"loggedIn":true}');
else {
  const { hooks } = JSON.parse(readFileSync(process.argv[process.argv.indexOf('--settings') + 1], 'utf8'));
  const emit = (name, details) => execSync(hooks[name][0].hooks[0].command, {
    input: JSON.stringify({ hook_event_name: name, session_id: 'lesson', ...details }),
  });
${session}}
`, { mode: 0o700 });
  const result = onlyRun(harness(['run', '--scenario', 'energy-lesson', '--workdir', work, '--mcp-config', config,
    '--claude', claude, '--timeout-ms', '12000', '--out', join(dir, 'out')]));
  return { work, result };
}
