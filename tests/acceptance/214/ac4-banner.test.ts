import { describe, it } from 'vitest';
import { BANNER, BANNER_VIEW, agentDoc, bannerItems, sessionDoc } from './fixtures.ts';
import {
  AC, CHECKED, DRAWN, assembled, assetOf, docId, failsNaming, frameAt, framesOf, none, requireMetal, runGpu, runShow, showCall, storedIn, useBins, useOut, view3d,
  writeJson, type GpuPlant,
} from './helpers.ts';
import { isObject, presentedFailures, refusalFailures, vertexFailures } from './judges.ts';
import { CLOTH, CLOTH_COUNT, clothThrough, clothWrites } from './models.ts';
import { cloth, idle } from './programs.ts';

const ID = AC[4];
const bin = useBins(['deep-gpu', 'deep-show']);
const out = useOut();
const SAMPLED = Array.from({ length: 12 }, (_, k) => 5 * (k + 1));
const LAST = SAMPLED[SAMPLED.length - 1]!;
const OPENED_AT = LAST + 2;
const BACKWARDS = [...SAMPLED].reverse();

function vertexFailuresOf(how: 'played straight' | 'after a seek', planted?: GpuPlant): string[] {
  const program = assembled(cloth());
  const dir = out();
  const doc = writeJson(dir, 'banner', sessionDoc('cloth-banner', BANNER_VIEW.size, bannerItems(program.sha)));
  const order = how === 'played straight'
    ? { frames: LAST + 1 }
    : { from: OPENED_AT, frames: SAMPLED.length + 1, seeks: BACKWARDS.map((to, k) => ({ after: k === 0 ? OPENED_AT : BACKWARDS[k - 1]!, to })) };
  const [reply] = runGpu(bin('deep-gpu'), dir, [view3d({ doc, size: BANNER_VIEW.size, assets: assetOf(dir, program), world: [BANNER], ...order })], `the banner ${how}`, planted);
  const frames = framesOf(reply!, `the banner ${how}`);
  const particles = clothThrough(OPENED_AT);
  return SAMPLED.flatMap((n) => {
    const world = frameAt(frames, n, `the banner ${how}`)['world'];
    return vertexFailures(isObject(world) ? world[BANNER] : undefined, particles[n]!, n, how, CLOTH.nu);
  });
}

describe(`${ID} a 20 × 14 cloth banner stepped in logic and skinned on a plate of 20 × 14 vertices`, () => {
  it(`${ID} at every sampled frame each vertex equals the array's value for its row and column, played straight and after a seek`, () => {
    requireMetal();
    none(vertexFailuresOf('played straight'), `the plate's vertices against the array at frames ${SAMPLED.join(', ')}, played straight`);
    none(vertexFailuresOf('after a seek'), `the plate's vertices against the array at frames ${BACKWARDS.join(', ')}, each after a seek`);
  }, DRAWN);

  it(`${ID} an array of 279 is refused at check, naming 279 and 280`, () => {
    const dir = out();
    const [whole, short] = [assembled(cloth()), assembled(idle('cloth-279', clothWrites(CLOTH_COUNT - 1)))];
    const [fits, refused] = runShow(bin('deep-show'), {
      evidence: dir, docs: [docId(41), docId(42)],
      calls: [
        showCall(docId(41), agentDoc('Banner of 280', BANNER_VIEW.size, bannerItems(whole.sha), { weaver: storedIn(dir, whole) })),
        showCall(docId(42), agentDoc('Banner of 279', BANNER_VIEW.size, bannerItems(short.sha, CLOTH_COUNT - 1), { weaver: storedIn(dir, short) })),
      ],
    }, 'the banner of 280 and the banner of 279');
    none(presentedFailures(fits!, 'an array of 280 skinned on the plate of 20 × 14 vertices'), 'the skin whose array fits the lattice is presented');
    none(refusalFailures(refused!, [CLOTH_COUNT - 1, CLOTH_COUNT], 'an array of 279 skinned on the plate of 20 × 14 vertices'), 'the refusal names 279 and 280');
  }, CHECKED);

  it(`${ID} a planted skin that reads the array one step ahead fails the seek comparison, naming the frame`, () => {
    requireMetal();
    failsNaming(vertexFailuresOf('after a seek', 'skin_reads_next_step'), [/^frame \d+ \(after a seek\): vertex \d+ /], 'skin_reads_next_step');
  }, DRAWN);
});
