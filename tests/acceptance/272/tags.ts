import { centre, near, type Nav } from '../271/graph.ts';
import { DECK, NEAR_DROP, PIER, SPAWN_BOX } from './level.ts';

export interface Miss { node: number; tagged: boolean; east: number; west: number; text: string }
const nodeName = (g: Nav, i: number): string => `node ${i} ${JSON.stringify(centre(g, i))}`;
const bitOf = (g: Nav, name: string): number => {
  const k = g.tagNames.indexOf(name);
  if (k < 0) throw Error(`the graph's header lists the tags ${JSON.stringify(g.tagNames)}, not ${name}`);
  return 1 << k;
};
const taggedWith = (g: Nav, i: number, name: string): boolean => (g.nodes[i]!.tags & bitOf(g, name)) !== 0;

export const fromEast = (g: Nav, i: number): number => PIER.x[1] - centre(g, i)[0];
export const fromWest = (g: Nav, i: number): number => centre(g, i)[0] - PIER.x[0];
export function pierNodes(g: Nav): number[] {
  return g.nodes.map((_, i) => i).filter((i) => {
    const c = centre(g, i);
    return c[0] > PIER.x[0] && c[0] < PIER.x[1] && c[2] > PIER.z[0] && c[2] < PIER.z[1] && near(c[1], PIER.top);
  });
}
export const nearEastByScan = (g: Nav, i: number): boolean => fromEast(g, i) <= NEAR_DROP;

export function pierMisses(g: Nav, tag: string): Miss[] {
  return pierNodes(g).flatMap((i) => {
    const [want, got] = [nearEastByScan(g, i), taggedWith(g, i, tag)];
    if (want === got) return [];
    return [{ node: i, tagged: got, east: fromEast(g, i), west: fromWest(g, i), text: `${nodeName(g, i)}, ${fromEast(g, i).toFixed(3)} m from the east edge and ${fromWest(g, i).toFixed(3)} m from the west edge, is ${got ? '' : 'not '}tagged ${tag}; the scan says ${want ? '' : 'not '}tagged` }];
  });
}

const inBox = (p: [number, number, number]): boolean => p.every((v, k) => v >= SPAWN_BOX.min[k]! && v <= SPAWN_BOX.max[k]!);
export const onDeck = (g: Nav, i: number): boolean => {
  const c = centre(g, i);
  return c[0] > DECK.x[0] && c[0] < DECK.x[1] && c[2] > DECK.z[0] && c[2] < DECK.z[1] && near(c[1], DECK.top);
};
export const inPatchPlan = (g: Nav, i: number): boolean => {
  const c = centre(g, i);
  return c[0] >= SPAWN_BOX.min[0] && c[0] <= SPAWN_BOX.max[0] && c[2] >= SPAWN_BOX.min[2] && c[2] <= SPAWN_BOX.max[2];
};
export const underDeck = (g: Nav, i: number): boolean => inBox(centre(g, i)) && centre(g, i)[0] > DECK.x[0];

export function patchMisses(g: Nav, tag: string): Miss[] {
  return g.nodes.flatMap((_, i) => {
    const [want, got] = [inBox(centre(g, i)), taggedWith(g, i, tag)];
    if (want === got) return [];
    return [{ node: i, tagged: got, east: NaN, west: NaN, text: `${nodeName(g, i)}${onDeck(g, i) ? ' on the deck' : ''} is ${got ? '' : 'not '}tagged ${tag}; its floor point is ${want ? '' : 'not '}in the box` }];
  });
}
