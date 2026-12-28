import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, box, world, type JsonObject } from '../2009/helpers.ts';
import { BOXES, BRIDGE, GOAL, LAYOUT, START, graphBytes, type Graph, type Kind } from './graph.ts';
import type { Pair } from './judges.ts';

export { TIMEOUT, admittedFailures, check, issuesOf, none, physics, prebuild } from '../2009/helpers.ts';

export const PAIR: Pair = { start: START, goal: GOAL };

export function registered(): string[] {
  const judged = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-sandbox', 'layouts', 'judged.json'), 'utf8')) as Record<string, { fixtures?: { asset?: unknown; valid?: unknown }[] } | undefined>;
  return (judged[LAYOUT]?.fixtures ?? []).flatMap((fixture) => (fixture.valid === true && typeof fixture.asset === 'string' ? [fixture.asset] : []));
}

export const bridgeWorld = (): JsonObject => world({
  shapes: Object.fromEntries(Object.entries(BOXES).map(([id, b]) => [id, box([...b.half])])),
  bodies: Object.fromEntries(Object.entries(BOXES).map(([id, b]) => [id, { kind: 'static', shapes: [{ shape: id }], pose: { pos: [...b.pos] } }])),
});

export interface Asked { kinds?: readonly Kind[]; through?: readonly string[] }
export const reach = (w: JsonObject, graph: Graph, asked: Asked = {}): JsonObject => ({
  call: 'reach', world: w, graph: graphBytes(graph).toString('base64'), starts: [[...START]], goals: [[...GOAL]],
  ...(asked.kinds ? { kinds: [...asked.kinds] } : {}),
  needs: [{ start: [...START], goal: [...GOAL], through: [...(asked.through ?? [BRIDGE])] }],
});
