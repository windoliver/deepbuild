import { afterAll, expect, it } from 'vitest';
import { Client, cleanup, gateway, pairToken, shown } from '../../../tests/acceptance/4027/helpers.ts';

afterAll(cleanup, 60_000);

it('a refusal through the gateway holds to error@2 and carries its next hint in a block of its own', async () => {
  const g = await gateway();
  const reader = Client.forToken(g, await pairToken(g, 'read_only'));
  await reader.initialize();
  const typed = await reader.call('deep_search', { query: 7 });
  expect(typed.json?.result?.isError, shown(typed)).toBe(true);
  const [error, hint, ...rest] = (typed.json!.result.content as { text: string }[]).map((c) => JSON.parse(c.text) as Record<string, unknown>);
  expect(error, shown(typed)).toMatchObject({ code: 'type', path: '/params/arguments/query' });
  expect(error!.next, shown(typed)).toBeUndefined();
  expect(hint).toEqual({ next: { code_page: 'deep://codes/type' } });
  expect(rest).toEqual([]);
}, 300_000);
