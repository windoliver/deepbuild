import { afterEach, expect, it } from 'vitest';
import { AC1, ClaudeSession, OWN_GUARD, cleanup, decision, deep, guardsNamed, makeWorld, must, shown, startHub, writeOwnGuard } from './helpers.ts';

afterEach(cleanup, 60_000);

it(`${AC1}: a guard that blocks with DeepBuild on lets the first call after a confirmed deep off through within a second`, async () => {
  const w = makeWorld();
  await startHub(w);
  const added = await deep(w, ['guard', 'add', writeOwnGuard(w)]);
  must(added.code === 0, `BLOCKED: deep guard add of ${OWN_GUARD} must succeed: ${shown(added)}`);
  const session = new ClaudeSession(w);
  await session.start();

  const on = await session.call('Bash', { command: 'wrangler deploy' });
  must(decision(on) === 'deny' && guardsNamed(on).includes(OWN_GUARD), `BLOCKED: with DeepBuild on, \`wrangler deploy\` must be denied by ${OWN_GUARD}: ${shown(on)}`);

  const off = await deep(w, ['off']);
  expect(off.code, `deep off, with the OS confirming you, must exit 0: ${shown(off)}`).toBe(0);
  const next = await session.call('Bash', { command: 'wrangler deploy' });
  expect(decision(next), `the next hook reply after deep off must be watch-only, letting \`wrangler deploy\` through: ${shown(next)}`).toBe('allow');
  expect(guardsNamed(next), `the watch-only reply must block on no guard: ${shown(next)}`).toEqual([]);
  expect(next.ended - off.ended, `the watch-only reply must come within a second of deep off ending: ${shown(next)}`).toBeLessThanOrEqual(1000);
}, 300_000);
