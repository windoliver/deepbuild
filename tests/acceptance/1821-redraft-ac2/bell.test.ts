// #1821.ced841a8 (criterion 2): "In a build with scene3d, media's kit still passes its bell fixture."
//
// asserts, in deep-show's `full` build: the sealed set holds scene3d and media; the manifest lists exactly one fixture of
// the media module named bell (`parity/media/bell.<profile>`), a document with an emitter; the kit over the media
// module runs that fixture, its `fixtures` part holding at least one case on it, and every case on it, in any part,
// is PASS, with no failure naming it.
// Wrong program (twins.json: `bell-never-registered`): the media module never registers its bell fixture, in any build.
// The manifest then lists no media bell and the test fails at "the manifest lists media's bell fixture".
// At the base the shipped media module registers the bell (crates/deep-canvas-media/src/module.rs:121), so this guard
// is expected to pass there (README: On the base).

import { describe, expect, it } from 'vitest';
import { SLOW, arr, isObject, kitCall, kitModule, obj, run, scenario, show, strs, useDir, useFullBuild } from './helpers.ts';

const MEDIA = 'media';
const SCENE3D = 'scene3d';
const BELL = /^parity\/media\/bell\.[a-z0-9_-]+$/;
const bin = useFullBuild();
const evidence = useDir();

describe("#1821.ced841a8 in a build with scene3d, media's kit still passes its bell fixture", () => {
  it("#1821.ced841a8 the full build seals scene3d and media, lists media's bell fixture, and the kit over media runs it with every case on it PASS", () => {
    const [registry, manifest, kit] = run(bin(), scenario(evidence(), [{ call: 'registry' }, { call: 'manifest' }, kitCall([MEDIA])]));

    expect(registry!['build_set'], `the build is the full set: ${show(registry!['build_set'])}`).toBe('full');
    const modules = strs(registry!['modules'], 'registry: modules');
    expect([SCENE3D, MEDIA].filter((m) => !modules.includes(m)), `the full build's sealed set holds scene3d and media: ${show(modules)}`).toEqual([]);

    const fixtures = arr(manifest!['fixtures'], 'manifest: fixtures').map((f, i) => obj(f, `manifest: fixtures[${i}]`));
    const media = fixtures.filter((f) => f['module'] === MEDIA);
    const bells = media.filter((f) => typeof f['name'] === 'string' && BELL.test(f['name']));
    expect(bells.map((f) => f['name']), `the manifest lists media's bell fixture (parity/media/bell.<profile>); media's fixtures are ${show(media.map((f) => f['name']))}`).toHaveLength(1);
    const bell = String(bells[0]!['name']);
    const emitters = obj(bells[0]!['document'], `${bell}: document`)['emitters'];
    expect(isObject(emitters) && Object.keys(emitters).length > 0, `${bell}'s document holds an emitter: ${show(emitters)}`).toBe(true);

    const m = kitModule(kit!, MEDIA);
    const onBell = m.parts.flatMap((p) => p.cases).filter((c) => c.fixture === bell);
    expect(m.parts.find((p) => p.part === 'fixtures')?.cases.filter((c) => c.fixture === bell).map((c) => c.case) ?? [], `the kit's fixtures part runs ${bell}; the parts it ran on media are ${show(m.parts.map((p) => p.part))}`).not.toEqual([]);
    expect(onBell.filter((c) => c.verdict !== 'PASS').map((c) => ({ part: c.part, case: c.case, verdict: c.verdict, failure: c.raw['failure'] ?? null })), `every kit case on ${bell} passes`).toEqual([]);
    const named = [...m.failures, ...m.parts.flatMap((p) => p.failures)].filter((f) => JSON.stringify(f).includes(bell));
    expect(named, `the kit raises no failure naming ${bell}`).toEqual([]);
  }, SLOW);
});
