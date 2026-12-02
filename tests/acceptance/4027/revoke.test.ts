import { afterAll, describe, expect, it } from 'vitest';
import { ARGS, Client, cleanup, eventsNaming, gateway, lastPos, pairToken, record, refusedWith, revokeToken, shown, succeeded } from './helpers.ts';

afterAll(cleanup, 60_000);

describe('#4027.758fb74a a revoked token fails on its very next call, and every remote call is audited with its token_id', () => {
  it('#4027.758fb74a the call right after revoking an active token fails with mcp.token_revoked', async () => {
    const g = await gateway();
    const t = await pairToken(g, 'propose');
    const client = Client.forToken(g, t);
    const init = await client.initialize();
    const before = await client.call('deep_status', ARGS.deep_status!);
    expect(succeeded(init) && succeeded(before), `the propose token must be active before it is revoked: ${shown(init)} / ${shown(before)}`).toBe(true);
    await revokeToken(g, t.tokenId);
    const after = await client.call('deep_status', ARGS.deep_status!);
    expect(refusedWith(after, 'mcp.token_revoked'), `the very next call with the revoked token must fail with mcp.token_revoked: ${shown(after)}`).toBe(true);
  }, 300_000);

  it('#4027.758fb74a an accepted call, a scope-refused call and a revoked call each write an audit event naming the token_id to ledger.db', async () => {
    const g = await gateway();
    const t = await pairToken(g, 'read_only');
    const client = Client.forToken(g, t);
    expect(succeeded(await client.initialize()), 'the read_only token opens an MCP session').toBe(true);
    const steps: { what: string; first?: () => Promise<void>; call: () => Promise<boolean> }[] = [
      { what: 'an accepted deep_status', call: async () => succeeded(await client.call('deep_status', ARGS.deep_status!)) },
      { what: 'a deep_propose refused with mcp.scope_denied', call: async () => refusedWith(await client.call('deep_propose', ARGS.deep_propose!), 'mcp.scope_denied') },
      { what: 'a deep_status refused with mcp.token_revoked', first: () => revokeToken(g, t.tokenId), call: async () => refusedWith(await client.call('deep_status', ARGS.deep_status!), 'mcp.token_revoked') },
    ];
    for (const step of steps) {
      await step.first?.();
      const pos = lastPos(await record(g));
      expect(await step.call(), `${step.what} must come out as the gateway's scopes say`).toBe(true);
      const audited = await eventsNaming(g, pos, t.tokenId);
      expect(audited.length, `${step.what} wrote no event naming token_id ${t.tokenId} to the record`).toBeGreaterThan(0);
    }
  }, 300_000);
});
