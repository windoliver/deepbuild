import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, framesOf, marker, matrixAt, none, pathChannel, replies, requireMetal, rigged, said, sceneDoc, timeOf, useBin, useDir, view3d, writeJson, type JsonObject, type Rigged } from './helpers.ts';
import { HAND, MM, SPAN_S, UPPER_DEG_PER_S, forearmWorld } from './reference.ts';

const FPS = 10;
const FRAMES = SPAN_S * FPS;
const FOREARM = 'items/hand#forearm/world';
const CHAIN = ['upper_arm', 'forearm', 'wrist'];

const docOf = (rig: Rigged, name: string, extra: { channels?: JsonObject; drivers?: JsonObject; constraints?: JsonObject; items?: Record<string, JsonObject> }): JsonObject =>
  sceneDoc({ id: `bone-order-527-${name}`, title: `Bones read one by one: ${name}`, rig, fps: FPS, ...extra });

const levelled = (rig: Rigged): JsonObject => docOf(rig, 'levelled', {
  channels: { lift: { ...pathChannel('items/hand#upper_arm/at/rot', [{ t: 0, v: [0, 0, 0] }, { t: SPAN_S, v: [0, 0, UPPER_DEG_PER_S * SPAN_S] }]), blend: 'replace' } },
  drivers: { level: { target: 'items/hand#forearm/at/rot/2', expr: '-a', vars: { a: 'items/hand#upper_arm/world/rot/2' } } },
});
const ownRead = (rig: Rigged): JsonObject => docOf(rig, 'own-read', {
  drivers: { spin: { target: 'items/hand#upper_arm/at/rot/2', expr: 'a + 10', vars: { a: 'items/hand#upper_arm/world/rot/2' } } },
});
const descendantTarget = (rig: Rigged): JsonObject => docOf(rig, 'descendant-target', {
  items: { hint: marker([0.375, 1.75, 0]) },
  constraints: { reach: { owner: 'hand#upper_arm', kind: 'reach2', chain: CHAIN.map((b) => `hand#${b}`), target: 'hand#finger', pole: 'hint' } },
});

describe(AC[8], () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const orderFailures = (planted?: string): string[] => {
    const rig = rigged(dir(), 'hand', HAND, 'an arm whose forearm is levelled by a driver');
    const [r] = replies(gpu(), dir(), [view3d({ doc: writeJson(dir(), 'levelled', levelled(rig)), rig, fps: FPS, from: 0, frames: FRAMES, evaluate: [FOREARM] })], planted);
    const what = `${planted ?? 'the program'}: the driver level on hand#forearm reading hand#upper_arm/world`;
    const frames = framesOf(r!, what);
    if (typeof frames === 'string') return [frames];
    return Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => {
      const got = matrixAt(frames.get(n), FOREARM);
      if (!got) return [`${what}: hand#forearm at ${timeOf(n, FPS)} reads no world matrix`];
      const want = forearmWorld(n / FPS);
      const off = Math.max(...want.map((x, k) => Math.abs(got[k]! - x)));
      return off <= MM ? [] : [`${what}: hand#forearm at ${timeOf(n, FPS)} is ${JSON.stringify(got.map((x) => +x.toFixed(7)))}, not ${JSON.stringify(want.map((x) => +x.toFixed(7)))} as upper_arm's world at that time gives (off by ${off})`];
    });
  };

  it(`${AC[8]} a driver on hand#forearm reading the same item's #upper_arm/world is accepted and, at each of 20 sampled times, sets the forearm from upper_arm's world at that same time within 1e-6; the item-level scheduler twin refuses it and fails`, () => {
    requireMetal();
    none(orderFailures(), 'the forearm\'s driver evaluates after upper_arm');
    failsNaming(orderFailures('bones_scheduled_per_item'), ['hand#forearm'], 'bones_scheduled_per_item');
  }, TIMEOUT);

  it(`${AC[8]} a driver on hand#upper_arm reading its own /world is refused with cycle naming upper_arm, and a reach2 whose target hand#finger descends from its chain is refused with cycle naming the chain`, () => {
    requireMetal();
    const rig = rigged(dir(), 'hand', HAND, 'an arm with a finger past its wrist');
    const docs = [writeJson(dir(), 'own-read', ownRead(rig)), writeJson(dir(), 'descendant-target', descendantTarget(rig))];
    const [own, reach] = replies(gpu(), dir(), docs.map((doc) => view3d({ doc, rig, fps: FPS, from: 0, frames: 1, evaluate: [FOREARM] })), undefined);
    const refusedNaming = (r: JsonObject, names: readonly string[], what: string): string[] => {
      const text = said(r);
      if (r['code'] !== 'cycle') return [`${what} was not refused with cycle: ${text.slice(0, 800)}`];
      return names.filter((n) => !text.includes(n)).map((n) => `${what} was refused with cycle without naming ${n}: ${text.slice(0, 800)}`);
    };
    none([
      ...refusedNaming(own!, ['upper_arm'], 'the driver spin on hand#upper_arm reading hand#upper_arm/world'),
      ...refusedNaming(reach!, CHAIN, 'the reach2 on hand#upper_arm, hand#forearm, hand#wrist targeting hand#finger'),
    ], 'a read of the bone\'s own result or of a descendant\'s is a cycle');
  }, TIMEOUT);
});
