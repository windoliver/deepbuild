import { describe, expect, it } from 'vitest';
import {
  DIRT_IMAGE_BYTES, FOOTPRINT, ID, LICENSE, docId, holderProblems, look, none, readingOf, renderBack, requireMacos, runShow, scene, scratch,
  short, showCall, showScenario, snapshotSha, store, useBins, type JsonObject,
} from './show-helpers.ts';

const bins = useBins();
const SEEDS = 64;
const SIZE: [number, number] = [160, 120];
const DOC = docId(3);
const LOOK_ID = 'dirt-3526';
const HOLDER = 'SEEDED';

const seedOf = (k: number): number => 3526_000 + 7919 * k;

function dirtyLook(): string {
  return JSON.stringify(look(LOOK_ID, { bloom: { intensity: 0.3, radius: 0.85, dirt: { texture: 'seeded', intensity: 2 } } }));
}

function documentUnder(seed: number, lookSha: string): JsonObject {
  return scene('A lamp under seeded lens dirt', SIZE, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [2.5, 2, 5], target: [0, 0.4, 0], fov: 40 } },
    sky: { kind: 'sky@1', params: { top: [0.9, 0.9, 0.95, 1], low: [0.6, 0.6, 0.65, 1], ambient_top: [0.8, 0.8, 0.8], ambient_low: [0.4, 0.4, 0.4] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 6, color: [1, 1, 1] }, at: { rot: [-40, 25, 0] } },
    white: { kind: 'material@1', params: { base_color: [0.95, 0.95, 0.95], roughness: 0.4 } },
    block: { kind: 'extrude@1', params: { outline: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], depth: 0.8 }, at: { pos: [0, 0, 0] }, material: 'white' },
  }, { seed, look: { asset: `${LOOK_ID}@1` }, assets: { [LOOK_ID]: { sha256: lookSha, license: LICENSE } } });
}

describe(`${ID.ac3} one deep-show process holds no more seeded dirt images than its bound`, () => {
  it(`${ID.ac3} one deep-show process drawing one document under 64 seeds with dirt texture seeded holds no more dirt images than SEEDED's bound, and each frame's pixel hash equals a fresh process's for that seed`, () => {
    requireMacos('3D render-back');
    const evidence = scratch();
    const lookSha = store(evidence, dirtyLook());
    const calls: JsonObject[] = [];
    for (let k = 1; k <= SEEDS; k++) {
      calls.push(showCall(DOC, documentUnder(seedOf(k), lookSha), SIZE));
      calls.push(renderBack(DOC, k, SIZE));
      if (k === 1) calls.push(FOOTPRINT);
    }
    calls.push(FOOTPRINT);
    const replies = runShow(bins('deep-show'), showScenario(evidence, [DOC], calls), `${SEEDS} seeds in one deep-show process`);
    const shas: string[] = [];
    const problems: string[] = [];
    for (let k = 1; k <= SEEDS; k++) {
      const back = replies[k === 1 ? 1 : 2 * k]!;
      const sha = snapshotSha(back);
      if (back['outcome'] !== 'presented' || sha === null) problems.push(`seed ${seedOf(k)}: render_back of revision ${k} isn't presented with a snapshot: ${short(back)}`);
      shas.push(sha ?? '');
    }
    none(problems.slice(0, 10), `each of the ${SEEDS} seeds is drawn in the one process`);
    expect(new Set(shas).size, `the seeded dirt changes the frame from seed to seed (${new Set(shas).size} different frames of ${SEEDS})`).toBeGreaterThan(SEEDS / 2);

    const first = readingOf(replies[2], 'after the first seed');
    const after = readingOf(replies[replies.length - 1], `after ${SEEDS} seeds`);
    const gauge = after.gauges.find((g) => g.name === HOLDER);
    console.log(`PROOF ${ID.ac3} after ${SEEDS} seeds: ${short(gauge ?? after.gauges.map((g) => g.name), 2000)}`);
    const grown = after.heap !== null && first.heap !== null ? after.heap - first.heap : null;
    const held = grown === null ? 'its heap could not be read' : `its heap grew ${grown} B from the first seed to the last, ${(grown / DIRT_IMAGE_BYTES).toFixed(1)} dirt images of ${DIRT_IMAGE_BYTES} B`;
    none(holderProblems(after, HOLDER, SEEDS, 'seeds').map((p) => `${p} (${held})`), `the lens dirt images one deep-show process holds after ${SEEDS} seeds (${HOLDER}), within their declared bounds`);

    for (let k = 1; k <= SEEDS; k++) {
      const fresh = scratch();
      const freshLook = store(fresh, dirtyLook());
      const [, back] = runShow(bins('deep-show'), showScenario(fresh, [DOC], [showCall(DOC, documentUnder(seedOf(k), freshLook), SIZE), renderBack(DOC, 1, SIZE)]), `seed ${seedOf(k)} in a fresh deep-show process`);
      const sha = snapshotSha(back!);
      if (sha !== shas[k - 1]) problems.push(`seed ${seedOf(k)}: the long process's frame hashes ${shas[k - 1]}, a fresh process's ${short(sha ?? back)}`);
    }
    none(problems, `each frame of the long process equals the frame a fresh process draws for its seed`);
  }, 7_200_000);
});
