import { describe, expect, it } from 'vitest';
import { TIMEOUT, admitted, checkCall, logicBin, onHost, prebuild, sha256 } from '../190/helpers.ts';
import { interfaceRuns } from '../416/interfaces/helpers.ts';
import { strip } from '../925/graphs.ts';
import { AC, INSIDE, INTERFACE, NAV, libPack, navlib, offsets, piece, type Assets } from '../925/helpers.ts';
import { clampProgram, clampWrites, withCustomSection } from '../925/programs.ts';

prebuild(() => { logicBin(); });

describe(`${AC[5]} swapping nav.astar for another nav.lib@1 library links the piece again and reruns exactly nav.lib@1's fixtures`, () => {
  it(`${AC[5]} a piece that swaps nav.astar for another nav.lib@1 library links again against it and reruns exactly nav.lib@1's fixtures on it`, () => {
    const g = strip(false);
    const writes = clampWrites(1);
    const program = clampProgram('swap', INTERFACE, [INSIDE], offsets(writes));
    const n = navlib();
    const copyBytes = withCustomSection(n.program(n.ref.asset).bytes, 'deep925.copy');
    const copy = { name: 'nav_copy@1', asset: sha256(copyBytes) };
    const carried: Assets = { ...n.assets, [copy.asset]: copyBytes.toString('base64') };
    const { pack, assets } = libPack('navcopy', copy.name, copy.asset, carried, true);
    const before = piece({ walker: { program, writes, links: [n.ref], assets: [g.bytes] } }, [pack], assets);
    const after = piece({ walker: { program, writes, links: [copy], assets: [g.bytes] } }, [pack], assets);
    const [cb, ca] = onHost([checkCall(before), checkCall(after)]);
    const rb = admitted(cb!, 'check linking nav.astar')['walker']!, ra = admitted(ca!, 'check linking nav_copy@1')['walker']!;
    expect([rb.libraries.map((l) => [l.name, l.hash]), ra.libraries.map((l) => [l.name, l.hash])], 'the piece links nav.astar, then nav_copy@1 by its own hash in its place')
      .toEqual([[[n.ref.name, n.ref.asset]], [[copy.name, copy.asset]]]);
    expect([ra.linked !== null && ra.linked.size > 0, ra.link_ns > 0], 'the check links the program again against nav_copy@1: its receipt carries the merged module and the time the link took').toEqual([true, true]);
    const runs = interfaceRuns(ca!, 'walker', copy.name);
    expect(Object.keys(runs), 'the interfaces whose fixtures ran on nav_copy@1 are exactly nav.lib@1').toEqual([NAV]);
    expect(runs[NAV]!.map((r) => [r.fixture, r.ran, r.verdict]).sort(), 'every one of nav.lib@1\'s fixtures ran again on nav_copy@1 and passed').toEqual(n.fixtures.map((f) => [f, true, 'PASS']).sort());
  }, TIMEOUT);
});
