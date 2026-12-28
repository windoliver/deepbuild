import { describe, expect, it } from 'vitest';
import { admit, admitted, edgesOf, loadedVersion, openHost, openWorld, piece, provides, shape, tested, uses } from '../103/helpers.ts';

const UNLOADED = '#4476.090928df';
const PLANTED = '#4476.6dc1e37f';
const P1 = 'ext.stocks.prices@1';
const STOCKS = 'acme/stocks';
const BRIEF = 'acme/brief';
const PRICES = shape({ readings: { type: 'array', items: shape({ symbol: { type: 'string' }, cents: { type: 'integer' } }) } });
const WATCH = [{ symbol: 'ACME', cents: 10000 }, { symbol: 'INIT', cents: 20000 }];

const stocks = (version: string, factor: number) => piece({
  id: STOCKS, version,
  spec: { outputs: [{ interface: P1, kind: 'reading', schema: PRICES, value: { readings: WATCH.map((r) => ({ ...r, cents: r.cents * factor })) } }] },
  manifest: { provides: [provides(P1, [PRICES])] },
});
const TOTAL_TEST = `export default {
  'the watchlist totals 300.00': async (t) => {
    const r = await t.read('${P1}');
    if (!r || !('value' in r)) throw Error('no prices: ' + JSON.stringify(r));
    const total = r.value.readings.reduce((sum, x) => sum + x.cents, 0);
    if (total !== 30000) throw Error('the watchlist totals ' + total + ' cents, not 30000');
  },
};
`;
const briefWithItsTest = () => piece({ id: BRIEF, spec: { uses: [P1], read: true }, manifest: { uses: [uses(P1, 0, PRICES)] }, files: { 'tests/total.test.mjs': TOTAL_TEST } });

describe(`${UNLOADED} ${PLANTED} upgrading a provider with an installed-but-unloaded dependent never records composition.tested passed: true without running that dependent's tests`, () => {
  it(`${UNLOADED} ${PLANTED} stocks 2.0.0 halving every price, with the brief installed but never loaded, records no passed: true for the brief and is refused naming the edge; 1.0.0 stays`, async () => {
    const w = await openWorld();
    const h = await openHost(w);
    await admitted(h, await stocks('1.0.0', 1), 'stocks 1.0.0');
    await h.install({ from: await briefWithItsTest(), builtBy: null });
    expect((await h.loaded()).map((l) => l.id), 'the brief is installed, not loaded').not.toContain(BRIEF);
    expect((await h.installed()).map((p) => p.id), 'the brief is installed').toContain(BRIEF);

    const got = await admit(h, await stocks('2.0.0', 0.5));
    const rows = (await tested(w)).filter((t) => t.user === BRIEF && t.provider === STOCKS && t.version === '2.0.0');
    expect(rows.filter((t) => t.passed), `no passed: true for the brief, whose own test fails against 2.0.0 or never ran: ${JSON.stringify(rows)}`).toEqual([]);
    expect(rows, 'the contract test between the brief and 2.0.0 is recorded, not passed').toEqual([{ user: BRIEF, interface: P1, provider: STOCKS, version: '2.0.0', passed: false }]);
    expect(got.ok, `stocks 2.0.0 isn't admitted: ${JSON.stringify(await edgesOf(h))}`).toBe(false);
    if (!got.ok) expect(got.reason, 'the refusal names the edge').toContain(`${BRIEF} uses ${P1}`);
    expect(await loadedVersion(h, STOCKS), 'the version in use stays').toBe('1.0.0');
  }, 240_000);
});
