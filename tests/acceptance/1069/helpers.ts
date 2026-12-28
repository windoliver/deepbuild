import { expect } from 'vitest';
import { arr, isObject, num, obj, onHost, show, str, type JsonObject } from '../190/helpers.ts';
import { onHostPlanted, piece, type ItemSpec } from '../416/interfaces/helpers.ts';
import { moduleOf, packOf, readOffset, sideLib, writeOffsets } from '../939/helpers.ts';
import { CONTROLS, HALF, HERO, PAD, RATE, SEED, bytesOf, type Course, type Row } from './fixtures.ts';
import { courseProgram, courseWrites, type Pos } from './programs.ts';

export { TIMEOUT, logicBin, prebuild, show } from '../190/helpers.ts';
export const GRAPH_PLANTS = { rise: 'jumper_counts_rise', runSpeed: 'jumper_assumes_run_speed' } as const;
export const DRIVE_PLANTS = { rise: 'jumper-counts-rise', runSpeed: 'jumper-assumes-run-speed', inPiece: 'jumper-in-piece', byStep: 'jumper-jitter-by-step' } as const;

export interface PieceOf { course: Course; pos?: Pos; listFrom?: number; jumps?: boolean }
export function coursePiece(o: PieceOf): JsonObject {
  const lib = sideLib();
  const pos = o.pos ?? 'vec2';
  const writes = courseWrites(Object.keys(o.course.regions), pos);
  const program = courseProgram(writeOffsets(writes, [PAD]), moduleOf(lib), {
    rate: RATE, form: o.course.form, start: o.course.start, half: HALF, regions: o.course.regions, pos, pad: readOffset(writes, PAD),
    listFrom: o.listFrom ?? 0, jumps: o.jumps ?? true,
  });
  const item = { program, writes: writes as never, stepRate: RATE, assets: [bytesOf(o.course)], links: [lib] } as ItemSpec;
  const p = piece(SEED, { [HERO]: item }, [packOf(lib)]);
  p['controls'] = CONTROLS;
  p['class'] = 'figure';
  obj(obj(obj(p['items'], 'items')[HERO], HERO)['params'], 'params')['reads'] = [PAD];
  return p;
}

export interface Span { x0: number; x1: number; y: number }
export interface Link { kind: string; from: number; to: number }
export interface Graph { spans: Span[]; links: Link[] }
export const graphCall = (play: JsonObject, c: Course): JsonObject => ({ call: 'jump_graph', play, level: bytesOf(c).toString('base64'), step_rate: RATE });

function graphOf(reply: JsonObject, what: string): Graph {
  expect(reply['ok'], `deep-logic answers jump_graph for ${what}: ${show(reply)}`).toBe(true);
  const spans = arr(reply['spans'], `${what}: spans`).map((s, i) => {
    const o = obj(s, `${what}: spans[${i}]`);
    return { x0: num(o['x0'], 'x0'), x1: num(o['x1'], 'x1'), y: num(o['y'], 'y') };
  });
  const links = arr(reply['links'], `${what}: links`).map((l, i) => {
    const o = obj(l, `${what}: links[${i}]`);
    return { kind: str(o['kind'], 'kind'), from: num(o['from'], 'from'), to: num(o['to'], 'to') };
  });
  expect(links.filter((l) => !['walk', 'drop', 'ladder', 'jump'].includes(l.kind) || !spans[l.from] || !spans[l.to]), `${what}: every link is a walk, drop, ladder or jump between two of its spans`).toEqual([]);
  return { spans, links };
}
export function graphsOf(plays: { play: JsonObject; course: Course; what: string }[], plant?: string): Graph[] {
  const calls = plays.map((p) => graphCall(p.play, p.course));
  const replies = plant ? onHostPlanted(calls, [plant]) : onHost(calls);
  return replies.map((r, i) => graphOf(isObject(r) ? r : {}, plays[i]!.what));
}
export function spanOf(g: Graph, row: Row, what: string): number {
  const i = g.spans.findIndex((s) => s.x0 === row.x0 && s.x1 === row.x1 && s.y === row.y1);
  expect(i, `${what}: the graph has a span for the top of the ${row.class} box from x ${row.x0} to ${row.x1} at y ${row.y1}: ${show(g.spans as never)}`).toBeGreaterThanOrEqual(0);
  return i;
}
export function jumpsAcross(g: Graph, c: Course, what: string): Link[] {
  const [a, b] = [spanOf(g, c.takeOff, what), spanOf(g, c.far, what)];
  return g.links.filter((l) => l.kind === 'jump' && ((l.from === a && l.to === b) || (l.from === b && l.to === a)));
}
export function jumpsForward(g: Graph, c: Course, what: string): Link[] {
  const [a, b] = [spanOf(g, c.takeOff, what), spanOf(g, c.far, what)];
  return g.links.filter((l) => l.kind === 'jump' && l.from === a && l.to === b);
}
