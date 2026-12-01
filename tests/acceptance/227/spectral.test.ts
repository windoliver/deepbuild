import { describe, expect, it } from 'vitest';
import {
  AC, NETWORK, NETWORK_AT, PATH, PETERSEN, SEED, SPACING, TIMEOUT, corners, docId, evalAt, film, graphBytes, graphItem, networkProvider, none, placeProblems,
  placed, present, presented, provideCall, provided, rowPlaces, rowsIn, run, scenario, stableIds, useFolders, useShow, type Graph, type Point,
} from './helpers.ts';

const show = useShow();
const folder = useFolders();
const DOC = docId(3);
const GRAPHS: [string, string, Graph][] = [['petersen', 'the Petersen graph, whose two axes share one eigenvalue', PETERSEN], ['path', 'a path of four nodes, whose eigenvalues differ', PATH]];

function scaled(v: number[]): number[] {
  const most = Math.max(...v.map((e) => Math.abs(e)));
  const first = v.find((e) => Math.abs(e) > 1e-9 * most)!;
  const to = ((40 + SPACING.node) * Math.sqrt(v.length)) / 2 / most;
  return v.map((e) => e * to * Math.sign(first));
}
function petersenAxes(): [number[], number[]] {
  const ids = stableIds(PETERSEN);
  const joined = (i: number, j: number): boolean => PETERSEN.edges.some((e) => (e.a === ids[i] && e.b === ids[j]) || (e.a === ids[j] && e.b === ids[i]));
  const laplacian = ids.map((_, i) => ids.map((__, j) => (i === j ? 3 : joined(i, j) ? -1 : 0)));
  const times = (p: number[][], q: number[][]): number[][] => p.map((row) => q[0]!.map((_, j) => row.reduce((s, v, k) => s + v * q[k]![j]!, 0)));
  const projector = times(laplacian, laplacian.map((row, i) => row.map((v, j) => v - (i === j ? 5 : 0)))).map((row) => row.map((v) => v / -6));
  const dot = (p: number[], q: number[]): number => p.reduce((s, v, k) => s + v * q[k]!, 0);
  const x = projector.map((row) => row[0]!);
  const second = projector.map((row) => row[1]!);
  return [scaled(x), scaled(second.map((v, k) => v - (dot(second, x) / dot(x, x)) * x[k]!))];
}
const pathAxes = (): [number[], number[]] => [1, 2].map((k) => scaled([0, 1, 2, 3].map((i) => Math.cos((Math.PI * k * (i + 0.5)) / 4)))) as [number[], number[]];
function expected(g: Graph, [xs, ys]: [number[], number[]]): Record<string, Point> {
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return Object.fromEntries(stableIds(g).map((id, k) => [id, [xs[k]! - left, ys[k]! - top] as Point]));
}

describe(`${AC[3]} the spectral layout`, () => {
  it(`${AC[3]} a spectral layout gives the same positions when the eigensolver returns its vectors in reverse order, negated: spectral_reversed writes spectral's bytes`, () => {
    const [plain, reversed] = [networkProvider('spectral'), networkProvider('spectral_reversed')];
    expect(reversed.sha, 'spectral_reversed is another program than spectral').not.toBe(plain.sha);
    const out = provided(false, GRAPHS.flatMap(([, , g]) => [provideCall(plain, graphBytes(g)), provideCall(reversed, graphBytes(g))]), 'deep-sandbox on this Mac');
    GRAPHS.forEach(([, name, g], k) => {
      const rows = rowsIn(out[2 * k]!, `spectral on ${name}`);
      expect(rows.node.length, `spectral writes one row per node of ${name}`).toBe(g.nodes.length);
      expect([...rows.x, ...rows.y].every((v) => Number.isFinite(v)), `every position spectral writes for ${name} is finite`).toBe(true);
      expect(out[2 * k + 1]!.equals(out[2 * k]!), `${name}: with its eigensolver's vectors returned last first and negated, spectral writes the same bytes`).toBe(true);
    });
  }, TIMEOUT);

  it(`${AC[3]} a spectral layout fixes its axes by node order: each graph stands where its Laplacian's two lowest directions put it, whatever basis a solver returns`, () => {
    const laid = film('Two graphs by their spectra', GRAPHS.map(([id, , g]) => graphItem(id, g, { algo: 'spectral', seed: SEED })), { packs: [NETWORK_AT] });
    const [shown, frame] = run(show(), scenario(folder(), [present(DOC, laid), evalAt(DOC, 0, GRAPHS.map(([id]) => id))], { packs: [NETWORK] }));
    presented(shown!, 'the two graphs laid out spectral');
    const plain = networkProvider('spectral');
    const out = provided(false, GRAPHS.map(([, , g]) => provideCall(plain, graphBytes(g))), 'deep-sandbox on this Mac');
    GRAPHS.forEach(([id, name, g], k) => {
      const places = placed(frame!, id, g, `spectral on ${name}`);
      none(placeProblems(places, expected(g, id === 'path' ? pathAxes() : petersenAxes()), 1e-6, name),
        `${name}: x and y are the lowest directions, the first node's unit vector projected first, each scaled to L√n / 2 with its first non-zero entry positive`);
      none(placeProblems(places, corners(rowPlaces(rowsIn(out[k]!, `spectral on ${name}`), g, `spectral on ${name}`)), 1e-9, `${name}, the document against the provider run on the graph_in bytes`),
        'the document draws the places its provider writes from the graph\'s bytes');
    });
  }, TIMEOUT);
});
