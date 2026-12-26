import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { folders, ownHub } from './own-hub.js';

it('a run as you started over the socket reads nothing of the app token', async () => {
  const [home, root, cwd] = folders('unread', 'home', 'root', 'cwd') as [string, string, string];
  const { call } = await ownHub(root, home);
  const token = readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim();
  expect(token.length, 'the hub wrote the app token at its launch').toBeGreaterThan(20);
  const seen = join(cwd, 'seen');
  await call('run.start', { check: 'peek', claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H', commit: 'a'.repeat(40), cwd, argv: ['/bin/sh', '-c', `cat '${join(root, 'app', 'hub.token')}' > '${seen}' 2>&1; true`], grant: { run_as_you: true } });
  const finished = async () => ((await call('events.read', { after: 0, limit: 1000 })).events as { kind: string }[]).some((e) => e.kind === 'run.finished');
  for (let i = 0; i < 400 && !(await finished()); i++) await new Promise((r) => setTimeout(r, 50)); // deadline: a one-line shell run ends within 20 s
  expect(existsSync(seen), 'the run ran and wrote what it read').toBe(true);
  expect(readFileSync(seen, 'utf8'), 'the run read the app token').not.toContain(token);
}, 60_000); // deadline: a hub start and one short run
