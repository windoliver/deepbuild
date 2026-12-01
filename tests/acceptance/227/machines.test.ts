import { describe, expect, it } from 'vitest';
import {
  AC, NETWORK, NETWORK_AT, PETERSEN, SEED, SPACING, TIMEOUT, X86, corners, docId, evalAt, film, graphBytes, graphItem, networkProvider, none, otherMachine,
  placeProblems, placed, present, presented, provideCall, provided, rowPlaces, rowsIn, run, scenario, stableIds, useFolders, useShow, type Places,
} from './helpers.ts';

const show = useShow();
const folder = useFolders();
const DOC = docId(2);
const SWEEPS = 300;
const item = (k: number): string => `s${String(k).padStart(3, '0')}`;

function hops(): number[][] {
  const ids = stableIds(PETERSEN);
  const next = ids.map((id) => PETERSEN.edges.flatMap((e) => (e.a === id ? [ids.indexOf(e.b)] : e.b === id ? [ids.indexOf(e.a)] : [])));
  const from = (s: number): number[] => {
    const d = ids.map(() => -1);
    d[s] = 0;
    for (const queue = [s]; queue.length;) { const u = queue.shift()!; for (const v of next[u]!) if (d[v]! < 0) { d[v] = d[u]! + 1; queue.push(v); } }
    return d;
  };
  const all = ids.map((_, s) => from(s));
  const longest = Math.max(...all.flat());
  return all.map((row) => row.map((h) => (h < 0 ? longest + 1 : h)));
}
function energy(places: Places, h: number[][]): number {
  const ids = stableIds(PETERSEN);
  const length = Math.max(...PETERSEN.nodes.map((n) => Math.max(n.w, n.h))) + SPACING.node;
  let sum = 0;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const [p, q] = [places[ids[i]!]!, places[ids[j]!]!];
    sum += (Math.hypot(p[0] - q[0], p[1] - q[1]) - length * h[i]![j]!) ** 2 / h[i]![j]! ** 2;
  }
  return sum;
}

describe(`${AC[2]} the force and stress layouts`, () => {
  it(`${AC[2]} a force layout of the Petersen graph with seed 7 gives byte-identical positions on two machines, this Mac's arm64 build and its x86_64 build`, () => {
    const springs = film('The Petersen graph by its springs', [graphItem('f7', PETERSEN, { algo: 'force', seed: SEED }), graphItem('f8', PETERSEN, { algo: 'force', seed: 8 })], { packs: [NETWORK_AT] });
    const checked = (what: string): { f7: Places; f8: Places } => {
      const [shown, frame] = run(show(), scenario(folder(), [present(DOC, springs), evalAt(DOC, 0, ['f7', 'f8'])], { packs: [NETWORK] }));
      presented(shown!, what);
      return { f7: placed(frame!, 'f7', PETERSEN, what), f8: placed(frame!, 'f8', PETERSEN, what) };
    };
    const first = checked('the Petersen graph laid out force with seeds 7 and 8');
    const again = checked('the same document in a second process');
    expect(new Set(Object.values(first.f7).map((b) => `${b[0]} ${b[1]}`)).size, 'force gives each of the 10 nodes a place of its own').toBe(10);
    none(placeProblems(again.f7, corners(first.f7), 0, 'a second process'), 'the same graph and seed give the same places in two processes, bit for bit');
    expect(placeProblems(first.f8, corners(first.f7), 0, 'seed 8').length, 'seed 8 draws other places than seed 7: the places come from the seed').toBeGreaterThan(0);

    const force = networkProvider('force');
    const graph = graphBytes(PETERSEN);
    const here = provided(false, [provideCall(force, graph), provideCall(force, graph), provideCall(force, graph, 8)], 'deep-sandbox on this Mac (arm64)');
    expect(here[1]!.equals(here[0]!), 'two runs on this Mac write the same bytes').toBe(true);
    expect(here[2]!.equals(here[0]!), 'seed 8 writes other bytes than seed 7').toBe(false);
    const rows = rowsIn(here[0]!, 'force on this Mac');
    expect([...rows.x, ...rows.y].every((v) => Number.isFinite(v)), 'every position force writes is finite').toBe(true);
    none(placeProblems(first.f7, corners(rowPlaces(rows, PETERSEN, 'force on this Mac')), 1e-9, 'the document against the provider run on the graph_in bytes'), 'the document draws the places its provider writes from the graph\'s bytes');

    const why = otherMachine();
    if (why) throw Error(`BLOCKED: no second machine to run the force layout on: ${why}; this is not a pass`);
    const there = provided(true, [provideCall(force, graph)], `deep-sandbox built for ${X86}, under Rosetta 2`);
    const differs = [...here[0]!].findIndex((v, k) => v !== there[0]![k]);
    expect([there[0]!.length, differs], `the x86_64 build writes the ${here[0]!.length} bytes the arm64 build writes; the first byte that differs is at ${differs}`).toEqual([here[0]!.length, -1]);
  }, TIMEOUT);

  it(`${AC[2]} a stress layout's energy never rises between iterations: the Petersen graph after 0, 1, 2, … 300 sweeps`, () => {
    const counts = Array.from({ length: SWEEPS + 1 }, (_, k) => k);
    const sweeps = film('The Petersen graph by stress, sweep by sweep', [
      graphItem('ring', PETERSEN, { algo: 'circular', seed: SEED }), graphItem('whole', PETERSEN, { algo: 'stress', seed: SEED }),
      ...counts.map((k) => graphItem(item(k), PETERSEN, { algo: { stress: { iterations: k } }, seed: SEED })),
    ], { packs: [NETWORK_AT] });
    const [shown, frame] = run(show(), scenario(folder(), [present(DOC, sweeps), evalAt(DOC, 0, ['ring', 'whole', ...counts.map(item)])], { packs: [NETWORK] }));
    presented(shown!, 'the Petersen graph laid out stress at each iteration count');
    const at = counts.map((k) => placed(frame!, item(k), PETERSEN, `stress with ${k} iterations`));
    none(placeProblems(at[0]!, corners(placed(frame!, 'ring', PETERSEN, 'circular')), 1e-9, 'stress with no sweep'), 'stress starts from circular\'s places');
    none(placeProblems(placed(frame!, 'whole', PETERSEN, 'stress at its default'), corners(at[SWEEPS]!), 0, 'stress with no fields'), 'stress takes 300 iterations by default');
    const h = hops();
    const energies = at.map((places) => energy(places, h));
    none(counts.slice(1).filter((k) => !(energies[k]! <= energies[k - 1]! * (1 + 1e-9))).map((k) => `after sweep ${k} the energy is ${energies[k]}, up from ${energies[k - 1]}`),
      'the energy, the sum over pairs of (distance − L × hops)² ÷ hops², never rises from one iteration to the next');
    expect(energies[SWEEPS]! < energies[0]! / 2, `300 sweeps lower the energy: ${energies[0]} at the start, ${energies[SWEEPS]} at the end`).toBe(true);
  }, TIMEOUT);
});
