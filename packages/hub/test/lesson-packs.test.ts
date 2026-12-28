import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { agentWorld, callTool, cleanup, rootOf, valueOf } from '../../../tests/acceptance/26/helpers.ts';

afterAll(cleanup, 30_000);

it('a cold lesson presentation checks its pinned pack without making Claude wait for the whole catalog', async () => {
  const { home, agent, hub, session } = await agentWorld({ prompt: 'Show me a lesson on energy.' });
  const document = readFileSync(new URL('../../../packs/examples/lessons/energy-stores/piece.json', import.meta.url), 'utf8');
  const args = { doc: null, document, include: ['issues'] };
  await agent.stamp(hub, session, 'deep_show', args);
  const shown = valueOf(await callTool(agent, 'deep_show', args, 70_000), 'deep_show');
  expect(shown.outcome).toBe('presented');
  expect(shown.issues.filter((issue: { severity: string }) => issue.severity === 'error')).toEqual([]);
  const store = join(rootOf(home), 'packs');
  const versions = readdirSync(store).filter(file => file.endsWith('.json')).map(file => JSON.parse(readFileSync(join(store, file), 'utf8')));
  expect(versions.map(v => [v.ref, v.checks])).toEqual([['deepbuild/foley@1.0.0', 1]]);
}, 110_000);
