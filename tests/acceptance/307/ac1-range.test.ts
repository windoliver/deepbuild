import { describe, expect, it } from 'vitest';
import {
  ABOVE_SIZE, INSTANCER, LOGIC, NEIGHBOUR, above, abovePx, agentDoc, crowdItems, programAssets, sessionDoc, stepFlicks, type JsonObject, type JsonValue,
  type V3,
} from './fixtures.ts';
import { hidingProblems, isObject, quietProblems, raisedProblems } from './judge.ts';
import { CROWD, FUEL, MARK, STEP_RATE, STRUCK_PHASE, STRUCK_STEP, elementOf, liveAt, phaseAt, posOf, rateAt } from './programs.ts';
import {
  AC, DOC, TIMEOUT, arr, blocked, brief, evalCall, frameOf, framesOf, logicCall, none, obj, pickAt, presented, programOf, putAssets, putEvidence,
  runGpu, runShow, showCall, useBins, useOut, view3d, writeJson,
} from './helpers.ts';

const ID = AC[1];
const bin = useBins(['deep-gpu', 'deep-show']);
const out = useOut();
const ELEMENT = elementOf(INSTANCER, MARK);
const BESIDE = elementOf(INSTANCER, NEIGHBOUR);
const [HERE, THERE] = [posOf(CROWD, MARK), posOf(CROWD, NEIGHBOUR)];
const BETWEEN: V3 = [(HERE[0] + THERE[0]) / 2, 0, HERE[2]];

function modelProblems(read: JsonObject, k: number): string[] {
  const failures: string[] = [];
  const arrays = obj(read['arrays'], `step ${k}: arrays`);
  const column = (name: string): JsonValue[] => arr(arrays[`${LOGIC}.${name}`], `step ${k}: ${LOGIC}.${name}`);
  const [live, phase, rate] = [column('live'), column('phase'), column('rate')];
  if (typeof read['fuel'] !== 'number' || read['fuel'] > FUEL) failures.push(`step ${k} used ${brief(read['fuel'])} of its ${FUEL} fuel`);
  if (live.length !== CROWD.slots || phase.length !== CROWD.slots || rate.length !== CROWD.slots) failures.push(`step ${k}: the arrays hold ${live.length}, ${phase.length} and ${rate.length} elements, not ${CROWD.slots}`);
  for (let i = 0; i < CROWD.slots && failures.length < 8; i++) {
    const want = { live: liveAt(CROWD, i, k), phase: phaseAt(CROWD, i, k), rate: rateAt(CROWD, i, k) };
    const got = { live: live[i] === true || live[i] === 1, phase: phase[i], rate: rate[i] };
    if (got.live !== want.live || got.phase !== want.phase || got.rate !== want.rate) failures.push(`step ${k}: slot ${i} holds ${brief(got)}, the model ${brief(want)}`);
  }
  return failures;
}

describe(`${ID} a phase of ${STRUCK_PHASE} written at step ${STRUCK_STEP} hides its element and raises column.out_of_range`, () => {
  it(`${ID} a phase of ${STRUCK_PHASE} written at step ${STRUCK_STEP} hides that element, and no other`, () => {
    const dir = out();
    const program = programOf(CROWD);
    const doc = writeJson(dir, 'crowd-above', sessionDoc('crowd-above', ABOVE_SIZE, crowdItems(CROWD, program.sha, { camera: above(BETWEEN) })));
    const steps = [STRUCK_STEP - 1, STRUCK_STEP];
    const [reply] = runGpu(bin('deep-gpu'), dir, [
      view3d({ doc, size: ABOVE_SIZE, fps: STEP_RATE, from: steps[0]!, frames: steps.length, capture: steps, targets: ['ids'], assets: putAssets(dir, program) }),
    ], `${ID} the element at steps ${steps.join(' and ')}`);
    const frames = framesOf(reply!, 'the element and its neighbour from above');
    const seen = (k: number): { element: string | null; neighbour: string | null } => {
      const frame = frameOf(frames, k, 'the element and its neighbour from above');
      return { element: pickAt(dir, frame, abovePx(BETWEEN, HERE), `step ${k}`), neighbour: pickAt(dir, frame, abovePx(BETWEEN, THERE), `step ${k}`) };
    };
    none(hidingProblems({ element: ELEMENT, neighbour: BESIDE, before: seen(steps[0]!), after: seen(steps[1]!), step: STRUCK_STEP }), `step ${STRUCK_STEP} hides ${ELEMENT} alone`);
  }, TIMEOUT);

  it(`${ID} a phase of ${STRUCK_PHASE} written at step ${STRUCK_STEP} raises column.out_of_range naming the set, the column, the slot and step ${STRUCK_STEP}`, () => {
    const store = out();
    const program = programOf(CROWD);
    putEvidence(store, program);
    const document = agentDoc('A crowd of walkers out of step', ABOVE_SIZE, crowdItems(CROWD, program.sha, { camera: above(BETWEEN) }), programAssets(program.sha));
    const D = DOC(1);
    const [shown, logic, before, at] = runShow(bin('deep-show'), store, [D], [
      showCall(D, document), logicCall(D, LOGIC, [STRUCK_STEP - 1, STRUCK_STEP]), evalCall(D, stepFlicks(STRUCK_STEP - 1)), evalCall(D, stepFlicks(STRUCK_STEP)),
    ], `${ID} the crowd checked and evaluated`);
    presented(shown!, 'the crowd of 100,000 slots with cycle columns over mesh sequences');
    expect(logic!['code'] ?? logic!['error'], `deep_query reads the logic item: ${brief(logic, 800)}`).toBeUndefined();
    const read = obj(obj(logic!['logic'], 'deep_query: logic')[LOGIC], `deep_query: logic.${LOGIC}`);
    const wrong = [
      ...(read['trap'] === null || read['trap'] === undefined ? [] : [`the program trapped: ${brief(read['trap'], 400)}`]),
      ...arr(read['steps'], 'deep_query: steps').filter(isObject).flatMap((s) => modelProblems(s, Number(s['step']))),
    ];
    if (wrong.length) blocked(`the suite's own program didn't write what its model says: ${wrong.join('; ')}`);
    none([
      ...quietProblems(before!['issues'], `the frame at step ${STRUCK_STEP - 1}`),
      ...raisedProblems(at!['issues'], { set: INSTANCER, slot: MARK, step: STRUCK_STEP }, `the frame at step ${STRUCK_STEP}`),
    ], `step ${STRUCK_STEP}'s frame raises column.out_of_range for ${ELEMENT}'s phase, and step ${STRUCK_STEP - 1}'s none`);
  }, TIMEOUT);
});
