import type { Graph, Kind, Vec3 } from './graph.ts';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

export const SKIPPED = 'nav.skipped';
export const VERDICTS: readonly string[] = ['PASS', 'FAIL', 'INCONCLUSIVE', 'BLOCKED'];

const isObj = (v: Json | undefined): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const objects = (v: Json | undefined): Obj[] | undefined => (Array.isArray(v) && v.every(isObj) ? v : undefined);
export const told = (v: Json | undefined): string => JSON.stringify(v)?.slice(0, 2000) ?? 'undefined';
const said = (p: Vec3): string => `[${p.join(', ')}]`;

export interface Answer { verdict: string; pairs: Obj[]; failures: Obj[]; inconclusive: Obj[] }
export function answerOf(reply: Json | undefined): Answer | string {
  if (!isObj(reply) || reply['ok'] !== true) return `nav.reach gave no answer: the reply to the call reach holds no ok: true: ${told(reply)}`;
  const verdict = reply['verdict'];
  if (typeof verdict !== 'string' || !VERDICTS.includes(verdict)) return `its verdict is ${told(verdict)}, which is none of ${VERDICTS.join(', ')}: ${told(reply)}`;
  const failures = objects(reply['failures']);
  if (!failures) return `its failures aren't a list of objects: ${told(reply)}`;
  const result = reply['result'];
  const pairs = isObj(result) ? objects(result['pairs']) : undefined;
  if (!pairs) return `its result holds no list pairs of objects: ${told(reply)}`;
  const inconclusive = reply['inconclusive'] === undefined ? [] : objects(reply['inconclusive']);
  if (!inconclusive) return `its inconclusive isn't a list of objects: ${told(reply)}`;
  return { verdict, pairs, failures, inconclusive };
}

export interface Pair { start: Vec3; goal: Vec3 }
const isPoint = (v: Json | undefined, p: Vec3): boolean => Array.isArray(v) && v.length === 3 && v.every((c, i) => c === p[i]);
const names = (o: Obj, pair: Pair): boolean => isPoint(o['start'], pair.start) && isPoint(o['goal'], pair.goal);
const pairSaid = (pair: Pair): string => `the pair, start ${said(pair.start)} and goal ${said(pair.goal)}`;

function pairWrong(a: Answer, pair: Pair, reachable: boolean): string[] {
  if (a.pairs.length !== 1) return [`its result lists ${a.pairs.length} pairs for one start and one goal, not 1`];
  const p = a.pairs[0]!;
  return [
    ...(names(p, pair) ? [] : [`its result's pair doesn't name ${pairSaid(pair)}: ${told(p)}`]),
    ...(p['reachable'] === reachable ? [] : [`its result's pair holds reachable ${told(p['reachable'])}, not ${reachable}`]),
  ];
}
const withReply = (faults: string[], reply: Json | undefined): string[] => (faults.length ? [...faults, `the reply: ${told(reply)}`] : []);

export function passedWrong(reply: Json | undefined, pair: Pair): string[] {
  const a = answerOf(reply);
  if (typeof a === 'string') return [a];
  return withReply([
    ...(a.verdict === 'PASS' ? [] : [`its verdict is ${a.verdict}, not PASS`]),
    ...(a.failures.length ? [`it reports ${a.failures.length} failures, not none`] : []),
    ...(a.inconclusive.length ? [`it names ${a.inconclusive.length} needs inconclusive, not none`] : []),
    ...pairWrong(a, pair, true),
  ], reply);
}

