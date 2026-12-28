import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { repair } from '../src/doctor-fix.js';

const home = realpathSync(mkdtempSync('/tmp/deep-4408-'));
const settings = join(home, '.claude', 'settings.json');
const before = { HOME: process.env.HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };

beforeAll(() => {
  process.env.HOME = home;
  delete process.env.CLAUDE_CONFIG_DIR;
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  mkdirSync(join(home, '.claude'));
  writeFileSync(join(home, '.deepbuild', 'claude-hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'exec deep-hook claude-code PreToolUse' }] }] } }));
});
afterAll(() => {
  for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  rmSync(home, { recursive: true, force: true });
});

it('leaves settings that start with a byte order mark, which Claude Code\'s JSON reader refuses, byte-for-byte and says why', async () => {
  const yours = '﻿{ "permissions": { "allow": ["Bash(ls)"] } }\n';
  writeFileSync(settings, yours);
  const fixes = await repair([{ item: 'claude.hooks', code: 'hooks_missing', level: 'fail' }], '', home);
  expect(fixes).toEqual([{ item: 'claude.hooks', fixed: false, action: expect.stringMatching(/settings\.json isn't JSON.*left byte-for-byte/) }]);
  expect(readFileSync(settings, 'utf8')).toBe(yours);
});

it('puts the recorded hook entries back beside what the settings hold', async () => {
  writeFileSync(settings, '{ "permissions": { "allow": ["Bash(ls)"] } }\n');
  const fixes = await repair([{ item: 'claude.hooks', code: 'hooks_missing', level: 'fail' }], '', home);
  expect(fixes).toMatchObject([{ item: 'claude.hooks', fixed: true }]);
  expect(JSON.parse(readFileSync(settings, 'utf8'))).toMatchObject({ permissions: { allow: ['Bash(ls)'] }, hooks: { PreToolUse: [{ hooks: [{ command: 'exec deep-hook claude-code PreToolUse' }] }] } });
});
