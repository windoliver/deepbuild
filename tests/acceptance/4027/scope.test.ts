import { afterAll, describe, it } from 'vitest';
import { cleanup, gateway, pairToken, readOnlyHoldsItsScope, strangersAreRefused } from './helpers.ts';

afterAll(cleanup, 60_000);

describe('#4027.7869527d a read_only token reads and is held to its scope; no credential or a disallowed Origin is refused', () => {
  it('#4027.7869527d a read_only token succeeds on deep_status and deep_search and is refused with mcp.scope_denied on deep_propose, deep_claim and deep_run', async () => {
    const g = await gateway();
    await readOnlyHoldsItsScope(g, await pairToken(g, 'read_only'));
  }, 300_000);

  it('#4027.7869527d a request with no credential fails with mcp.unauthorized and one carrying a disallowed browser Origin with mcp.origin_refused', async () => {
    const g = await gateway();
    await strangersAreRefused(g, await pairToken(g, 'read_only'));
  }, 300_000);
});
