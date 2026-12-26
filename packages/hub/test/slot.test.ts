// A check run inside a real hub takes a `cpu.slot` lease from the kernel's lease table first (#29: at most half the
// CPU cores run checks; the slot it holds shows in the lease table), and gives it back once it has ended.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { folders, ownHub } from './own-hub.js';

it('a check run holds a cpu.slot lease while it runs and releases it once it has ended', async () => {
  const [home, root, cwd] = folders('slot', 'home', 'root', 'cwd') as [string, string, string];
  const go = join(cwd, 'go');
  writeFileSync(join(cwd, 'check.sh'), `#!/bin/sh\nwhile [ ! -f '${go}' ]; do sleep 0.05; done\n`, { mode: 0o755 });
  const { call } = await ownHub(root, home);
  const events = async (kind: string) => ((await call('events.read', { after: 0, limit: 1000 })).events as { kind: string; data: Record<string, unknown> }[]).filter((e) => e.kind === kind);
  const slots = async () => (await events('lease.acquired')).filter((e) => (e.data.resource as { kind: string }).kind === 'cpu.slot');
  const { run } = await call('run.start', { check: 'slow', claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H', commit: 'a'.repeat(40), cwd, argv: ['/bin/sh', join(cwd, 'check.sh')], grant: { write: [cwd] } });
  for (let i = 0; i < 200 && !(await events('run.started')).length; i++) await new Promise((r) => setTimeout(r, 50));
  const held = await slots();
  expect(held.length, 'the run took one cpu.slot lease before it started').toBe(1);
  expect(held[0]!.data.run, 'held for that run').toBe(run);
  writeFileSync(go, '');
  for (let i = 0; i < 200 && !(await events('run.finished')).length; i++) await new Promise((r) => setTimeout(r, 50));
  for (let i = 0; i < 100 && !(await events('lease.released')).some((e) => (e.data.resource as { kind: string }).kind === 'cpu.slot'); i++) await new Promise((r) => setTimeout(r, 50));
  expect((await events('lease.released')).filter((e) => (e.data.resource as { kind: string }).kind === 'cpu.slot').length, 'and released it once the run ended').toBe(1);
}, 60_000);
