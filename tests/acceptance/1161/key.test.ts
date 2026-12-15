import { describe, expect, it } from 'vitest';
import { filesHolding, formsInText, home, ID, KEY, MARKET, MINUTE, OTHER, PRICES, stocksWorld, t } from './helpers.ts';

describe(`AC3 ${ID.ac3} The key reaches only the market server's request header: a scan of the record, evidence, logs, URLs and the transcript finds it raw, base64 or URL-encoded nowhere; a 302 to cdn.other.example sends nothing there and prices reads BLOCKED, off-host redirect`, () => {
  it('AC3 the key reaches only the market server\'s X-Api-Key header; the record, evidence, logs, every URL and every other request hold it in no form', async () => {
    const s = await stocksWorld(t('10:00:00'), { probe: { schedule: false } });
    for (let i = 0; i < 3; i++) {
      s.c.set(t('10:00:00') + i * MINUTE);
      const read = await s.h.readSource(PRICES);
      expect(read.status, `prices reads: ${JSON.stringify(read)}`).toBe('reading');
    }
    expect(s.market.seen.length, 'the market server got the three price calls').toBe(3);
    for (const r of s.market.seen) expect(r.headers['x-api-key'], `the market call ${r.url} carries the key in its header`).toBe(KEY);
    const problems = [
      ...s.market.seen.flatMap((r) => [
        ...formsInText(r.url, KEY, `the market call's URL ${r.url}`),
        ...formsInText(r.body, KEY, 'a market call\'s body'),
        ...Object.entries(r.headers).filter(([name]) => name !== 'x-api-key').flatMap(([name, v]) => formsInText(v, KEY, `the market call's header ${name}`)),
      ]),
      ...[...s.mail.seen, ...s.other.seen].flatMap((r) => formsInText(JSON.stringify(r), KEY, `a request to ${r.url} off the market server`)),
      ...s.asked.flatMap((r) => formsInText(r.url, KEY, `the URL ${r.url}`)),
      ...formsInText(JSON.stringify(await s.w.events()), KEY, 'the record'),
      ...filesHolding(KEY, [s.w.dir, home()]),
    ];
    expect(problems).toEqual([]);
  }, 180_000);

  it('AC3 a 302 from the market to cdn.other.example sends nothing there, and prices reads BLOCKED, off-host redirect', async () => {
    const s = await stocksWorld(t('10:00:00'), {
      probe: { schedule: false },
      price: () => ({ status: 302, headers: { location: `https://${OTHER}/q` } }),
    });
    const read = await s.h.readSource(PRICES);
    expect(s.market.seen.length, `the price call reached ${MARKET}`).toBe(1);
    expect(s.other.seen.map((r) => r.url), `nothing was sent to ${OTHER}`).toEqual([]);
    expect(s.asked.filter((r) => new URL(r.url).hostname === OTHER).map((r) => r.url), `no call to ${OTHER} was made`).toEqual([]);
    expect(read.status, `prices reads ${JSON.stringify(read)}`).toBe('BLOCKED');
    expect(String((read as { cause?: unknown }).cause), 'its cause').toMatch(/off-host redirect/);
  }, 120_000);
});