export interface RouteWanted { graph: Graph; from: number; to: number; kinds: readonly Kind[]; closed: readonly number[] }
const indexBelow = (v: Json, count: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < count;
export function routeWrong(route: Json | undefined, w: RouteWanted): string[] {
  if (!isObj(route) || !Array.isArray(route['nodes']) || !Array.isArray(route['links'])) return [`it holds no route with its nodes and its links, each a list: ${told(route)}`];
  const nodes = route['nodes'];
  const links = route['links'];
  if (!nodes.every((n) => indexBelow(n, w.graph.nodes.length))) return [`its route's nodes ${told(nodes)} aren't each a node of the graph's ${w.graph.nodes.length}, by its index`];
  if (!links.every((l) => indexBelow(l, w.graph.links.length))) return [`its route's links ${told(links)} aren't each a link of the graph's ${w.graph.links.length}, by its index`];
  if (!nodes.length) return ['its route names no node'];
  const faults: string[] = [];
  if (nodes[0] !== w.from) faults.push(`its route starts at node ${told(nodes[0])}, not at node ${w.from}, the start's`);
  if (nodes.at(-1) !== w.to) faults.push(`its route ends at node ${told(nodes.at(-1))}, not at node ${w.to}, the goal's`);
  if (links.length !== nodes.length - 1) faults.push(`its route names ${links.length} links between ${nodes.length} nodes, not one a step`);
  links.forEach((l, k) => {
    const link = w.graph.links[l as number]!;
    const [a, b] = [nodes[k], nodes[k + 1]];
    if (a !== undefined && b !== undefined && (link.a !== a || link.b !== b)) faults.push(`its route steps from node ${told(a)} to node ${told(b)} by link ${told(l)}, which goes from node ${link.a} to node ${link.b}`);
    if (!w.kinds.includes(link.kind)) faults.push(`its route follows link ${told(l)}, a ${link.kind} link, which is none of the kinds ${w.kinds.join(', ')}`);
  });
  for (const n of nodes) if (w.closed.includes(n as number)) faults.push(`its route crosses node ${told(n)}, a node on the bridge`);
  return faults;
}

export interface SkipWanted extends RouteWanted { pair: Pair; link: number }
export function skippedWrong(reply: Json | undefined, w: SkipWanted): string[] {
  const a = answerOf(reply);
  if (typeof a === 'string') return [a];
  if (a.verdict !== 'FAIL') return withReply([`its verdict is ${a.verdict}, not FAIL`], reply);
  if (a.failures.length !== 1) return withReply([`it reports ${a.failures.length} failures, not 1`], reply);
  const f = a.failures[0]!;
  const route = f['route'];
  const links = isObj(route) && Array.isArray(route['links']) ? route['links'] : [];
  const named = w.graph.links[w.link]!;
  return withReply([
    ...(f['code'] === SKIPPED ? [] : [`its failure's code is ${told(f['code'])}, not ${SKIPPED}`]),
    ...(names(f, w.pair) ? [] : [`its failure doesn't name ${pairSaid(w.pair)}`]),
    ...routeWrong(route, w),
    ...(links.includes(w.link) ? [] : [`its route's links don't name link ${w.link}, the ${named.kind} link from node ${named.a} to node ${named.b}`]),
    ...pairWrong(a, w.pair, true),
    ...(a.inconclusive.length ? [`it names ${a.inconclusive.length} needs inconclusive, not none`] : []),
  ], reply);
}

export function unjoinedWrong(reply: Json | undefined, pair: Pair): string[] {
  const a = answerOf(reply);
  if (typeof a === 'string') return [a];
  if (a.verdict !== 'FAIL') return withReply([`its verdict is ${a.verdict}, not FAIL`], reply);
  if (a.failures.length !== 1) return withReply([`it reports ${a.failures.length} failures for one pair the plain search doesn't join, not 1`], reply);
  const f = a.failures[0]!;
  return withReply([
    ...(f['code'] === SKIPPED ? [`its one failure is ${SKIPPED}: the need of a pair the plain search doesn't join isn't judged`] : []),
    ...(names(f, pair) ? [] : [`its failure doesn't name ${pairSaid(pair)}`]),
    ...pairWrong(a, pair, false),
    ...(a.inconclusive.length ? [`it names ${a.inconclusive.length} needs inconclusive: the need of a pair the plain search doesn't join isn't judged`] : []),
  ], reply);
}

export function inconclusiveWrong(reply: Json | undefined, pair: Pair, through: readonly string[]): string[] {
  const a = answerOf(reply);
  if (typeof a === 'string') return [a];
  if (a.verdict !== 'INCONCLUSIVE') return withReply([`its verdict is ${a.verdict}, not INCONCLUSIVE`], reply);
  if (a.inconclusive.length !== 1) return withReply([`it names ${a.inconclusive.length} needs inconclusive, not 1`], reply);
  const named = a.inconclusive[0]!;
  const entries = named['through'];
  return withReply([
    ...(a.failures.length ? [`it reports ${a.failures.length} failures, not none`] : []),
    ...(names(named, pair) ? [] : [`it doesn't name the need by ${pairSaid(pair)}`]),
    ...(Array.isArray(entries) && entries.length === through.length && entries.every((entry, i) => entry === through[i]) ? [] : [`it doesn't name the need's through, ${through.join(', ')}, which no node lies inside`]),
    ...pairWrong(a, pair, true),
  ], reply);
}
