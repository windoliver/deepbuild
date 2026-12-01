// #1821.ced841a8 (AC2): "In a build with scene3d, media's kit still passes its bell fixture"
//
// The build is the shipped `full` set, scene3d in it.
// asserts: `registry` lists scene3d and media; the `manifest` call lists a media fixture named `bell` whose document
// places a voice on an item (a non-empty `emitters` map); the kit over the media module passes, every part it runs
// passing; at least one of its cases runs on `bell`, the `fixtures` part among them, and every case on `bell` passes.
// Wrong programs: a media module that never registers the bell (the fixture missing in every build, twin
// `media-without-bell`, twins/README.md); a bell registered without its emitter; a kit that fails or skips the bell.
// At the base the media module registers `bell` in every build that holds it, so this test is expected to pass there:
// it guards what the change must keep. Its wrong program is the twin.

import { describe, expect, it } from 'vitest';
import { FULL, MANIFEST, REGISTRY, SLOW, fixturesOf, isObject, kitCall, kitModule, modulesOf, onFixture, run, scenario, show, useBuilds, useDir } from './helpers.ts';

const builds = useBuilds([FULL]);
const evidence = useDir();
const MEDIA = 'media';
const BELL = 'bell';

describe('#1821.ced841a8 in a build with scene3d, media\'s kit still passes its bell fixture', () => {
  it('#1821.ced841a8 in the full build, scene3d in it, media registers its bell fixture with an emitter and the kit over media passes, every case on the bell passing', () => {
    const [registry, manifest, kit] = run(builds.bin(FULL), scenario(evidence(), [REGISTRY, MANIFEST, kitCall([MEDIA])]));
    const modules = modulesOf(registry!);
    expect(modules, 'the build holds scene3d').toContain('scene3d');
    expect(modules, 'the build holds media').toContain(MEDIA);

    const fixtures = fixturesOf(manifest!, MEDIA);
    const bell = fixtures.find((f) => f['name'] === BELL);
    expect(bell, `media registers its bell fixture in a build with scene3d; its fixtures are ${fixtures.map((f) => String(f['name'])).join(', ')}`).toBeDefined();
    const doc = isObject(bell!['document']) ? bell!['document'] : {};
    const emitters = isObject(doc['emitters']) ? Object.keys(doc['emitters']) : [];
    expect(emitters.length, `the bell's document places a voice on an item: ${show(doc['emitters'])}`).toBeGreaterThan(0);

    const m = kitModule(kit!, MEDIA);
    for (const p of m.parts) expect(p.verdict, `media's kit part ${p.part} passes: ${show(p.failures)}`).toBe('PASS');
    expect(m.verdict, `media's kit passes: ${show(m.failures)}`).toBe('PASS');
    const onBell = m.parts.flatMap((p) => p.cases.filter((c) => onFixture(c, BELL)).map((c) => ({ part: p.part, c })));
    expect(onBell.length, 'the kit runs cases on the bell fixture').toBeGreaterThan(0);
    expect(onBell.some((x) => x.part === 'fixtures'), `the kit's fixtures part runs the bell; it ran it in ${[...new Set(onBell.map((x) => x.part))].join(', ')}`).toBe(true);
    expect(onBell.filter((x) => x.c.verdict !== 'PASS').map((x) => `${x.part} ${x.c.case}: ${x.c.verdict} ${show(x.c.raw['failure'], 400)}`), 'every case on the bell passes').toEqual([]);
  }, SLOW);
});
