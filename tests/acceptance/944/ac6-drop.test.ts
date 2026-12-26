import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { matchFailures } from '../2012/helpers.ts';
import {
  AC, LAB, LINUX_X86, TIMEOUT, ask, bakeCall, bodyId, firstNames, goldenCall, hashesOf, inconclusive, keep, labWorld, mapOf, none, num, obj, prebuild, relative, sceneOf,
  seekCall, show, startAt, statesById, swingOf, turnAbout, useTemp, type JsonObject, type On, type Planted,
} from './helpers.ts';
import { BONES, CHARACTER, DROP_START, JOINED, SKELETON, bindDirection, type V3 } from './rig.ts';

prebuild();
const temp = useTemp();

const RATE = 60;
const STEPS = DROP_START + 3 * RATE;
const SEEK_TO = 90;
const PLACE: V3 = [0, 2, 0];
const LINUX_REPLY = 'DEEP_944_LINUX_GOLDEN_VERIFY';

const dropOn = (store: string): On => ({
  scene: sceneOf({ title: 'A ragdoll dropped from 2 m', sha: keep(store, CHARACTER.glb), at: PLACE, clip: 'neck_turn', span: '4s', world: labWorld({ rate: RATE, gravity: true, floor: true, map: mapOf(SKELETON, () => 'free') }) }),
  evidence: store,
});

function dropFailures(reply: JsonObject | undefined, what: string): string[] {
  const states = statesById(reply!, BONES, STEPS + 1, what);
  const out: string[] = [];
  for (let k = DROP_START; k <= STEPS; k++) {
    for (const j of JOINED) {
      const q = relative(states.get(j.parent!)![k]!.rot, states.get(j.name)![k]!.rot);
      const axis = bindDirection(SKELETON, j.name);
      const [swing, twist] = [swingOf(q, axis), turnAbout(q, axis)];
      if (swing > j.swing + 2) out.push(`joint ${bodyId(j.name)} at step ${k}: swing ${swing.toFixed(2)}°, past its ${j.swing}° cone by more than 2°`);
      if (twist < j.twist[0] - 2 || twist > j.twist[1] + 2) out.push(`joint ${bodyId(j.name)} at step ${k}: twist ${twist.toFixed(2)}°, outside [${j.twist.join('°, ')}°] by more than 2°`);
    }
  }
  for (const bone of BONES) {
    const s = states.get(bone)![STEPS]!;
    const [speed, turn] = [Math.hypot(...s.linear), Math.hypot(...s.angular)];
    if (speed > 0.05 || turn > 5) out.push(`${bodyId(bone)} is not at rest 3 s after the drop: ${speed.toFixed(3)} m/s and ${turn.toFixed(1)}°/s at step ${STEPS}`);
  }
  return out;
}

describe(`${AC[6]} the 15-bone ragdoll dropped from 2 m settles inside its limits, seeks as it plays, and its golden is recorded`, () => {
  it(`${AC[6]} dropped from 2 m onto a plane at 60 Hz, it comes to rest within 3 s with every joint inside its swing and twist limits within 2°`, () => {
    const [baked] = ask([bakeCall(dropOn(temp()), STEPS, DROP_START)]);
    none(dropFailures(baked, 'the drop'), 'the drop settles inside its limits');
  }, TIMEOUT);

  it(`${AC[6]} a seek to step ${SEEK_TO} gives the full-state hash of playing to it`, () => {
    const store = temp();
    const on = dropOn(temp());
    const [baked, sought] = ask([bakeCall(on, STEPS, DROP_START, { store }), seekCall(on, STEPS, DROP_START, store, SEEK_TO)]);
    const played = hashesOf(baked, 'the drop played');
    const seek = hashesOf(sought, `the seek to step ${SEEK_TO}`);
    const from = num(sought!['from'], `the seek to step ${SEEK_TO}: from`);
    expect(seek[SEEK_TO - from], `the seek's hash at step ${SEEK_TO} (restored from step ${from}) is playing's`).toBe(played[SEEK_TO]);
  }, TIMEOUT);

  it(`${AC[6]} its golden is recorded on macOS`, () => {
    if (process.platform !== 'darwin') inconclusive(`the drop's golden is recorded on macOS; this is ${process.platform}`);
    const [recorded] = ask([goldenCall(dropOn(temp()), STEPS, DROP_START, temp())]);
    expect(recorded?.['ok'], `the golden is recorded: ${show(recorded)}`).toBe(true);
    expect(obj(obj(recorded!['golden'], 'the golden')['machine'], 'the golden: machine')['os'], 'the golden is recorded on macOS').toBe('macos');
  }, TIMEOUT);

  it(`${AC[6]} its golden matches on Linux x86_64 in #520's cross-machine golden run on #1090; INCONCLUSIVE (cross-machine) until that run exists`, () => {
    const proof = join(tmpdir(), 'deep-944-proof');
    mkdirSync(proof, { recursive: true });
    const on = dropOn(join(proof, 'evidence'));
    const [recorded] = ask([goldenCall(on, STEPS, DROP_START, temp())]);
    const golden = obj(recorded?.['golden'], `the golden: ${show(recorded)}`);
    writeFileSync(join(proof, 'drop.verify.json'), `${JSON.stringify({ call: 'golden_verify', golden, scene: on.scene, world: LAB, evidence: on.evidence, steps: STEPS, track: [startAt(DROP_START)] })}\n`);
    const file = process.env[LINUX_REPLY];
    if (!file) inconclusive(`(cross-machine) #520's golden run on #1090 has not run the drop on Linux x86_64: ${LINUX_REPLY} names no reply from it to the golden_verify call kept in <tmp>/deep-944-proof/drop.verify.json, beside its evidence store`);
    const reply = JSON.parse(readFileSync(file!, 'utf8')) as JsonObject;
    none(matchFailures(reply, golden, { target: LINUX_X86, arch: 'x86_64', os: 'linux', machines: 'different' }, 'the Linux x86_64 replay'), 'the drop\'s golden matches on Linux x86_64 step for step');
  }, TIMEOUT);

  it(`${AC[6]} a planted recipe that builds neck without its twist limit (ragdoll_neck_untwisted) passes it by more than 2° and fails, naming the joint`, () => {
    const planted: Planted = 'ragdoll_neck_untwisted';
    const [baked] = ask([bakeCall(dropOn(temp()), STEPS, DROP_START)], planted);
    firstNames(dropFailures(baked, planted), `joint ${bodyId('neck')} at step`, planted);
  }, TIMEOUT);
});
