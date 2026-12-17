import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, CASCADES, FIXTURE, LIGHTING, TONE_MAP, blessCall, canonicalDraw, castleView, decided, failsNaming, framesByNumber, frameNumbered,
  goldenFingerprint, keptTrail, none, passesOf, rowsMissingFromPasses, rowsWithOtherHashes, run, skipOffMetal, trailRows, useDir, useGpu,
  type Planted, type TrailRow,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

interface Blessed { kept: TrailRow[]; keptFingerprint: unknown; goldenFingerprint: unknown; keptFixture: unknown; passes: string[]; again: TrailRow[] }

function blessThenDrawAgain(planted?: Planted): Blessed {
  const out = dir();
  const store = join(out, 'store');
  const view = castleView();
  const what = `the castle${planted ? ` (--planted ${planted})` : ''}`;
  const [bless, draw] = run(bin(), out, [blessCall(store, view), canonicalDraw(view, true)], planted);
  decided(bless!, `${what}: blessing`);
  const kept = keptTrail(store, what);
  const frame = frameNumbered(framesByNumber(draw!, `${what} drawn again with the trail on`), 0, `${what} drawn again`);
  return {
    kept: kept.rows, keptFingerprint: kept.fingerprint, goldenFingerprint: goldenFingerprint(store), keptFixture: kept.fixture,
    passes: passesOf(frame, `${what} drawn again`), again: trailRows(frame['trail'], `${what} drawn again: trail`),
  };
}

describe(`${AC[11]} blessing the castle golden writes its pass trail`, () => {
  it(`${AC[11]} blessing the castle golden writes a trail with one row for every pass the frame submits, under the golden's fingerprint, and drawing it again reproduces every row's hash`, (ctx) => {
    skipOffMetal(ctx.skip);
    const b = blessThenDrawAgain();
    for (const p of [...CASCADES, LIGHTING, TONE_MAP]) expect(b.passes, `the castle's canonical frame submits ${p}`).toContain(p);
    expect(b.keptFixture, 'the kept trail names its fixture').toBe(FIXTURE);
    expect(b.keptFingerprint, 'the trail is kept under the golden\'s fingerprint').toEqual(b.goldenFingerprint);
    none(rowsMissingFromPasses(b.kept, b.passes), 'the kept trail has one row for every pass the frame submits, in submission order');
    none(rowsWithOtherHashes(b.kept, b.again), 'drawing the castle again reproduces every row of the kept trail');
  }, 3_600_000);

  it(`${AC[11]} planted trail_skips_cascades: a trail that leaves out the cascade passes fails, naming each missing pass`, (ctx) => {
    skipOffMetal(ctx.skip);
    const b = blessThenDrawAgain('trail_skips_cascades');
    for (const p of CASCADES) expect(b.passes, `--planted trail_skips_cascades: the frame still submits ${p}`).toContain(p);
    failsNaming(rowsMissingFromPasses(b.kept, b.passes), CASCADES, 'the kept trail of --planted trail_skips_cascades');
  }, 3_600_000);
});
