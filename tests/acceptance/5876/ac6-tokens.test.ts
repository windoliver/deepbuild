import { describe, expect, it } from 'vitest';
import { CRITERIA, DOC, TIMEOUT, binOf, disagreeingScene, frameCost, readAfterShows, show, tokensOf, useBuilds, useTemp, type JsonObject } from './helpers.ts';

const ID = CRITERIA[6];
const LIMIT = 2_000;
useBuilds(['show']);
const temp = useTemp();

describe(`${ID} the first page of the read is under 2,000 tokens`, () => {
  it(`${ID} the first page of the read of the effects fixture with eight planes is under 2,000 tokens`, () => {
    const ev = temp();
    const [reply] = readAfterShows(binOf('show'), ev, DOC(50), [disagreeingScene()], [frameCost(DOC(50))], 'the disagreeing fixture');
    expect(reply?.['code'], `the read answers: ${show(reply)}`).toBeUndefined();
    expect(tokensOf(reply), `the first page's tokens: ${show(reply)}`).toBeLessThan(LIMIT);
  }, TIMEOUT);

  it(`${ID} a page holding the cap's 200 rows is at least 2,000 tokens, so the bound counts`, () => {
    const row: JsonObject = { kind: 'item', id: 'glass-0', cpu_ms: 0.0123, gpu_ms: 0.4567, share: 0.0891, saves_ms: 0.4321 };
    const full: JsonObject = { machine: 'Mac18,1', profile: 'release', frame: { cpu_ms: { p50: 1, p95: 2 }, gpu_ms: { p50: 3, p95: 4 } }, rows: Array.from({ length: 200 }, () => row), against: [], trace: null };
    expect(tokensOf(full)).toBeGreaterThanOrEqual(LIMIT);
  });
});
