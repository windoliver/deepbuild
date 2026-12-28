import { describe, expect, it } from 'vitest';
import {
  AC, EDGES, FLOW_AT, FULL, KIT_RULES, LAMP, NEAR, NODES, SANKEY, SCALE, SOURCE, TIMEOUT, bandsOf, brief, docId, drawingOf, evalCall, flowRun, graphItemOf,
  isObject, kitProblems, lampFilm, layoutsListed, none, pathOf, placedNodes, presented, show, span, useBuilds, useFolders, valuesOf, widthProblems,
  type Box, type JsonObject,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const DOC = docId(1);
const HEIGHTS: Record<string, number> = { lamp: LAMP.lamp * SCALE, light: LAMP.light * SCALE, thermal: LAMP.thermal * SCALE };

function stackProblems(nodes: Record<string, Box>, bands: ReturnType<typeof bandsOf>): string[] {
  const lamp = nodes[SOURCE]!;
  const leaving = EDGES.filter((e) => e.a === SOURCE && bands.edges[e.id]).map((e) => ({ edge: e, end: bands.edges[e.id]!.from })).sort((p, q) => p.end.y0 - q.end.y0);
  if (leaving.length !== 2) return [`two bands leave ${SOURCE}; ${leaving.length} are drawn`];
  const out: string[] = [];
  const [upper, lower] = leaving as [typeof leaving[0], typeof leaving[0]];
  if (!(Math.abs(upper.end.y0 - lamp[1]) <= NEAR)) out.push(`the upper band leaving ${SOURCE}, ${upper.edge.id}, starts at y ${upper.end.y0}, not at the node's top ${lamp[1]}`);
  if (!(Math.abs(lower.end.y0 - upper.end.y1) <= NEAR)) out.push(`${lower.edge.id} starts at y ${lower.end.y0}, not where ${upper.edge.id} ends, ${upper.end.y1}`);
  if (!(Math.abs(lower.end.y1 - (lamp[1] + lamp[3])) <= NEAR)) out.push(`the lower band, ${lower.edge.id}, ends at y ${lower.end.y1}, not at the node's bottom ${lamp[1] + lamp[3]}`);
  if (!(Math.abs(span(upper.end) + span(lower.end) - HEIGHTS[SOURCE]!) <= NEAR)) out.push(`the two bands stack to ${span(upper.end) + span(lower.end)} px, not ${SOURCE}'s full ${HEIGHTS[SOURCE]} px`);
  if (!(nodes[upper.edge.b]![1] < nodes[lower.edge.b]![1])) out.push(`the upper band leads to ${upper.edge.b}, which stands below ${lower.edge.b}: the bands don't stack in the order of the nodes they lead to`);
  return out;
}
function layoutProblems(nodes: Record<string, Box>, bands: ReturnType<typeof bandsOf>): string[] {
  const out: string[] = [];
  for (const id of NODES) {
    const b = nodes[id]!;
    if (!(Math.abs(b[3] - HEIGHTS[id]!) <= NEAR)) out.push(`${id} is ${b[3]} px tall, not the larger of its inflow and outflow × ${SCALE} = ${HEIGHTS[id]} px`);
    if (!(Math.abs(b[2] - 12) <= NEAR)) out.push(`${id} is ${b[2]} px wide, not node_width's default 12`);
  }
  if (!(nodes.lamp![0] + nodes.lamp![2] < nodes.light![0] && Math.abs(nodes.light![0] - nodes.thermal![0]) <= NEAR)) out.push(`the source ${SOURCE} isn't a rank to the left of the sinks light and thermal, which share one: ${brief(nodes)}`);
  out.push(...widthProblems(bands.inflow[SOURCE], LAMP.lamp * SCALE, `${SOURCE}'s inflow, its own 60 W`));
  out.push(...widthProblems(bands.edges['shine'], LAMP.light * SCALE, 'the light band shine, 6 W'));
  out.push(...widthProblems(bands.edges['heat'], LAMP.thermal * SCALE, 'the thermal band heat, 54 W'));
  out.push(...bands.stray.map((b) => `a band no edge or source draws: ${b.text}`));
  return out;
}

describe(`${AC[1]} the lamp graph laid out by sankey`, () => {
  it(`${AC[1]} one source (lamp input, 60 W) and two sinks (light 6 W, thermal 54 W) at 2 px per W lay out with bands 120, 12 and 108 px wide within 0.5 px, and the two bands leaving the source stack to its full 120 px height`, () => {
    const graph = graphItemOf(bin(FULL), folder());
    const [registries, shown, frame] = flowRun(bin(FULL), folder(), [DOC], {}, [{ call: 'registries' }, show(DOC, lampFilm('The lamp')), evalCall(DOC, 0, [pathOf(graph)])]);
    const sankey = layoutsListed(registries!).entries.find((e) => e.name === SANKEY);
    none([...kitProblems(sankey, SANKEY), ...(sankey && (sankey.origin !== 'first_party' || sankey.pack !== FLOW_AT) ? [`${SANKEY} is listed with origin ${sankey.origin} from ${sankey.pack}, not first_party from ${FLOW_AT}`] : [])],
      `${SANKEY} is a graph.layout@1 entry of the first-party pack, passing the layout kit's ${KIT_RULES.join(', ')}`);
    presented(shown!, 'the lamp graph');
    const drawing = drawingOf(valuesOf(frame!, 'the lamp graph at 0 s')[pathOf(graph)], 'the lamp graph');
    const nodes = placedNodes(drawing, NODES, 'the lamp graph');
    const bands = bandsOf(drawing, nodes, EDGES, [SOURCE]);
    none(layoutProblems(nodes, bands), 'each node as tall as its larger flow, each band its value × the scale');
    none(stackProblems(nodes, bands), `the bands leaving ${SOURCE}`);
  }, TIMEOUT);

  it(`${AC[1]} the same graph twice gives the same bytes: its layout's rows and the path it draws, in two processes`, () => {
    const graph = graphItemOf(bin(FULL), folder());
    const once = (): { d: string; rows: string } => {
      const [shown, provided, frame] = flowRun(bin(FULL), folder(), [DOC], {}, [show(DOC, lampFilm('The lamp')), { call: 'provided', doc: DOC }, evalCall(DOC, 0, [pathOf(graph)])]);
      presented(shown!, 'the lamp graph');
      const rows = (Array.isArray(provided!['provided']) ? provided!['provided'] : []).filter(isObject).filter((r) => r['item'] === graph && String(r['provider']).startsWith('flow.'));
      expect(rows.length, `the check ran the flow pack's sankey provider once for ${graph}: ${brief(provided!, 1500)}`).toBe(1);
      const { ms: _ms, ...row } = rows[0]! as JsonObject;
      expect(row['trap'] ?? null, 'the provider ran with no trap').toBeNull();
      return { d: drawingOf(valuesOf(frame!, 'the lamp graph at 0 s')[pathOf(graph)], 'the lamp graph').d, rows: JSON.stringify(row) };
    };
    const [first, second] = [once(), once()];
    expect(second.rows, 'the layout\'s rows are the same bytes in a second process').toBe(first.rows);
    expect(second.d, 'the path the graph draws is the same bytes in a second process').toBe(first.d);
  }, TIMEOUT);
});
