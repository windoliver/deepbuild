import { describe, expect, it } from 'vitest';
import {
  AC, MIX_AT, NETWORK, NETWORK_AT, PETERSEN, SEED, TIMEOUT, brief, circleProblems, corners, docId, evalAt, film, fl, graphGeometry, graphItem, keyed, levels, lines,
  memoryOf, mixed, none, pinned, placeProblems, placed, present, presented, routeProblems, run, scenario, spunOut, useBins, useFolders, useShow, viewDoc,
  type JsonObject, type Places,
} from './helpers.ts';

const show = useShow();
const render = useBins(['deep-canvas-render']);
const folder = useFolders();
const DOC = docId(4);
const CIRCULAR: JsonObject = { algo: 'circular', seed: SEED };
const FRAMES = 120;

describe(`${AC[4]} a mix glides every node from one layout to another`, () => {
  it(`${AC[4]} at mix 0.5 between a pinned layout A and a circular layout B, each node is at the midpoint within 1e-9, and at 0.25 a quarter of the way`, () => {
    const a = levels(240, 160);
    const mixes: [string, number][] = [['m0', 0], ['m25', 0.25], ['m50', 0.5], ['m100', 1]];
    const mixing = film('The Petersen graph between two layouts', [
      graphItem('b', PETERSEN, CIRCULAR),
      ...mixes.map(([id, at]) => graphItem(id, PETERSEN, { mix: { from: 'a', to: 'b', at } }, { layouts: { a: pinned(memoryOf(a)), b: CIRCULAR } })),
    ], { packs: [NETWORK_AT] });
    const [shown, frame] = run(show(), scenario(folder(), [present(DOC, mixing), evalAt(DOC, 0, ['b', ...mixes.map(([id]) => id)])], { packs: [NETWORK] }));
    presented(shown!, 'the Petersen graph mixing a pinned layout and a circular one');
    const b = placed(frame!, 'b', PETERSEN, 'layout B, circular');
    none(circleProblems(b, PETERSEN, 24), 'layout B is circular: node k of 10 at 36k° on one circle');
    const at = Object.fromEntries(mixes.map(([id]) => [id, placed(frame!, id, PETERSEN, `the mix ${id}`)])) as Record<string, Places>;
    none(placeProblems(at['m50']!, mixed(a, b, 0.5), 1e-9, 'at mix 0.5'), 'each node stands at the midpoint of its places in A and in B');
    none(placeProblems(at['m25']!, mixed(a, b, 0.25), 1e-9, 'at mix 0.25'), 'each node stands at from + (to − from) × at: the mix doesn\'t ease');
    none(placeProblems(at['m0']!, corners(a), 0, 'at mix 0'), 'at 0 the mix is layout A\'s places');
    none(placeProblems(at['m100']!, corners(b), 0, 'at mix 1'), 'at 1 the mix is layout B\'s places');
  }, TIMEOUT);

  it(`${AC[4]} every edge ends on its nodes within 0.5 px at every frame of the glide, routed straight and routed as splines`, () => {
    const [shown, frame] = run(show(), scenario(folder(), [present(DOC, film('The Petersen graph on a ring', [graphItem('b', PETERSEN, CIRCULAR)], { packs: [NETWORK_AT] })), evalAt(DOC, 0, ['b'])], { packs: [NETWORK] }));
    presented(shown!, 'the Petersen graph laid out circular');
    const b = placed(frame!, 'b', PETERSEN, 'layout B, the places circular wrote at the document\'s check');
    const a = spunOut(b, PETERSEN);
    const glide = (route: JsonObject): JsonObject => viewDoc('glide', 'A glide from a pinned layout to a ring', [640, 480], PETERSEN,
      { layouts: { a: pinned(memoryOf(a)), b: pinned(memoryOf(b)) }, layout: { mix: { from: 'a', to: 'b', at: 0 } }, ...route },
      { channels: { glide: keyed(MIX_AT, [[0, 0, 'linear'], [2, 1, 'linear']]) }, span: 2 });
    const modes: [string, JsonObject, number][] = [['straight', {}, 2], ['spline', { route: { mode: 'spline' } }, 17]];
    const problems: string[] = [];
    for (const [mode, route, points] of modes) {
      const document = glide(route);
      const answers = lines(render('deep-canvas-render'), ['geometry'], Array.from({ length: FRAMES + 1 }, (_, k) => ({ doc: document, look: 'clean', item: 'g', t: fl(k / 60) })));
      answers.forEach((answer, k) => {
        const what = `${mode}, frame ${k} of ${FRAMES}`;
        expect(answer['ok'], `${what}: the view draws the mixing graph: ${brief(answer, 800)}`).toBe(true);
        const drawn = graphGeometry(answer);
        problems.push(...routeProblems(drawn.nodes, drawn.routes, PETERSEN, PETERSEN.edges, points, what));
        if (k % 30 === 0) problems.push(...placeProblems(drawn.nodes, mixed(a, b, k / FRAMES), 1e-9, what));
      });
    }
    none(problems, 'in every frame each edge is routed again between its two nodes where the frame draws them');
  }, TIMEOUT);
});
