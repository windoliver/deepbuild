import { expect } from 'vitest';
import { obj, pieceOf, show, type Example, type JsonObject, type JsonValue } from '../helpers.ts';
import { isObject } from '../judges.ts';

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function linesOfSvgPath(d: string, what: string): { verbs: string[]; pts: number[] } {
  const refuse = (): never => expect.fail(`${what}: its d ${show(d, 300)} is not M and L commands, each with pairs of numbers`);
  if (!/^\s*M/.test(d) || /[^MLeE\d\s,.+-]/.test(d)) refuse();
  const verbs: string[] = [];
  const pts: number[] = [];
  for (const [, command, body] of d.matchAll(/([ML])([^ML]*)/g)) {
    const numbers = (body!.match(NUMBER) ?? []).map(Number);
    if (body!.replace(NUMBER, '').replace(/[\s,]/g, '') !== '' || numbers.length === 0 || numbers.length % 2 !== 0) refuse();
    for (let k = 0; k < numbers.length; k += 2) {
      verbs.push(command === 'M' && k === 0 ? 'M' : 'L');
      pts.push(numbers[k]!, numbers[k + 1]!);
    }
  }
  return { verbs, pts };
}

function floorPathIdsOf(example: Example): string[] {
  const items = obj(example.document['items'], 'items');
  const named = new Set<string>();
  for (const id of example.logicItems) {
    const params = obj(obj(items[id], id)['params'], `${id}.params`);
    const lanes = params['lanes'];
    const graph = isObject(lanes) ? lanes['graph'] : undefined;
    const paths = isObject(graph) ? graph['paths'] : undefined;
    if (Array.isArray(paths)) for (const path of paths) if (typeof path === 'string') named.add(path);
  }
  return [...named].sort();
}

function floorPathOf(example: Example, id: string): JsonObject | null {
  const item = obj(example.document['items'], 'items')[id];
  if (!isObject(item) || item['kind'] !== 'path@1') return null;
  const params = obj(item['params'], `${example.name}: ${id}.params`);
  const given = (field: string): JsonValue => params[field] ?? null;
  if (params['verbs'] === undefined && params['pts'] === undefined && typeof params['d'] === 'string') {
    return { kind: 'path@1', params: linesOfSvgPath(params['d'], `${example.name}: ${id}`) };
  }
  return { kind: 'path@1', params: { verbs: given('verbs'), pts: given('pts') } };
}

export function pieceWithFloorPathsOf(example: Example): JsonObject {
  const piece = pieceOf(example);
  const items: JsonObject = { ...obj(piece['items'], 'the piece\'s items') };
  for (const id of floorPathIdsOf(example)) {
    const path = floorPathOf(example, id);
    if (path !== null) items[id] = path;
  }
  return { ...piece, items };
}
