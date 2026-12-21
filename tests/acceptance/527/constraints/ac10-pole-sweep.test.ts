import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, flicksOf, framesOf, marker, matrixAt, none, noticesOf, pathChannel, replies, requireMetal, rigged, said, sameValues, sceneDoc, seconds, timeOf, useBin, useDir, valuesOf, view3d, writeJson, type JsonObject, type Rigged } from './helpers.ts';
import { ARM, SWEEP_KEYS, SWEEP_ROOT, SWEEP_TARGET, angle, degrees, inCone, pathAt, placeOf, sub, type V3 } from './reference.ts';

const FPS = 1000;
const FRAMES = 1000;
const ROOT = 'items/arm#upper_arm/world';
const ELBOW = 'items/arm#forearm/world';
const PATHS = [ROOT, ELBOW, 'items/arm#hand/world'];
const CHAIN = ['upper_arm', 'forearm', 'hand'];
const TURN_SLACK = 1e-9;
const PLAN = [999, 870, 953, 952, 869, 900, 961, 875, 990, 866, 951, 940, 930, 0];

const docOf = (rig: Rigged): JsonObject => sceneDoc({
  id: 'pole-sweep-527', title: 'A reach whose pole sweeps through the line from the shoulder to the target', rig, fps: FPS, span: '1s',
  items: { goal: marker(SWEEP_TARGET), hint: marker(SWEEP_KEYS[0]!.v) },
  channels: { sweep: pathChannel('items/hint/at/pos', SWEEP_KEYS) },
  constraints: { reach: { owner: 'arm#upper_arm', kind: 'reach2', chain: CHAIN.map((b) => `arm#${b}`), target: 'goal', pole: 'hint' } },
});

const degenerateNamed = (f: JsonObject | undefined, n: number): boolean =>
  noticesOf(f, 'reach2_degenerate').some((x) => {
    const text = said(x);
    return CHAIN.every((b) => text.includes(b)) && (text.includes(String(flicksOf(n, FPS))) || text.includes(`"${seconds(n / FPS)}"`));
  });

describe(AC[10], () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const failures = (planted?: string): string[] => {
    const rig = rigged(dir(), 'arm', ARM, 'an arm bent at rest');
    const doc = writeJson(dir(), 'pole-sweep', docOf(rig));
    const what = planted ?? 'the program';
    const out = replies(gpu(), dir(), [
      view3d({ doc, rig, fps: FPS, from: 0, frames: FRAMES, evaluate: PATHS }),
      view3d({ doc, rig, fps: FPS, from: 0, frames: FRAMES, evaluate: PATHS, plan: PLAN }),
    ], planted);
    const played = framesOf(out[0]!, `${what}, played`);
    const seeked = framesOf(out[1]!, `${what}, seeked`);
    if (typeof played === 'string' || typeof seeked === 'string') return [`arm#forearm went unread at every time: ${typeof played === 'string' ? played : seeked}`];
    const elbowDir = (n: number): V3 | null => {
      const [root, elbow] = [matrixAt(played.get(n), ROOT), matrixAt(played.get(n), ELBOW)];
      return root && elbow ? sub(placeOf(elbow), placeOf(root)) : null;
    };
    const poleDir = (n: number): V3 => sub(pathAt(SWEEP_KEYS, n / FPS), SWEEP_ROOT);
    const turns = Array.from({ length: FRAMES - 1 }, (_, k) => k + 1).flatMap((n) => {
      const [a, b] = [elbowDir(n - 1), elbowDir(n)];
      if (!a || !b) return [`${what}: arm#forearm at ${timeOf(n, FPS)} reads no world matrix`];
      const [elbow, pole] = [angle(a, b), angle(poleDir(n - 1), poleDir(n))];
      return elbow <= pole + TURN_SLACK ? [] : [`${what}: arm#forearm turns ${degrees(elbow).toFixed(4)}° at ${timeOf(n, FPS)}, more than the pole's own ${degrees(pole).toFixed(4)}°`];
    });
    const raised = Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => {
      const cone = inCone(n / FPS);
      if (degenerateNamed(played.get(n), n) === cone) return [];
      return [`${what}: at ${timeOf(n, FPS)}, ${cone ? 'inside' : 'outside'} the 1° cone, reach2_degenerate naming ${CHAIN.join(', ')} and ${flicksOf(n, FPS)} flicks is ${cone ? 'not raised' : 'raised'}: ${said(played.get(n)?.['notices']).slice(0, 400)}`];
    });
    const seeks = PLAN.flatMap((n, k) => {
      const same = sameValues(seeked.get(n), played.get(n), PATHS) && degenerateNamed(seeked.get(n), n) === degenerateNamed(played.get(n), n);
      return same ? [] : [`${what}: arm#forearm at ${timeOf(n, FPS)} reached by a seek from frame ${PLAN[k - 1] ?? 'none'} reads ${JSON.stringify(valuesOf(seeked.get(n))[ELBOW])}, played ${JSON.stringify(valuesOf(played.get(n))[ELBOW])}`];
    });
    return [...turns, ...raised, ...seeks];
  };

  it(`${AC[10]} sweeping reach2's pole through the line from the chain's root to its target over 1 s turns the elbow by no more than the pole's own angular change at each of 1,000 sampled times, raises reach2_degenerate naming the chain and the time at the times inside the 1° cone and at no other, and seeks as it plays there; the twin that takes the bend plane from the raw cross product flips the elbow and fails naming the time`, () => {
    requireMetal();
    none(failures(), 'the bend plane leaves the pole for the rest-pose fallback inside the cone');
    failsNaming(failures('reach2_raw_cross_product'), [timeOf(953, FPS)], 'reach2_raw_cross_product');
  }, TIMEOUT);
});
