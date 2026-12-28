import { describe, expect, it } from 'vitest';
import { admit, admitted, edgesOf, openHost, openWorld, piece, shape, uses } from '../103/helpers.ts';

const DIGESTLESS = '#4476.09960780';
const PLANTED = '#4476.6dc1e37f';
const P1 = 'ext.stocks.prices@1';
const STOCKS = 'acme/stocks';
const BRIEF = 'acme/brief';
const PRICE = shape({ symbol: { type: 'string' }, cents: { type: 'integer' } });
const CENTS_AS_TEXT = shape({ symbol: { type: 'string' }, cents: { type: 'string' } });

const stocksKeepingNoDigests = () => piece({
  id: STOCKS,
  spec: { outputs: [{ interface: P1, kind: 'reading', schema: CENTS_AS_TEXT, value: { symbol: 'ACME', cents: '12345' } }] },
  manifest: { provides: [{ interface: P1, kind: 'reading', minor: 0, schema: CENTS_AS_TEXT }] },
});
const briefStatingItsDigest = () => piece({ id: BRIEF, spec: { uses: [P1], read: true }, manifest: { uses: [uses(P1, 0, PRICE)] } });

describe(`${DIGESTLESS} ${PLANTED} a provider omitting digests with a breaking schema is refused naming the first differing JSON Pointer`, () => {
  it(`${DIGESTLESS} ${PLANTED} a brief whose use states a digest is refused at install beside a provider that keeps no digests and retypes cents, naming the edge, the provider and /properties/cents/type`, async () => {
    const w = await openWorld();
    const h = await openHost(w);
    await admitted(h, await stocksKeepingNoDigests(), 'the stocks source keeping no digests');
    const got = await admit(h, await briefStatingItsDigest());
    expect(got.ok, `${BRIEF} uses ${P1} was wired to ${STOCKS}, which keeps no digests and types cents as a string: ${JSON.stringify(await edgesOf(h))}`).toBe(false);
    if (got.ok) return;
    expect(got.step, `refused at install: ${got.reason}`).toBe('install');
    expect(got.reason, 'names the edge').toContain(`${BRIEF} uses ${P1}`);
    expect(got.reason, 'names the provider').toContain(STOCKS);
    expect(got.reason, 'names the first differing JSON Pointer').toContain('/properties/cents/type');
    expect((await edgesOf(h)).filter((e) => e.user === BRIEF), 'nothing of the brief is wired').toEqual([]);
  }, 180_000);
});
