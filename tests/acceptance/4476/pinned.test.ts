import { describe, expect, it } from 'vitest';
import type { ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import {
  admit, admitted, answer, asksNaming, edgesOf, loadedVersion, openHost, openWorld, piece, provides, settledWithin, shape, sleep, uses, waitUntil,
  type Json, type World,
} from '../103/helpers.ts';

const PINNED = '#4476.61297360';
const PLANTED = '#4476.6dc1e37f';
const P1 = 'ext.stocks.prices@1';
const STOCKS = 'acme/stocks';
const QUOTES = 'acme/quotes';
const BRIEF = 'acme/brief';
const EDGE = `${BRIEF} uses ${P1}`;
const PRICE = shape({ symbol: { type: 'string' }, cents: { type: 'integer' } });
const CENTS_AS_TEXT = shape({ symbol: { type: 'string' }, cents: { type: 'string' } });

const source = (id: string, schema: Json, value: Json, version = '1.0.0') => piece({
  id, version,
  spec: { outputs: [{ interface: P1, kind: 'reading', schema, value }] },
  manifest: { provides: [provides(P1, [schema])], ...(id === STOCKS ? {} : { replaces: [P1] }) },
});
const briefPreferringStocks = () => piece({ id: BRIEF, spec: { uses: [P1], read: true }, manifest: { uses: [uses(P1, 0, PRICE, { from: STOCKS })] } });
const briefEdges = async (h: ExtensionHost) => (await edgesOf(h)).filter((e) => e.user === BRIEF);

async function briefWiredToStocksBesideQuotes(): Promise<{ w: World; h: ExtensionHost }> {
  const w = await openWorld();
  const h = await openHost(w);
  await admitted(h, await source(STOCKS, PRICE, { symbol: 'ACME', cents: 11111 }), 'stocks 1.0.0');
  await admitted(h, await source(QUOTES, PRICE, { symbol: 'ACME', cents: 22222 }), 'the quotes source');
  await admitted(h, await briefPreferringStocks(), 'the brief, preferring the stocks source');
  expect(await briefEdges(h), 'the brief starts wired to the provider it prefers').toEqual([{ user: BRIEF, uses: P1, interface: P1, provider: STOCKS }]);
  return { w, h };
}

describe(`${PINNED} ${PLANTED} a use's preferred provider that stops matching or is removed never silently rewires the use to another provider`, () => {
  it(`${PINNED} ${PLANTED} a new version of the preferred provider whose row no longer matches the use is refused, naming the edge, the provider and /properties/cents/type, while another installed provider matches; 1.0.0 stays and the brief stays wired to it`, async () => {
    const { h } = await briefWiredToStocksBesideQuotes();
    const got = await admit(h, await source(STOCKS, CENTS_AS_TEXT, { symbol: 'ACME', cents: '33333' }, '2.0.0'));
    expect(got.ok, `stocks 2.0.0, which no longer matches ${EDGE}, installed and the brief was rewired silently: ${JSON.stringify(await briefEdges(h))}`).toBe(false);
    if (got.ok) return;
    expect(got.reason, 'names the edge').toContain(EDGE);
    expect(got.reason, 'names the preferred provider').toContain(STOCKS);
    expect(got.reason, 'names the first differing schema path').toContain('/properties/cents/type');
    expect(await loadedVersion(h, STOCKS), 'the version in use stays').toBe('1.0.0');
    expect(await briefEdges(h), 'the brief stays wired to the provider it prefers').toEqual([{ user: BRIEF, uses: P1, interface: P1, provider: STOCKS }]);
  }, 240_000);

  it(`${PINNED} ${PLANTED} removing the preferred provider of a required use while another provider matches asks you once, naming the brief, and rewires nothing before your yes`, async () => {
    const { w, h } = await briefWiredToStocksBesideQuotes();
    const removing = h.disable(STOCKS);
    removing.catch(() => undefined);
    const first = await waitUntil(async () => {
      const asked = await asksNaming(w, BRIEF);
      if (asked.length) return { asked, state: 'asked' };
      const state = await settledWithin(removing, 1);
      return state === 'waiting' ? undefined : { asked, state };
    }, 30_000, `an ask naming ${BRIEF}, or the removal ending`);
    expect(first.asked.length, `${EDGE} was rewired off ${STOCKS} with no ask: the removal ${first.state}, and the brief now reads from ${JSON.stringify(await briefEdges(h))}`).toBeGreaterThan(0);
    await sleep(1_000);
    const asked = await asksNaming(w, BRIEF);
    expect(asked, 'one ask, naming the brief').toHaveLength(1);
    expect(await settledWithin(removing, 100), 'the removal waits for your answer').toBe('waiting');
    expect(await briefEdges(h), 'nothing is rewired before your answer').toEqual([{ user: BRIEF, uses: P1, interface: P1, provider: STOCKS }]);
    await answer(w, asked[0]!.ask, 'allow');
    expect(await settledWithin(removing, 30_000), 'your yes lets the removal finish').toBe('done');
    expect(await briefEdges(h), 'then the brief reads from the other provider').toEqual([{ user: BRIEF, uses: P1, interface: P1, provider: QUOTES }]);
  }, 240_000);
});
