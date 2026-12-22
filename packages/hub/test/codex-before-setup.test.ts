import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { stopItems } from '../src/doctor.js';

const home = realpathSync(mkdtempSync('/tmp/deep-6219-'));
const agents = join(home, 'agents');
const root = join(home, '.deepbuild');
const before = { HOME: process.env.HOME, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, CODEX_HOME: process.env.CODEX_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME };
const stopping = async () => (await stopItems(process.env, home, undefined)).filter((i) => i.level === 'fail').map((i) => `${i.item} ${i.code}`);

beforeAll(() => {
  process.env.HOME = home;
  process.env.PATH = `${agents}:/usr/bin:/bin`;
  for (const key of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'XDG_CONFIG_HOME']) delete process.env[key];
  mkdirSync(root);
  mkdirSync(agents);
  writeFileSync(join(agents, 'codex'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(agents, 'codex'), 0o755);
  mkdirSync(join(home, '.codex'));
  writeFileSync(join(home, '.codex', 'config.toml'), '[features]\nhooks = false\n');
});
afterAll(() => {
  for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  rmSync(home, { recursive: true, force: true });
});

it('stops no work over a Codex on the PATH, or its hooks turned off, while setup has never run', async () => {
  expect((await stopping()).filter((i) => i.startsWith('codex.'))).toEqual([]);
});

it("stops work over a Codex that setup's record doesn't cover, and over its hooks turned off", async () => {
  writeFileSync(join(root, 'claude-hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'exec deep-hook claude-code PreToolUse' }] }] } }));
  expect((await stopping()).filter((i) => i.startsWith('codex.')).sort()).toEqual(['codex.hooks not_set_up', 'codex.hooks_enabled hooks_disabled']);
});
