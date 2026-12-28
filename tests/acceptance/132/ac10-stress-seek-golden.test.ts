import { describe, expect, it } from 'vitest';
import {
  CONTAINER_TIMEOUT, CRITERIA, LINUX_X86, TIMEOUT, ask, bakeCall, breaksOf, doc, firstBreak, goldenCall, hashesOf, matchFailures, none, num, obj, onLinux,
  prebuild, seekCall, shotWallWorld, show, useTemp, verifyCall,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const ID = CRITERIA[10];
const STEPS = 480;
const EVERY = 60;

describe(`${ID} the stress-loaded wall seeks from its checkpoints' bond forces as it plays, and its golden matches on Linux`, () => {
  it(`${ID} a seek 30 steps past the first checkpoint after the first break restores that checkpoint and equals the bake by step hash, which reads the bond forces`, () => {
    const w = doc(shotWallWorld('stress'));
    const store = temp();
    const [baked] = ask([bakeCall(w, STEPS, { store, every: STEPS })]);
    const played = hashesOf(baked, 'the bake');
    const first = firstBreak(breaksOf(baked, 'the bake'), 'the shot wall under stress loading');
    const checkpoint = (Math.floor(first / EVERY) + 1) * EVERY;
    const to = checkpoint + 30;
    expect(to, 'the seek lands inside the run').toBeLessThanOrEqual(STEPS);
    const [sought] = ask([seekCall(w, STEPS, store, to)]);
    expect(num(sought!['from'], 'the seek: from'), `the seek to step ${to} restores the checkpoint at step ${checkpoint}`).toBe(checkpoint);
    const hashes = hashesOf(sought, 'the seek');
    expect(hashes.length, `the seek answers the states ${checkpoint} to ${to}`).toBe(to - checkpoint + 1);
    none(hashes.map((h, i) => [checkpoint + i, h, played[checkpoint + i]] as const).filter(([, a, b]) => a !== b).slice(0, 5)
      .map(([k, a, b]) => `step ${k}: the seek's hash ${a}, the bake's ${b}`), 'the seek equals playing by step hash');
  }, TIMEOUT);

  it(`${ID} its golden recorded on this Mac over ${STEPS} steps matches on Linux x86_64 step for step`, () => {
    const w = doc(shotWallWorld('stress'));
    const [recorded] = ask([goldenCall(w, STEPS, temp())]);
    expect(recorded?.['ok'], `the golden is recorded: ${show(recorded)}`).toBe(true);
    const golden = obj(recorded!['golden'], 'the golden');
    expect(obj(golden['machine'], 'the golden: machine')['os'], 'the golden is recorded on macOS').toBe('macos');
    const [linux] = onLinux([verifyCall(golden, w, STEPS)]);
    none(matchFailures(linux!, golden, { target: LINUX_X86, arch: 'x86_64', os: 'linux', machines: 'different' }, 'the Linux x86_64 replay'), 'the stress-loaded wall\'s golden matches on Linux step for step');
  }, CONTAINER_TIMEOUT);
});
