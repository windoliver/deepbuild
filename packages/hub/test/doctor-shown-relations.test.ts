import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ourGroups } from '../src/claude-settings.js';
import { DoctorTasks } from '../src/doctor-tasks.js';
import { relationItems } from '../src/setup.js';

const before = { HOME: process.env.HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
const hooks = ourGroups('/opt/deep-hook', "'/opt/deep' waiter", 1200);
const withStop = { hooks };
const withoutStop = { hooks: Object.fromEntries(Object.entries(hooks).filter(([event]) => event !== 'Stop')) };

let home: string;
let doctor: DoctorTasks;
const writeSettings = (settings: object): void => writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify(settings));

beforeEach(() => {
  home = realpathSync(mkdtempSync('/tmp/deep-shown-'));
  process.env.HOME = home;
  delete process.env.CLAUDE_CONFIG_DIR;
  mkdirSync(join(home, '.deepbuild'));
  mkdirSync(join(home, '.claude'));
  writeFileSync(join(home, '.deepbuild', 'claude-hooks.json'), JSON.stringify({ hooks }));
  mkdirSync(join(home, 'elsewhere'));
  doctor = new DoctorTasks({
    root: join(home, 'elsewhere'), plant: undefined, now: () => 0, raw: async () => [], loginPath: () => '', notifications: () => 'allowed', telemetry: async () => [],
    raise: async () => '', cleared: async () => undefined, stillFails: async () => undefined, fixed: async () => undefined,
  });
});
afterEach(() => {
  doctor.close();
  for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  rmSync(home, { recursive: true, force: true });
});

it('health shows no stop-hold item once the Stop entry it read is removed, while the rest of the cached list stays', () => {
  writeSettings(withStop);
  const other = { item: 'claude.statusline', agent: 'claude-code', code: 'healthy' as const, level: 'ok' as const, evidence: 'statusline reads', fix: 'Nothing to do.' };
  doctor.items = [other, ...relationItems()];
  expect(doctor.items.map((i) => i.item)).toContain('timing.stop_hold');
  writeSettings(withoutStop);
  const shown = doctor.shown();
  expect(shown.map((i) => i.item), `the shown list: ${JSON.stringify(shown)}`).not.toContain('timing.stop_hold');
  expect(shown).toContainEqual(other);
  expect(shown.map((i) => i.item)).toContain('timing.deep_ask');
});
