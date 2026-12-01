// #1821.92695bab (AC1): "A build of core, motion and media without scene3d seals media@1 and plays a 2D film's looping
// strip through a reverb bus; a planted manifest that requires scene3d is refused at that build's seal, naming scene3d"
//
// The build is `core,test-core-motion-media` (README: Assumed surfaces): the core set's modules (text, look) with the
// motion and media modules added, and nothing else.
// asserts, first test: the build starts (the seal took it); `registry` lists media and motion, not scene3d, and no
// module outside text, look, motion and media; `schedule` names media@1 implemented by the media module. Your shell
// presents the 2D film (an orthographic camera and a text title, its document requiring media ^1, one strip `bed`
// looping a one-second 440 Hz tone for 3 s on the bus `hall`, whose one processor `verb` is a feedback reverb) and it is
// presented with no error issue. `media_mix` renders the film's sound over [0, 5 s): its processors hold `verb` as a
// reverb with a tail, its taps hold `verb`; the third pass of the loop (2.2–2.9 s, past the source's own end) carries at
// least a quarter of the first pass's power (0.2–0.9 s); and the reverb still rings after the strip's span ends
// (above 0.001 over 3.05–3.3 s), which a dry strip never does.
// asserts, second test: the same build started with `--planted media_requires_scene3d` (media's manifest with scene3d
// ^1 a required dependency, everything else as shipped) exits 2 with the seal's refusal, its `modules` naming scene3d;
// started without it, the build answers `registry`.
// Wrong programs: media@1's manifest still requiring scene3d (the build's seal refuses, the first test fails at start);
// a build that holds scene3d or more than the four modules; a strip that plays once and stops (the third pass carries
// only the reverb's decay); a bus that skips its reverb (silence after the span); a seal that ignores the planted
// dependency.
// At the base no feature `test-core-motion-media` exists, so cargo refuses the build and both tests fail at it.

import { describe, expect, it } from 'vitest';
import {
  BUS, DOC, FILM2D, LOOP_SPAN, REGISTRY, SCHEDULE, SLOW, STRIP, TRANSPORT, VERB, film2d, filmSound, interfaceModule, loudest,
  mixCall, mixOf, modulesOf, power, present, presentedErrors, putAsset, run, scenario, show, startupRefusal, toneWav, useBuilds, useDir,
} from './helpers.ts';

const builds = useBuilds([FILM2D]);
const evidence = useDir();
const HELD = ['text', 'look', 'motion', 'media'];
const PLANT = ['--planted', 'media_requires_scene3d'];

describe('#1821.92695bab a build of core, motion and media without scene3d seals media@1 and plays a 2D film through a reverb bus', () => {
  it('#1821.92695bab the build of core, motion and media without scene3d seals media@1, presents a 2D film, and plays its looping strip through its reverb bus', () => {
    const store = evidence();
    const tone = putAsset(store, toneWav());
    const [registry, schedule, shown, mixed] = run(builds.bin(FILM2D), scenario(store, [REGISTRY, SCHEDULE, present(film2d(tone)), mixCall(filmSound(tone), TRANSPORT)]));
    const modules = modulesOf(registry!);
    expect(modules, 'the build seals the media module').toContain('media');
    expect(modules, 'the build seals the motion module').toContain('motion');
    expect(modules, 'the build holds no scene3d').not.toContain('scene3d');
    expect(modules.filter((m) => !HELD.includes(m)), `the build holds core's modules, motion and media only: ${modules.join(', ')}`).toEqual([]);
    expect(interfaceModule(schedule!, 'media@1'), 'media@1 is sealed, implemented by the media module').toBe('media');

    expect(shown!['outcome'], `your shell's 2D film ${DOC} is presented in this build: ${show(shown!)}`).toBe('presented');
    expect(presentedErrors(shown!), 'the 2D film, its looping strip and reverb bus among it, checks with no error').toEqual([]);

    const mix = mixOf(store, mixed!, TRANSPORT, 'the film\'s sound');
    expect(mix.processors[VERB]?.kind, `the bus ${BUS} plays through its processor ${VERB}, a reverb: ${JSON.stringify(mix.processors)}`).toBe('reverb');
    expect(mix.processors[VERB]!.tail, `the reverb ${VERB} declares a tail`).toBeGreaterThan(0);
    expect(mix.taps, `the mix taps the reverb ${VERB}`).toContain(VERB);
    const firstPass = power(mix.pcm, 0.2, 0.9);
    const thirdPass = power(mix.pcm, 2.2, 2.9);
    expect(firstPass, `the strip ${STRIP} is heard on its first pass (0.2–0.9 s)`).toBeGreaterThan(1e-4);
    expect(thirdPass, `the strip ${STRIP} loops its one-second source: its third pass (2.2–2.9 s) carries ${thirdPass} against the first pass's ${firstPass}`).toBeGreaterThanOrEqual(firstPass / 4);
    expect(loudest(mix.pcm, LOOP_SPAN + 0.05, LOOP_SPAN + 0.3), `the reverb still rings after the strip's ${LOOP_SPAN} s span ends (3.05–3.3 s): the strip played through the reverb bus`).toBeGreaterThan(1e-3);
  }, SLOW);

  it('#1821.92695bab a planted media manifest that requires scene3d is refused at the seal of the build of core, motion and media, naming scene3d', () => {
    const bin = builds.bin(FILM2D);
    const r = startupRefusal(bin, PLANT);
    expect(r.modules, `the seal's refusal names scene3d: ${show(r.raw)}`).toContain('scene3d');
    const [registry] = run(bin, scenario(evidence(), [REGISTRY]));
    expect(modulesOf(registry!), 'the same build started without the planted manifest seals media').toContain('media');
  }, SLOW);
});
