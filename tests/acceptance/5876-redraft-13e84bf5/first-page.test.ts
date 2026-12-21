import { countTokens } from 'gpt-tokenizer/encoding/o200k_base';
import { describe, expect, it } from 'vitest';
import {
  DOC, TIMEOUT,
  frameCostRead, onlyOnTheReferenceMac, presented, rowsOf, runShow, scenario, show, showCall, tickerCrowd,
  useEvidence, useShowBuild, type JsonValue,
} from '../5876-redraft-3c548282/helpers.ts';

const ID = '#5876.13e84bf5';
useShowBuild();
const evidence = useEvidence();

const LIMIT = 2_000;
const TICKERS = 120;
const MOST_PAGES = 12;
const tokensOf = (v: JsonValue): number => countTokens(JSON.stringify(v));

describe(`${ID} the first page of the frame_cost read is under 2,000 tokens`, () => {
  it(`${ID} on a board of ${TICKERS} logic items, whose rows together pass 2,000 tokens, the read's first page is under 2,000 tokens`, async () => {
    const ev = evidence();
    const doc = DOC(6);
    const crowd = tickerCrowd(ev, TICKERS);
    const shown = runShow(scenario(ev, doc, [showCall(doc, crowd)]), 'the ticker crowd');
    expect(shown.ok, `deep-show run answers the ticker crowd's presentation: ${shown.text.slice(0, 800)}`).toBe(true);
    presented(shown.replies[0], 'the ticker crowd');

    const first = frameCostRead(ev, doc, crowd);
    await onlyOnTheReferenceMac(first);
    const firstRows = rowsOf(first);
    expect(firstRows.length, `the first page holds rows: ${show(first)}`).toBeGreaterThan(0);
    expect(tokensOf(first), `the first page's tokens (o200k_base, its JSON): ${show(first)}`).toBeLessThan(LIMIT);

    const seen = firstRows.map((r) => r.raw as JsonValue);
    let cursor = first['next'] ?? null;
    for (let page = 1; page < MOST_PAGES && cursor !== null && tokensOf(seen) < LIMIT; page++) {
      const next = frameCostRead(ev, doc, crowd, { cursor });
      seen.push(...rowsOf(next).map((r) => r.raw as JsonValue));
      cursor = next['next'] ?? null;
    }
    expect(tokensOf(seen), `the crowd's rows, page after page, pass 2,000 tokens, so a read that put them on one page would fail: ${seen.length} rows`).toBeGreaterThanOrEqual(LIMIT);
  }, TIMEOUT);
});
