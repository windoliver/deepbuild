import { describe, expect, it } from 'vitest';
import {
  AC, EDGES, FULL, NEAR, NODES, SAMPLES, SCALE, SOURCE, TIMEOUT, TRACK, bandsOf, brief, dataHashOf, docId, drawingOf, evalCall, flowRun, graphItemOf, none, pathOf,
  placedNodes, presented, sampleAt, show, sliderFilm, useBuilds, useFolders, valuesOf, widthProblems, type Box,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const DOC = docId(2);
const ORDER = Array.from({ length: SAMPLES }, (_, k) => k);
const SEEKED = [...ORDER.filter((k) => k % 2 === 1).reverse(), ...ORDER.filter((k) => k % 2 === 0)];

function sampleProblems(k: number, nodes: Record<string, Box>, first: Record<string, Box> | undefined, bands: ReturnType<typeof bandsOf>): string[] {
  const at = `at ${(k + 0.5) / 30} s, the slider at ${k} W`;
  const out = [
    ...widthProblems(bands.inflow[SOURCE], k * SCALE, `${at}, ${SOURCE}'s inflow`),
    ...widthProblems(bands.edges['shine'], 0.1 * k * SCALE, `${at}, the light band shine`),
    ...widthProblems(bands.edges['heat'], 0.9 * k * SCALE, `${at}, the thermal band heat`),
    ...bands.stray.map((b) => `${at}: a band no edge or source draws: ${b.text}`),
  ];
  if (!first) return out;
  for (const id of NODES) if (!(Math.abs(nodes[id]![0] - first[id]![0]) <= NEAR)) out.push(`${at}: ${id} stands at x ${nodes[id]![0]}, not at its rank's x ${first[id]![0]} at 1 W`);
  if (nodes.light![1] < nodes.thermal![1] !== first.light![1] < first.thermal![1]) out.push(`${at}: light and thermal swapped their order in their rank`);
  return out;
}

describe(`${AC[2]} the lamp graph bound to a slider`, () => {
  it(`${AC[2]} the source bound to a slider from 0 W to 60 W, the light band 0.1 × the input and the thermal band 0.9 × it: at 30 samples a second each band is its value × 2 px within 0.5 px, the nodes keep their rank and order, and seeked or played gives the same evaluated data hash`, () => {
    const graph = graphItemOf(bin(FULL), folder());
    const played = flowRun(bin(FULL), folder(), [DOC], {}, [show(DOC, sliderFilm('The lamp on a slider')), ...ORDER.map((k) => evalCall(DOC, sampleAt(k), [pathOf(graph)], { track: TRACK, hash: true }))]);
    presented(played[0]!, 'the lamp on a slider');
    let first: Record<string, Box> | undefined;
    const problems: string[] = [];
    const playedHashes = ORDER.map((k) => {
      const reply = played[1 + k]!;
      const drawing = drawingOf(valuesOf(reply, `sample ${k}`)[pathOf(graph)], `sample ${k}`);
      if (k === 0) {
        problems.push(...drawing.bands.filter((b) => Math.max(b.to.y1 - b.to.y0, b.from.y1 - b.from.y0) > NEAR).map((b) => `at the slider's 0 W a band is drawn: ${b.text}`));
      } else {
        const nodes = placedNodes(drawing, NODES, `sample ${k}`);
        problems.push(...sampleProblems(k, nodes, first, bandsOf(drawing, nodes, EDGES, [SOURCE])));
        first ??= nodes;
      }
      return dataHashOf(reply, `sample ${k}, played`);
    });
    none(problems, 'every band its value × 2 px and every node in its rank and order, while the slider moves');
    expect(playedHashes[10], 'the control: the evaluated data moves with the slider, so the hash at 10 W differs from the hash at 50 W').not.toBe(playedHashes[50]);

    const seeked = flowRun(bin(FULL), folder(), [DOC], {}, [show(DOC, sliderFilm('The lamp on a slider')), ...SEEKED.map((k) => evalCall(DOC, sampleAt(k), [], { track: TRACK, hash: true }))]);
    presented(seeked[0]!, 'the lamp on a slider, seeked');
    const differ = SEEKED.map((k, i) => ({ k, hash: dataHashOf(seeked[1 + i]!, `sample ${k}, seeked`) })).filter(({ k, hash }) => hash !== playedHashes[k]);
    expect(differ.map(({ k, hash }) => `sample ${k}: seeked ${hash}, played ${playedHashes[k]}`), `seeked in the order ${brief(SEEKED, 300)} gives each sample's played hash`).toEqual([]);
  }, TIMEOUT);
});
