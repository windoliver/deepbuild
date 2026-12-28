import { CODE, byCodePoint, isObject, type JsonObject, type JsonValue, type Reading } from './judges.ts';

const ID_MAPS = [
  'items', 'collections', 'assemblies', 'channels', 'drivers', 'constraints', 'clips', 'placements', 'time_remaps', 'transitions',
  'shots', 'markers', 'controls', 'inputs', 'bound_values', 'status_bindings', 'variants', 'worlds',
] as const;

interface Entry { map: string; id: string; value: JsonValue }
function entriesOf(doc: JsonObject): Map<string, Entry> {
  const out = new Map<string, Entry>();
  for (const map of ID_MAPS) {
    const held = doc[map];
    if (isObject(held)) for (const [id, value] of Object.entries(held)) out.set(id, { map, id, value });
  }
  return out;
}

export interface Case { since: JsonObject; revision: JsonObject; within: readonly string[]; created: 'allow' | 'refuse' }
type Same = (was: Entry, now: Entry, c: Case) => boolean;

function reads(name: string, same: Same): (c: Case) => Reading {
  return (c) => {
    const [was, now] = [entriesOf(c.since), entriesOf(c.revision)];
    const lists = { changed: [] as string[], created: [] as string[], removed: [] as string[], unchanged: [] as string[] };
    for (const [id, entry] of was) {
      const next = now.get(id);
      if (!next) lists.removed.push(id);
      else if (same(entry, next, c)) lists.unchanged.push(id);
      else lists.changed.push(id);
    }
    for (const id of now.keys()) if (!was.has(id)) lists.created.push(id);
    for (const list of Object.values(lists)) list.sort(byCodePoint);
    const outside = [...lists.changed, ...lists.removed].filter((id) => !c.within.includes(id));
    if (c.created === 'refuse') outside.push(...lists.created);
    const place = (id: string): string => { const e = was.get(id) ?? now.get(id)!; return `${e.map}/${e.id}`; };
    return {
      result: outside.length ? 'FAIL' : 'PASS', lists, checkMs: null, reasons: [], raw: { planted: name },
      outside: outside.sort(byCodePoint).map((id) => ({ ids: [id], path: place(id), fix: null, raw: { code: CODE, ids: [id], path: place(id), planted: name } })),
    };
  };
}

function colorOf(entry: Entry, doc: JsonObject): string {
  const named = isObject(entry.value) ? entry.value['material'] : undefined;
  const items = doc['items'];
  const paint = typeof named === 'string' && isObject(items) ? items[named] : undefined;
  const params = isObject(paint) ? paint['params'] : undefined;
  return JSON.stringify(isObject(params) ? params['base_color'] ?? null : null);
}

export const PLANTED = {
  idsPresent: reads('compares only which IDs are present', () => true),
  evaluatedColors: reads('compares evaluated colors', (was, now, c) => colorOf(was, c.since) === colorOf(now, c.revision)),
  filesText: reads("compares the files' text", (was, now) => JSON.stringify(was.value) === JSON.stringify(now.value)),
} as const;
