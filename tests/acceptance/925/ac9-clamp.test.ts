import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, show, type JsonObject, type Program } from '../190/helpers.ts';
import { STRIP, strip, type V3 } from './graphs.ts';
import { AC, INSIDE, INTERFACE, PLANTS, at, bakeOne, claimRefusal, navlib, nums, offsets, piece, plantedLink, type Assets, type Link } from './helpers.ts';
import { clampProgram, clampWrites, type Move2 } from './programs.ts';

prebuild(() => { logicBin(); });

const OUTSIDE: Move2 = { from: [0.6, 0, 5.0], to: [2.2, 0, 6.0] };
const EDGE: V3 = [1.2, 0, 5.375];
const ACROSS: Move2 = { from: [0.6, 0, 5.0], to: [0.6, 0, 8.0] };
const ROW_EDGE: V3 = [0.6, 0, STRIP.row * STRIP.cell];

function clamped(program: Program, calls: Move2[], withRow: boolean, link: Link, packs: JsonObject[], carried: Assets): V3[] {
  const b = bakeOne(piece({ clamp: { program, writes: clampWrites(calls.length), links: [link], assets: [strip(withRow).bytes] } }, packs, carried), 1, `clamp on the strip ${withRow ? 'with' : 'without'} the row`);
  const out = nums(at(b, 'clamp', 0)['out']);
  return calls.map((_, i) => [out[3 * i]!, out[3 * i + 1]!, out[3 * i + 2]!]);
}
const bits = (p: readonly number[]): string => p.map((x) => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return b.toString('hex'); }).join(' ');
const within = (a: V3, b: V3, tol: number): boolean => a.every((x, i) => Math.abs(x - b[i]!) <= tol);

describe(`${AC[9]} clamp stops a straight move at the edge of the walkable nodes, and a clamp that tests only the end point fails`, () => {
  it(`${AC[9]} on a hand-written grid graph of 0.2 m cells, 6 wide and 50 long, clamp on a move from the middle line to 1 m outside a long edge returns where the move meets that edge within 1e-6 m, and on a move that stays inside returns to bit for bit`, () => {
    const program = clampProgram('strip', INTERFACE, [OUTSIDE, INSIDE], offsets(clampWrites(2)));
    const n = navlib();
    const [edge, inside] = clamped(program, [OUTSIDE, INSIDE], false, n.ref, [], n.assets);
    expect(within(edge!, EDGE, 1e-6), `the move to ${show(OUTSIDE.to)} stops at ${show(EDGE)}: ${show(edge!)}`).toBe(true);
    expect(bits(inside!), `the move that stays inside returns ${show(INSIDE.to)} bit for bit: ${show(inside!)}`).toBe(bits(INSIDE.to));
  }, TIMEOUT);

  it(`${AC[9]} with one unwalkable row 0.2 m wide across the graph, a move from one side to the other returns the point at the near edge of the row`, () => {
    const program = clampProgram('row', INTERFACE, [ACROSS], offsets(clampWrites(1)));
    const n = navlib();
    const [got] = clamped(program, [ACROSS], true, n.ref, [], n.assets);
    expect(within(got!, ROW_EDGE, 1e-6), `the move across the row stops at its near edge ${show(ROW_EDGE)}: ${show(got!)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[9]} a planted clamp that tests only the end point returns to beyond the row and fails, naming the call`, () => {
    const program = clampProgram('row', `lib:${PLANTS.clamp}`, [ACROSS], offsets(clampWrites(1)));
    const n = navlib();
    const planted = plantedLink(n, 'clamp');
    const [got] = clamped(program, [ACROSS], true, planted.link, [planted.pack], planted.assets);
    expect(bits(got!), `the planted clamp returns ${show(ACROSS.to)}, beyond the row: ${show(got!)}`).toBe(bits(ACROSS.to));
    const named = claimRefusal(n, 'clamp');
    expect(Number.isInteger(named['call']), `the refusal names the call: ${show(named)}`).toBe(true);
  }, TIMEOUT);
});
