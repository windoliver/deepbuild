import { describe, expect, it } from 'vitest';
import { TIMEOUT, admitted, checkCall, logicBin, onHost, prebuild, refusedOf, sha256, show, type JsonObject } from '../190/helpers.ts';
import { interfaceRuns } from '../416/interfaces/helpers.ts';
import { strip } from './graphs.ts';
import { AC, INSIDE, INTERFACE, NAV, libPack, navlib, offsets, piece, type Assets, type NavLib } from './helpers.ts';
import { clampProgram, clampWrites, withCustomSection } from './programs.ts';

prebuild(() => { logicBin(); });

function navPackCheck(n: NavLib, planted: string[], plants: Record<string, string>): JsonObject {
  const entry = { ...n.entry, planted, plants };
  const pack = { ...n.pack, name: 'navlib_check', origin: 'installed', interfaces: { ...(n.pack['interfaces'] as JsonObject), [NAV]: entry } };
  const [reply] = onHost([{ call: 'pack_check', pack, assets: n.assets }]);
  return reply!;
}

describe(`${AC[5]} nav.lib@1's planted libraries fail its fixtures or the pack is refused, and a swap relinks and reruns exactly its fixtures`, () => {
  it(`${AC[5]} navlib's pack check passes: each of nav.lib@1's planted libraries fails one of its fixtures`, () => {
    const n = navlib();
    const reply = navPackCheck(n, n.planted, n.plants);
    expect(reply['ok'], `pack_check admits navlib with its eight planted libraries: ${show(reply)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[5]} a pack whose planted library for nav.lib@1 passes every fixture is refused, naming the interface`, () => {
    const n = navlib();
    const r = refusedOf(navPackCheck(n, [n.ref.asset], { nav_astar_planted: n.ref.asset }), 'pack_check with nav.astar as nav.lib@1\'s planted library');
    expect(JSON.stringify(r.refusals), `the refusal names ${NAV}`).toContain(NAV);
  }, TIMEOUT);

  it(`${AC[5]} a piece that swaps nav.astar for another nav.lib@1 library links again and reruns exactly nav.lib@1's fixtures`, () => {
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
    expect(ra.libraries.map((l) => [l.name, l.hash]), 'the piece links nav_copy@1 in place of nav.astar').toEqual([[copy.name, copy.asset]]);
    expect(ra.linked?.sha256, 'the program is linked again: its merged module differs').not.toBe(rb.linked?.sha256);
    const runs = interfaceRuns(ca!, 'walker', copy.name);
    expect(Object.keys(runs), 'the interfaces whose fixtures ran are exactly nav.lib@1').toEqual([NAV]);
    expect(runs[NAV]!.map((r) => [r.fixture, r.ran, r.verdict]).sort(), 'every one of nav.lib@1\'s fixtures ran again on nav_copy@1 and passed').toEqual(n.fixtures.map((f) => [f, true, 'PASS']).sort());
  }, TIMEOUT);
});
