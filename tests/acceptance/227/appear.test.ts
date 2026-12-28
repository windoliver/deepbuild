import { describe, expect, it } from 'vitest';
import {
  AC, GROWTH, PETERSEN, SEED, TIMEOUT, appearOf, brief, centre, corners, fl, graphGeometry, isObject, keyed, levels, lines, memoryOf, none, placeProblems, routeProblems,
  useBins, viewDoc, type JsonObject, type Places,
} from './helpers.ts';

const render = useBins(['deep-canvas-render']);
const PLACES = levels(260, 170);
const entersAt = (j: number): number => 0.5 * j;
const later = GROWTH.slice(1);

const growing = (): JsonObject => viewDoc('growth', 'A graph that grows node by node', [520, 340], PETERSEN,
  { layout: { algo: 'pinned', seed: SEED }, memory: memoryOf(PLACES), route: { mode: 'straight' } },
  {
    columns: Object.fromEntries(later.map((id) => [id, { appear: 0 }])),
    channels: Object.fromEntries(later.map((id, k) => [`enter_${id}`, keyed(appearOf(PETERSEN, id), [[0, 0, 'hold'], [entersAt(k + 1), 0, 'linear'], [entersAt(k + 1) + 0.25, 1, 'hold']])])),
    span: 6,
  });

describe(`${AC[5]} a node and its edges enter and leave by appear`, () => {
  it(`${AC[5]} a node whose appear channel is 0 hides with its edges and isn't picked, while the nodes that have entered draw where they were and are picked`, () => {
    const document = growing();
    const frames = [...later.map((_, k) => ({ t: fl(entersAt(k + 1) - 0.05), shown: GROWTH.slice(0, k + 1) as readonly string[] })), { t: fl(5.5), shown: GROWTH as readonly string[] }];
    const picks = PETERSEN.nodes.map((n) => ({ id: n.id, at: centre(PLACES[n.id]!, n) }));
    const answers = lines(render('deep-canvas-render'), ['geometry'], frames.flatMap((f) => [
      { doc: document, look: 'clean', item: 'g', t: f.t }, ...picks.map((p) => ({ doc: document, look: 'clean', item: 'g', t: f.t, pick: p.at })),
    ]));
    const problems: string[] = [];
    frames.forEach((f, k) => {
      const what = `with ${f.shown.length} of 10 nodes entered`;
      const at = k * (picks.length + 1);
      expect(answers[at]!['ok'], `${what}: the view draws the growing graph: ${brief(answers[at], 800)}`).toBe(true);
      const drawn = graphGeometry(answers[at]!);
      const hidden = PETERSEN.nodes.map((n) => n.id).filter((id) => !f.shown.includes(id));
      for (const id of hidden) if (id in drawn.nodes) problems.push(`${what}: ${id}, whose appear is 0, is drawn`);
      const entered: Places = Object.fromEntries(f.shown.map((id) => [id, PLACES[id]!]));
      problems.push(...placeProblems(drawn.nodes, corners(entered), 1e-9, what));
      problems.push(...routeProblems(drawn.nodes, drawn.routes, PETERSEN, PETERSEN.edges.filter((e) => f.shown.includes(e.a) && f.shown.includes(e.b)), 2, what));
      picks.forEach((p, i) => {
        const graph = answers[at + 1 + i]!['graph'];
        const picked = isObject(graph) && 'picked' in graph ? graph['picked'] : undefined;
        const want = f.shown.includes(p.id) ? p.id : null;
        if (picked !== want) problems.push(`${what}: a pick at ${p.id}'s place answers ${brief(picked ?? 'no picked field', 80)}, not ${brief(want)}`);
      });
    });
    none(problems, 'a node at appear 0 is neither drawn nor picked, nor is an edge it ends; an entered node keeps its place and answers a pick');
  }, TIMEOUT);
});
