import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, test } from 'vitest';
import {
  buildDeepHook, cleanup, hook, makeHome, makeWorktree, newSession, pastFacts, payload, shown, startHub, stopHub, turn, widenedFacts, word, writeRules,
} from '../acceptance/18/session/helpers.ts';

beforeAll(buildDeepHook, 900_000);
afterEach(cleanup, 30_000);

test('measurement only, not an acceptance test: the hub\'s stderr when a session runs after a restart on widened facts, as AC5 does', async () => {
  const { tmp, home } = makeHome();
  const redact = (text: string): string => [home, tmp, homedir()].reduce((s, p) => s.split(p).join('~'), text);
  const print = (label: string, value: unknown): void => console.log(`MEASURE ${label} ${redact(typeof value === 'string' ? value : JSON.stringify(value))}`);
  const tag = word('g');
  writeRules(home, {
    [`deep18-${tag}`]: { match: `shell:echo ${tag}-*`, scope: 'all_repos', mode: 'block', reason: `The ${tag} commands are guarded in this test.`, next_step: 'Leave them.', fail_closed: false },
  });
  const wt = makeWorktree(join(tmp, 'wt'));
  const past = pastFacts();
  const first = await startHub(home);
  print('first hub output', first.output());
  await stopHub(first);
  const hub = await startHub(home, { facts: widenedFacts(join(tmp, 'facts'), past) });
  print('widened hub output at ready', hub.output());
  const s = newSession(home, wt, past);
  const started = await hook(home, s, payload(s, 'SessionStart', { source: 'resume' }));
  print('SessionStart', shown(started));
  const t = turn(s, 'Run the one command.', `echo ${tag}-one`);
  for (const [name, body] of Object.entries(t)) print(name, shown(await hook(home, s, body)));
  print('widened hub output after the session', hub.output());
}, 600_000);
