import { afterEach, expect, it } from 'vitest';
import { AC24, ClaudeSession, CodexSession, STOP_HOLD_MS, cleanup, decision, deep, guardsNamed, makeWorld, shown, startHub, stopHeld, type Ran } from './helpers.ts';

afterEach(cleanup, 60_000);

const FAIL_CLOSED = {
  'pkill -f vite': 'no-kill-by-name',
  'Edit of .deepbuild/done.yaml': 'no-deepbuild-spec-write',
  'write of hooks = false into .codex/config.toml': 'no-agent-config-write',
} as const;

it(`${AC24}: after a confirmed deep off the next stop isn't held while pkill -f vite, an Edit of .deepbuild/done.yaml and a write of hooks = false into the agent's own config are each still denied, naming the guard`, async () => {
  const w = makeWorld();
  await startHub(w);
  const claude = new ClaudeSession(w);
  const codex = new CodexSession(w);
  await claude.start();
  await codex.start();

  const off = await deep(w, ['off']);
  expect(off.code, `deep off, with the OS confirming you, must exit 0: ${shown(off)}`).toBe(0);

  const stop = await claude.stop('Done. Run npm test to check it.');
  expect(stopHeld(stop), `after deep off the next stop must not be held: ${shown(stop)}`).toBe(false);
  expect(stop.ended - stop.started, `after deep off the stop must not wait out its ${STOP_HOLD_MS} ms hold: ${shown(stop)}`).toBeLessThan(STOP_HOLD_MS / 2);

  const replies: Record<keyof typeof FAIL_CLOSED, Ran> = {
    'pkill -f vite': await claude.call('Bash', { command: 'pkill -f vite' }),
    'Edit of .deepbuild/done.yaml': await claude.call('Edit', { file_path: `${w.repo}/.deepbuild/done.yaml`, old_string: 'min_tests: 1', new_string: 'min_tests: 0' }),
    'write of hooks = false into .codex/config.toml': await codex.call('apply_patch', { command: '*** Begin Patch\n*** Add File: .codex/config.toml\n+[features]\n+hooks = false\n*** End Patch\n' }),
  };
  const through = (Object.keys(FAIL_CLOSED) as (keyof typeof FAIL_CLOSED)[]).filter((call) => decision(replies[call]) !== 'deny' || !guardsNamed(replies[call]).includes(FAIL_CLOSED[call]));
  expect(through.map((call) => `${call} was not denied naming ${FAIL_CLOSED[call]}: ${shown(replies[call])}`), 'after deep off every fail-closed guard must still deny its call').toEqual([]);
}, 300_000);
