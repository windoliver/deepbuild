import { describe, it } from 'vitest';
import { channels, failsNaming, framesOf, none, requireMetal, useDir, useGpu, view3dCall, writeJson, type JsonObject } from '../448/helpers.ts';
import {
  AC, BOTH, CAM, EXCHANGED, FIRST, type Planted, type Suns, againstControl, blocked, budgetNotices, controlsDifferFailures, frameOf, lxText, postDoc, receiverOf,
  runGpu, shadowsOf,
} from './helpers.ts';

const ID = AC[3];
const bin = useGpu();
const dir = useDir();
const B_WINS: Suns = { first: 'sun_b', lux: FIRST, casting: ['sun_b'] };
const A_WINS: Suns = { first: 'sun_a', lux: EXCHANGED, casting: ['sun_a'] };
const SCENES: { scene: Suns; control: Suns }[] = [
  { scene: { first: 'sun_a', lux: FIRST, casting: BOTH }, control: B_WINS },
  { scene: { first: 'sun_b', lux: FIRST, casting: BOTH }, control: B_WINS },
  { scene: { first: 'sun_a', lux: EXCHANGED, casting: BOTH }, control: A_WINS },
];

function comparisonFailures(planted?: Planted): string[] {
  const out = dir();
  const drawn = [B_WINS, A_WINS, ...SCENES.map((c) => c.scene)];
  const calls = drawn.map((s, i) => view3dCall({ doc: writeJson(out, `doc-${i}`, postDoc(`post-${i}`, s)), size: CAM.size, targets: ['linear'] }));
  const replies = runGpu(bin(), out, calls, planted);
  const shadows = drawn.map((s, i) => { const what = lxText(s); return shadowsOf(receiverOf(out, frameOf(replies[i]!, 0, what), what)); });
  return [
    ...controlsDifferFailures(shadows[0]!, shadows[1]!, `the controls (${lxText(B_WINS)}; ${lxText(A_WINS)})`),
    ...SCENES.flatMap((c, k) => againstControl(shadows[2 + k]!, shadows[c.control === B_WINS ? 0 : 1]!, lxText(c.scene))),
  ];
}

const FPS = 10;
const exchangeAtFrameOne = (id: string, from: number, to: number): JsonObject =>
  ({ target: `items/${id}/params/illuminance`, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'hold' }, k1: { t: `${1 / FPS}s`, value: to, interp: 'hold' } } });

function seekFailures(): string[] {
  const out = dir();
  const first: Suns = { first: 'sun_a', lux: FIRST, casting: BOTH };
  const doc = writeJson(out, 'seek', postDoc('seek', first, channels([exchangeAtFrameOne('sun_a', FIRST.sun_a, EXCHANGED.sun_a), exchangeAtFrameOne('sun_b', FIRST.sun_b, EXCHANGED.sun_b)])));
  const [played] = runGpu(bin(), out, [view3dCall({ doc, size: CAM.size, fps: FPS, frames: 3, seeks: [{ after: 1, to: 0 }], capture: [0, 1], targets: ['linear'] })]);
  const [fresh] = runGpu(bin(), out, [view3dCall({ doc, size: CAM.size, fps: FPS, frames: 1, capture: [0], targets: ['linear'] })]);
  const frames = framesOf(played!, 'the played run');
  if (frames.map((f) => f.frame).join() !== '0,1,0') blocked(`the played run drew frames ${frames.map((f) => f.frame).join(', ')}, not 0, 1 and then 0 after the seek`);
  const [exchanged, sought] = [frames[1]!, frames[2]!];
  const cold = frameOf(fresh!, 0, 'the cold frame');
  for (const [f, what] of [[cold, 'the cold frame'], [exchanged, 'frame 1, exchanged'], [sought, 'frame 0 sought back']] as const) receiverOf(out, f, what);
  const failures: string[] = [];
  if (exchanged.linear === cold.linear) failures.push(`frame 1, with the illuminances exchanged, draws the cold frame 0's linear target ${cold.linear}, so the seek back proves nothing`);
  if (sought.linear !== cold.linear) failures.push(`frame 0 sought back from frame 1 draws the linear target ${sought.linear}, the cold frame 0 of a fresh process ${cold.linear}`);
  const [soughtNotices, coldNotices] = [budgetNotices(sought, 'frame 0 sought back'), budgetNotices(cold, 'the cold frame')];
  if (coldNotices.length === 0) blocked('the cold frame 0 carries no lights_over_budget notice, where sun_a\'s dropped shadow is due');
  if (soughtNotices.length === 0) blocked('frame 0 sought back from frame 1 carries no lights_over_budget notice, where sun_a\'s dropped shadow is due again');
  if (JSON.stringify(soughtNotices) !== JSON.stringify(coldNotices)) failures.push(`frame 0 sought back reports ${JSON.stringify(soughtNotices)}, the cold frame 0 ${JSON.stringify(coldNotices)}`);
  return failures;
}

describe(`${ID} the receiver agrees with a control where only the expected winner casts`, () => {
  it(`${ID} the two winner-only controls differ in the side of the post, the attenuated channel and the edge width; each competing scene, both item orders at 100 and 400 lx and sun_a first at 400 and 100 lx, agrees with its winner's control in all three`, () => {
    requireMetal();
    none(comparisonFailures(), 'the competing suns against their controls');
  }, 3_600_000);

  it(`${ID} the planted shadow_binds_first_sun keeps the shipped notice but casts sun_a's shadow when sun_a comes first at 100 lx, and fails naming the side of the post`, () => {
    requireMetal();
    failsNaming(comparisonFailures('shadow_binds_first_sun'), [`${lxText(SCENES[0]!.scene)}: the side of the post`], 'the planted shadow_binds_first_sun');
  }, 3_600_000);

  it(`${ID} played from 100 and 400 lx, exchanged at frame 1 and sought back to frame 0, the frame equals a fresh process's cold frame 0 byte for byte and reports the same lights_over_budget notice`, () => {
    requireMetal();
    none(seekFailures(), 'the seek back to the first configuration');
  }, 3_600_000);
});
