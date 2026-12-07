import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, hexNamed, passedWrong, physics, prebuild, reachCall, refusedNaming } from './helpers.ts';
import { navHub, runJob } from './hub.ts';
import { GOALS, START, gridParams, level, movedWall } from './level.ts';

prebuild();

describe(`${AC[5]} the graph is the static shapes': a moved wall makes it stale and changes the key, a moved dynamic box changes neither, and a rerun is a cache hit`, () => {
  it(`${AC[5]} through deep_job: the rerun hits with the same bytes, the moved crate keeps the key and the graph, and the moved wall changes the key and makes nav.reach refuse the old graph, naming both hashes`, async () => {
    const h = await navHub();
    const first = await runJob(h, gridParams(), level());
    const again = await runJob(h, gridParams(), level());
    expect([again.cache, again.key, again.sha], 'a rerun with the same inputs is a cache hit with the same key and bytes').toEqual(['hit', first.key, first.sha]);
    expect(again.graph.bytes.equals(first.graph.bytes), 'the rerun\'s bytes are the first run\'s').toBe(true);

    const crated = level({ crate: [2.55, 0.25, 10.55] });
    const moved = await runJob(h, gridParams(), crated);
    expect([moved.key, moved.sha], 'moving the dynamic crate changes neither the job\'s key nor the graph').toEqual([first.key, first.sha]);

    const shifted = movedWall();
    const walled = await runJob(h, gridParams(), shifted);
    expect(walled.key, 'moving the west wall changes the job\'s key').not.toBe(first.key);
    expect(walled.graph.source, 'and the graph\'s source').not.toBe(first.graph.source);

    const [stale, kept] = physics([
      reachCall({ world: shifted, graph: first.graph, starts: [START], goals: GOALS.map((x) => x.at) }),
      reachCall({ world: crated, graph: first.graph, starts: [START], goals: GOALS.map((x) => x.at) }),
    ]);
    expect(refusedNaming(stale!, [hexNamed(first.graph.source), hexNamed(walled.graph.source)], 'the old graph on the level with the wall moved'), 'nav.reach refuses the old graph as stale, naming its source and the world\'s static shapes now').toEqual([]);
    expect(String(stale!['code'] ?? JSON.stringify(stale!['failures'])), 'the refusal is for a stale graph').toMatch(/stale/);
    expect(passedWrong(kept!, 'the graph on the level with the crate moved'), 'the graph still passes with the dynamic crate moved').toEqual([]);
  }, TIMEOUT);
});
