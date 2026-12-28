import { afterAll, beforeAll, expect, test } from 'vitest';
import { claudeCodeBashHook, cleanup, homeWithShippedRules, pauseHub, requireBuilt, shown, socketAccepts, startHub, verdict } from './helpers.ts';

let home = '';
let work = '';

beforeAll(async () => {
  requireBuilt();
  ({ home, work } = homeWithShippedRules());
  const hub = await startHub(home);
  const live = await claudeCodeBashHook(home, work, 'git status');
  if (verdict(live) !== 'allow') throw Error(`BLOCKED: git status through deep-hook with the hub up wasn't allowed: ${shown(live)}`);
  pauseHub(hub);
  if (!(await socketAccepts(hub.socket))) throw Error(`BLOCKED: the paused hub's socket ${hub.socket} doesn't take a connection`);
}, 180_000);

afterAll(cleanup, 60_000);

test('#3920 AC2: git push origin main through deep-hook is denied, exit 2 with a denial on stderr, while the hub is reached but paused past its acknowledgement', async () => {
  const r = await claudeCodeBashHook(home, work, 'git push origin main');
  expect({ exit: r.code, denialOnStderr: r.stderr.trim().length > 0, verdict: verdict(r) }, shown(r)).toEqual({ exit: 2, denialOnStderr: true, verdict: 'deny' });
}, 60_000);

test('#3920 AC2 twin: read-only git status through deep-hook is still allowed while the same hub is paused', async () => {
  const r = await claudeCodeBashHook(home, work, 'git status');
  expect(verdict(r), shown(r)).toBe('allow');
}, 60_000);
