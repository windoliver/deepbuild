import { afterAll, expect, it } from 'vitest';
import { Client, cleanup, gateway, refusedWith, shown, succeeded, ARGS } from '../../../tests/acceptance/4027/helpers.ts';
import { deep } from './hub.js';

afterAll(cleanup, 60_000);

it('deep gateway pair prints a one-time code /pair trades for a token, and deep gateway revoke refuses its next call', async () => {
  const g = await gateway();
  const paired = await deep(g.home, g.home, ['gateway', 'pair', 'read_only']);
  expect(paired.code, paired.stderr).toBe(0);
  const code = paired.stdout.trim().split('\n').at(-1)!;
  const traded = await fetch(`${g.base}/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
  const body = await traded.json() as { token: string; token_id: string };
  expect(traded.status).toBe(200);
  const again = await fetch(`${g.base}/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
  expect(await again.text()).toContain('mcp.unauthorized');

  const client = Client.forToken(g, { token: body.token, tokenId: body.token_id, scope: 'read_only' });
  await client.initialize();
  const before = await client.call('deep_status', ARGS.deep_status!);
  expect(succeeded(before), shown(before)).toBe(true);

  const revoked = await deep(g.home, g.home, ['gateway', 'revoke', body.token_id]);
  expect(revoked.code, revoked.stderr).toBe(0);
  expect(revoked.stdout).toContain(body.token_id);
  const after = await client.call('deep_status', ARGS.deep_status!);
  expect(refusedWith(after, 'mcp.token_revoked'), shown(after)).toBe(true);

  const unknown = await deep(g.home, g.home, ['gateway', 'revoke', '01J0000000000000000000000Z']);
  expect(unknown.code).toBe(2);
}, 180_000);
