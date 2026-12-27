import { describe, expect, it } from 'vitest';
import {
  AC, DOC, SERVICE, TIMEOUT, answersAt, arr, binOf, blockOf, failsNaming, footprint, handle, isObject, none, obj, probeHandles, played, rectangleFailures, regionOf,
  sceneDoc, shadeParams, show, useBuilds, useTemp, type JsonObject, type ShowPlanted,
} from './helpers.ts';
import { CUBE_EXTRA, MOVER_EXTRA, cubeItems } from './fixtures.ts';
import { ASKER_WRITES, MOVER_WRITES, asker, mover } from './programs.ts';

const ID = AC[4];
useBuilds(['show']);
const temp = useTemp();

const MOVE = 300;
const SEEK = 400;
const STEPS = SEEK + 1;
const want = (k: number): { x0: number; x1: number; z0: number; z1: number; area: number } => {
  const dx = k >= MOVE ? 0.5 : 0;
  return { x0: 1 + dx, x1: 3 + dx, z0: 0, z1: 1, area: 2 };
};

function moverDoc(evidence: string, program: { bytes: Buffer }): JsonObject {
  return sceneDoc(evidence, { title: 'A cube logic moves', span: '7s', items: cubeItems(), extra: MOVER_EXTRA, logic: { mover: { program, params: shadeParams(1, MOVER_WRITES) } } });
}
function moved(planted?: ShowPlanted): { failures: string[]; seekRegion: string | null; playRegion: string } {
  const bin = binOf('show');
  const evidence = temp();
  const h = probeHandles(bin, evidence, moverDoc(evidence, asker('mover_probe', [], 1)), 'the moved cube');
  const program = mover(handle(h, 'sun45', 'the moved cube'), handle(h, 'cube', 'the moved cube'), MOVE);
  const run = played(bin, evidence, DOC(4), moverDoc(evidence, program), STEPS, 'the moved cube', { regions: true, seeks: [SEEK], ...(planted ? { planted } : {}) });
  const failures: string[] = [];
  const first = answersAt(run.steps, 0, 'mover', 1, 'the moved cube');
  if (first.length !== 0) failures.push(`step 0 reads ${first.length} answers before anything was asked`);
  for (let k = 1; k < STEPS; k++) {
    const a = answersAt(run.steps, k, 'mover', 1, 'the moved cube');
    if (a.length !== 1) { failures.push(`step ${k} reads ${a.length} answers, want the one to step ${k - 1}'s request`); continue; }
    failures.push(...rectangleFailures(a[0]!, want(k - 1), 1e-9, `the answer to step ${k - 1}'s request (read at step ${k})`));
  }
  const seeks = arr(run.reply['seeks'], 'the moved cube: seeks').filter(isObject);
  const seek = seeks.find((s) => s['to'] === SEEK);
  const seekRegion = seek ? regionOf({ step: SEEK, regions: obj(seek['regions'], `the seek to ${SEEK}: regions`) }, 'mover', `the seek to ${SEEK}`) : null;
  return { failures, seekRegion, playRegion: regionOf(run.steps[SEEK]!, 'mover', 'the moved cube') };
}

function floodDoc(evidence: string, program: { bytes: Buffer }): JsonObject {
  return sceneDoc(evidence, { title: 'Too many footprints', span: '1s', items: cubeItems(), extra: CUBE_EXTRA, logic: { flood: { program, params: shadeParams(16, ASKER_WRITES) } } });
}

describe(`${ID} an answer reads each caster at the pose step k's frame draws, arrives at step k + 1, and a seek reads what play read`, () => {
  it(`${ID} the cube a logic item moves 0.5 m along +x at step 300 has its outline 0.5 m along +x in the answer to step 300's request, read at step 301, and a seek to step 400 reads play's answers`, () => {
    const { failures, seekRegion, playRegion } = moved();
    none(failures, 'every step\'s answer against the cube\'s pose at the asking step');
    expect(seekRegion, `the seek to ${SEEK} reports its services region`).not.toBeNull();
    expect(seekRegion, `a seek to step ${SEEK} reads the answers play read there, byte for byte`).toBe(playRegion);
    expect(blockOf(playRegion, 1, `step ${SEEK}`).results.length, `step ${SEEK} holds the answer to step ${SEEK - 1}`).toBe(1);
  }, TIMEOUT);

  it(`${ID} a step that asks 9 footprints traps services, naming ${SERVICE} and the count 9, where 8 a step are answered`, () => {
    const bin = binOf('show');
    const evidence = temp();
    const h = probeHandles(bin, evidence, floodDoc(evidence, asker('flood_probe', [], 16)), 'the flood');
    const one = footprint(handle(h, 'sun45', 'the flood'), handle(h, 'cube', 'the flood'));
    const batches = Array.from({ length: 21 }, (_, j) => (j === 10 ? Array(8).fill(one) : j === 20 ? Array(9).fill(one) : []));
    const run = played(bin, evidence, DOC(5), floodDoc(evidence, asker('flood', batches, 16)), 30, 'the flood', { regions: true });
    expect(answersAt(run.steps, 11, 'flood', 16, 'the flood').length, 'step 11 reads the answers to step 10\'s 8 footprints').toBe(8);
    const traps = arr(run.reply['traps'] ?? [], 'the flood: traps').filter(isObject).filter((t) => t['item'] === 'flood');
    expect(traps.length, `one trap of flood: ${show(run.reply['traps'])}`).toBe(1);
    const t = traps[0]!;
    expect({ step: t['step'], kind: t['kind'], service: t['service'], count: t['count'] }, `the trap names the service and the count: ${show(t)}`)
      .toEqual({ step: 20, kind: 'services', service: SERVICE, count: 9 });
  }, TIMEOUT);

  it(`${ID} a planted service that answers from step 301's pose fails, naming the step`, () => {
    failsNaming(moved('shade_answers_from_next_pose').failures, [/the answer to step 299's request/], 'shade_answers_from_next_pose');
  }, TIMEOUT);
});
