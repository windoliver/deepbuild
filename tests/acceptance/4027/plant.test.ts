import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, gateway, pairToken, readOnlyHoldsItsScope, SURFACE } from './helpers.ts';

afterAll(cleanup, 60_000);

describe('#4027.a3772fec planted: a gateway that skips per-tool scope checks after bearer auth fails criterion 1', () => {
  it(`#4027.a3772fec the gateway planted ${SURFACE.plantSkipsScope} fails the read_only scope check of #4027.7869527d, naming mcp.scope_denied`, async () => {
    const g = await gateway({ plant: SURFACE.plantSkipsScope });
    const t = await pairToken(g, 'read_only');
    let failure: Error | undefined;
    try { await readOnlyHoldsItsScope(g, t); } catch (error) { failure = error as Error; }
    expect(failure, 'the planted gateway passed the read_only scope check').toBeDefined();
    expect(failure!.message, `the planted gateway must fail at the scope refusal, not before it: ${failure!.message}`).toMatch(/must be refused with mcp\.scope_denied|must name the tool/);
  }, 300_000);
});
