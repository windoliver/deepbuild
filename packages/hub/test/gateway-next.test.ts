import { afterAll, expect, it } from 'vitest';
import { Client, cleanup, gateway, pairToken, shown } from '../../../tests/acceptance/4027/helpers.ts';

afterAll(cleanup, 60_000);

it('a refusal through the gateway holds to error@2 and carries its next hint in a resource block of its own, outside its one text block', async () => {
  const g = await gateway();
  const reader = Client.forToken(g, await pairToken(g, 'read_only'));
  await reader.initialize();
  const typed = await reader.call('deep_search', { query: 7 });
  expect(typed.json?.result?.isError, shown(typed)).toBe(true);
  const content = typed.json!.result.content as { type: string; text?: string; resource?: { uri: string; text: string } }[];
  const texts = content.filter((c) => c.type === 'text').map((c) => JSON.parse(c.text!) as Record<string, unknown>);
  expect(texts, shown(typed)).toHaveLength(1);
  expect(texts[0], shown(typed)).toMatchObject({ code: 'type', path: '/params/arguments/query' });
  expect(texts[0]!.next, shown(typed)).toBeUndefined();
  expect(content.filter((c) => c.type === 'resource').map((c) => ({ uri: c.resource!.uri, ...JSON.parse(c.resource!.text) as object }))).toEqual([{ uri: 'deep://next', next: { code_page: 'deep://codes/type' } }]);
}, 300_000);
