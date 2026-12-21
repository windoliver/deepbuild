import { describe, expect, it } from 'vitest';
import {
  AC, BALL, FLICKS, LOGIC, REMAP, STEP, TIMEOUT, bakedOf, camera, docId, dynamicBody, failsSomeNaming, logicItem, logicRemap, markBox, none, poseOut,
  presentedFailures, putEvidence, rulesProgram, runShow, scenario, sceneDoc, secs, showCall, useBin, useFolders, world, worldCall,
  type Baked, type JsonObject, type Planted, type Program, type Schedule,
} from './helpers.ts';

const PEN = 'pen';
const FROM = `logic:${LOGIC}`;
const QUARTER: Schedule = [[0, 0.25]];
const HOLD: Schedule = [[0, 1], [60, 0], [120, 1]];
const POKES = [31, 32] as const;
const POKE_STEP = 16;
const HELD_POKE = 90;
const AFTER_HOLD = 120;
const TOL = 0.01;

const show = useBin('deep-show');
const folders = useFolders();

function penDoc(p: Program, span: number): JsonObject {
  return sceneDoc({
    title: 'A 1 kg ball poked by logic in a slowed world', span, programs: [p],
    items: { cam: camera([0, 1, 8], [0, 0, 0]), [BALL]: markBox([0.2, 0.2, 0.2]), [LOGIC]: logicItem(p, { [PEN]: ['poke'] }) },
    worlds: {
      [PEN]: world({
        gravity: [0, 0, 0],
        shapes: { sphere: { kind: 'sphere', radius: 0.1 } },
        bodies: { [BALL]: dynamicBody('sphere', 'ground', [0, 0, 0], { mass: 1, sleep: false }) },
        inputs: { poke: { kind: 'poke', targets: [BALL], on: { logic: LOGIC }, impulse: [1, 0, 0] } },
        outputs: { [BALL]: poseOut(BALL) },
      }),
    },
    remaps: { [REMAP]: logicRemap(PEN) },
  });
}

function pokesRun(planted?: Planted): { pair: Baked; held: Baked } {
  const pair = rulesProgram({ name: 'pair', rates: QUARTER, fires: [{ slot: 0, steps: POKES, numbers: [0, 0] }] });
  const held = rulesProgram({ name: 'held', rates: HOLD, fires: [{ slot: 0, steps: [HELD_POKE], numbers: [0, 0] }] });
  const ev = folders();
  putEvidence(ev, [pair, held]);
  const [a, b] = [docId(31), docId(32)];
  const r = runShow(show(), scenario(ev, [a, b], [showCall(a, penDoc(pair, 2)), showCall(b, penDoc(held, 3)), worldCall(a, PEN), worldCall(b, PEN)], planted), 'the pokes');
  none([...presentedFailures(r[0]!, 'the two pokes at 1/4'), ...presentedFailures(r[1]!, 'the poke in a hold')], 'both documents are presented');
  return { pair: bakedOf(r[2]!, 'the two pokes at 1/4'), held: bakedOf(r[3]!, 'the poke in a hold') };
}

const speedAfter = (b: Baked, k: number): number => b.bodies[BALL]?.[k]?.linear[0] ?? Number.NaN;

function pairFailures(b: Baked): string[] {
  const entry = `entry poke of ball at world step ${POKE_STEP}`;
  const out: string[] = [];
  const pokes = b.kept.filter((k) => k.kind === 'poke');
  const there = pokes.filter((k) => k.step === POKE_STEP && k.target === BALL && k.from === FROM);
  if (there.length !== 2 || pokes.length !== 2) out.push(`${entry}: the world keeps ${there.length} of the two pokes from logic steps ${POKES.join(' and ')} there (all pokes: ${pokes.map((k) => `step ${k.step} from ${k.from}`).join(', ') || 'none'})`);
  if (Math.abs(speedAfter(b, POKE_STEP)) > TOL) out.push(`${entry}: the ball moves at ${speedAfter(b, POKE_STEP)} m/s before it`);
  if (!(Math.abs(speedAfter(b, POKE_STEP + 1) - 2) <= TOL)) out.push(`${entry}: the ball moves off at ${speedAfter(b, POKE_STEP + 1)} m/s after it, not 2.0 m/s`);
  return out;
}
function heldFailures(b: Baked): string[] {
  const entry = `entry poke of ball from logic step ${HELD_POKE}`;
  const out: string[] = [];
  const pokes = b.kept.filter((k) => k.kind === 'poke');
  if (pokes.length !== 1 || pokes[0]!.step !== AFTER_HOLD || pokes[0]!.from !== FROM) out.push(`${entry}: kept at ${pokes.map((k) => `world step ${k.step} from ${k.from}`).join(', ') || 'no step'}, not at world step ${AFTER_HOLD}, the first after the hold`);
  if (b.times[AFTER_HOLD] !== AFTER_HOLD * STEP) out.push(`${entry}: world step ${AFTER_HOLD} is reached at ${secs(b.times[AFTER_HOLD])}, not 1.0 s, where the hold begins`);
  if (b.times[AFTER_HOLD + 1] !== 2 * FLICKS + STEP) out.push(`${entry}: world step ${AFTER_HOLD + 1} is reached at ${secs(b.times[AFTER_HOLD + 1])}, not one step after the hold ends at 2.0 s`);
  if (Math.abs(speedAfter(b, AFTER_HOLD)) > TOL) out.push(`${entry}: the ball moves at ${speedAfter(b, AFTER_HOLD)} m/s during the hold`);
  if (!(Math.abs(speedAfter(b, AFTER_HOLD + 1) - 1) <= TOL)) out.push(`${entry}: the ball moves at ${speedAfter(b, AFTER_HOLD + 1)} m/s after the world's first step after the hold, not 1.0 m/s`);
  return out;
}

describe(`${AC[3]} at 1/4 two pokes at consecutive logic steps both apply at one world step, and a poke during a hold at 0 applies on the first step after it`, () => {
  it(`${AC[3]} two 1 N·s pokes on a 1 kg body from logic steps 31 and 32 both apply at world step 16 and it moves off at 2.0 m/s; a poke sent during a 1 s hold at 0 applies at world step 120, the world's first step after the hold`, () => {
    expect(POKES.map((k) => Math.ceil((k * 0.25 * 120) / 60)), 'logic steps 31 and 32 at 1/4 fall at child times 15.5 and 16 world steps: the first world step at or after each is 16').toEqual([POKE_STEP, POKE_STEP]);
    const { pair, held } = pokesRun();
    none([...pairFailures(pair), ...heldFailures(held)], 'the pokes');
  }, TIMEOUT);

  it(`${AC[3]} a planted world that keeps one entry a world step (world_keeps_one_entry_a_step) reads 1.0 m/s and fails, naming the entry`, () => {
    const { pair } = pokesRun('world_keeps_one_entry_a_step');
    expect(Math.abs(speedAfter(pair, POKE_STEP + 1) - 1), `the planted world reads 1.0 m/s after world step ${POKE_STEP}, got ${speedAfter(pair, POKE_STEP + 1)}`).toBeLessThanOrEqual(TOL);
    failsSomeNaming(pairFailures(pair), /^entry poke of ball at world step 16: /, 'the world that keeps one entry a step');
  }, TIMEOUT);
});
