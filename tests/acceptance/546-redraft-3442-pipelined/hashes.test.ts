import { describe, expect, it } from 'vitest';
import { ITEM, LAST_STEP, TAG, TEST_MS, dueOf, inlineHashes, live, logicBin, none, pipelinedByCheck, play, prebuild, show, unitsPiece } from './helpers.ts';

prebuild(() => { logicBin(); });

describe(`${TAG} the pipelined 600-unit item's full-state hashes`, () => {
  it(`${TAG} the pipelined 600-unit item's full-state hash at every step equals an inline run's`, async () => {
    const p = unitsPiece();
    expect(pipelinedByCheck(p), 'check says the 30 Hz item with only linear and hold writes runs pipelined').toBe(true);
    const l = live(logicBin());
    let frames: Awaited<ReturnType<typeof play>>;
    let inline: Awaited<ReturnType<typeof inlineHashes>>;
    try {
      frames = await play(l, p);
      inline = await inlineHashes(l, p, LAST_STEP);
    } finally { l.stop(); }
    const seen = new Set<number>();
    const failures: string[] = [];
    for (const f of frames) {
      const k = dueOf(f.t);
      seen.add(k);
      const want = inline[k];
      const got = f.deep;
      const wantItem = want && typeof want === 'object' && !Array.isArray(want) ? want[ITEM] : undefined;
      const gotItem = got && typeof got === 'object' && !Array.isArray(got) ? got[ITEM] : undefined;
      if (typeof wantItem !== 'string') failures.push(`step ${k}: the inline run gave no full-state hash for ${ITEM}: ${show(want)}`);
      else if (gotItem !== wantItem) failures.push(`frame ${f.frame} (step ${k}): the pipelined run's full-state hash ${show(gotItem)} differs from the inline run's ${wantItem}`);
    }
    const missed = Array.from({ length: LAST_STEP + 1 }, (_, k) => k).filter((k) => !seen.has(k));
    none([...missed.map((k) => `step ${k}: no frame drew it`), ...failures], 'the pipelined run against the inline run, step by step');
  // deadline: builds and 240 frames plus 121 inline steps; this only turns a hang into a failure
  }, TEST_MS);
});
