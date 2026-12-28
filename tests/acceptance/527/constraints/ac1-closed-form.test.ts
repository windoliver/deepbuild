import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, framesOf, marker, matrixAt, none, pathChannel, replies, requireMetal, rigged, sameValues, sceneDoc, timeOf, useBin, useDir, valuesOf, view3d, writeJson, type JsonObject, type Rigged } from './helpers.ts';
import { CUP_KEYS, FIGURE, MM, POLE_KEYS, RAD, REACH_ROOT, SPAN_S, angle, axisOf, boneLength, elbowOf, length, pathAt, placeOf, sub, type V3 } from './reference.ts';

const FPS = 20;
const FRAMES = SPAN_S * FPS;
const HEAD = 'items/figure#head/world';
const FOREARM = 'items/figure#forearm/world';
const HAND = 'items/figure#hand/world';
const PATHS = [HEAD, FOREARM, HAND];
const PLAN = Array.from({ length: FRAMES / 2 }, (_, i) => [i, i + FRAMES / 2]).flat();

const docOf = (rig: Rigged): JsonObject => sceneDoc({
  id: 'closed-form-527', title: 'A head that watches a cup and a hand that reaches it past a circling pole', rig, fps: FPS,
  items: { cup: marker(CUP_KEYS[0]!.v), hint: marker(POLE_KEYS[0]!.v) },
  channels: { carry: pathChannel('items/cup/at/pos', CUP_KEYS), circle: pathChannel('items/hint/at/pos', POLE_KEYS) },
  constraints: {
    watch: { owner: 'figure#head', kind: 'look_at', target: 'cup', axis: [0, 0, 1], up: [0, 1, 0], limits: { yaw: [-85, 85], pitch: [-85, 85] } },
    reach: { owner: 'figure#upper_arm', kind: 'reach2', chain: ['figure#upper_arm', 'figure#forearm', 'figure#hand'], target: 'cup', pole: 'hint' },
  },
});

function frameFailures(f: JsonObject | undefined, n: number, what: string): string[] {
  const t = n / FPS;
  const cup = pathAt(CUP_KEYS, t);
  const at = timeOf(n, FPS);
  const head = matrixAt(f, HEAD); const forearm = matrixAt(f, FOREARM); const hand = matrixAt(f, HAND);
  if (!head || !forearm || !hand) return [`${what}: at ${at} figure#head, figure#forearm and figure#hand read ${JSON.stringify(valuesOf(f)).slice(0, 300)}, not three world matrices`];
  const out: string[] = [];
  const aim = angle(axisOf(head, 2), sub(cup, placeOf(head)));
  if (!(aim <= RAD)) out.push(`${what}: the look_at watch on figure#head at ${at} aims ${aim} rad off the cup`);
  const elbow = elbowOf(REACH_ROOT, cup, pathAt(POLE_KEYS, t), boneLength(FIGURE, 'forearm'), boneLength(FIGURE, 'hand'));
  const off = (got: V3, want: V3): number => length(sub(got, want));
  if (!(off(placeOf(forearm), elbow) <= MM)) out.push(`${what}: the reach2 reach puts figure#forearm (the elbow) at ${at} at ${JSON.stringify(placeOf(forearm))}, ${off(placeOf(forearm), elbow)} m from the closed-form elbow ${JSON.stringify(elbow)} on the pole's side`);
  if (!(off(placeOf(hand), cup) <= MM)) out.push(`${what}: the reach2 reach puts figure#hand at ${at} at ${JSON.stringify(placeOf(hand))}, ${off(placeOf(hand), cup)} m from the cup ${JSON.stringify(cup)}`);
  return out;
}

describe(AC[1], () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const failures = (planted?: string): string[] => {
    const rig = rigged(dir(), 'figure', FIGURE, 'a head and an arm');
    const doc = writeJson(dir(), 'closed-form', docOf(rig));
    const out = replies(gpu(), dir(), [
      view3d({ doc, rig, fps: FPS, from: 0, frames: FRAMES, evaluate: PATHS }),
      view3d({ doc, rig, fps: FPS, from: 0, frames: FRAMES, evaluate: PATHS, plan: PLAN }),
    ], planted);
    const what = planted ?? 'the program';
    const played = framesOf(out[0]!, `${what}, played`);
    const seeked = framesOf(out[1]!, `${what}, seeked`);
    if (typeof played === 'string' || typeof seeked === 'string') return [`the look_at watch and the reach2 reach went unread: ${typeof played === 'string' ? played : seeked}`];
    return [
      ...Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => frameFailures(played.get(n), n, `${what}, played`)),
      ...PLAN.flatMap((n, k) => PATHS.filter((p) => !sameValues(seeked.get(n), played.get(n), [p])).map((p) =>
        `${what}: the ${p === HEAD ? 'look_at watch' : 'reach2 reach'} leaves ${p.slice('items/'.length, -'/world'.length)} at ${timeOf(n, FPS)} reached by a seek from frame ${PLAN[k - 1] ?? 'none'} reads ${JSON.stringify(valuesOf(seeked.get(n))[p])}, played ${JSON.stringify(valuesOf(played.get(n))[p])}`)),
    ];
  };

  it(`${AC[1]} at 40 sampled times, played and reached by seeks between poles half a turn apart, the head's look_at aims at the cup within 1e-6 rad and the hand's reach2 puts the hand on the cup and the elbow on the closed-form point on its circling pole's side within 1e-6 m, the seeked frames equal the played ones bit for bit; the twins that keep the bend side from the earlier frame and that iterate to a tolerance fail naming the reach2`, () => {
    requireMetal();
    none(failures(), 'look_at and reach2 solve in closed form every frame');
    failsNaming(failures('reach2_keeps_previous_bend_side'), ['reach2 reach'], 'reach2_keeps_previous_bend_side');
    failsNaming(failures('reach2_iterates_to_tolerance'), ['reach2 reach'], 'reach2_iterates_to_tolerance');
  }, TIMEOUT);
});
