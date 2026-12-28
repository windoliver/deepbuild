import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, arr, brief, isObject, none, obj, show, useBuilds, useFolders, type JsonObject, type JsonValue } from '../405/helpers.ts';
import { AC, KINDS, MECH, RULES, kindsCall, mechRun, providedCall, ruleOf } from './helpers.ts';
import { docId } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const strings = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map(String) : []);

function listedKinds(): Map<string, JsonObject> {
  const found = new Map<string, JsonObject>();
  let cursor: string | undefined;
  for (let page = 0; page < 60 && found.size < KINDS.length; page++) {
    const [reply] = mechRun(bin(FULL), folder(), [], {}, [kindsCall(cursor)]);
    for (const registry of arr(reply!['registries'], 'deep_kinds list: registries').filter(isObject)) {
      for (const entry of (Array.isArray(registry['entries']) ? registry['entries'] : []).filter(isObject)) {
        if ((KINDS as readonly string[]).includes(String(entry['name']))) found.set(String(entry['name']), entry);
      }
    }
    cursor = typeof reply!['next'] === 'string' && reply!['next'] !== '' ? reply!['next'] : undefined;
    if (!cursor) break;
  }
  return found;
}

interface Example { kind: string; sha: string; expect: string | null; document: JsonObject }
function shippedExamples(): Example[] {
  const manifest = obj(JSON.parse(readFileSync(join(MECH.dir, 'pack.json'), 'utf8')) as JsonValue, 'packs/mech-1.0.0/pack.json');
  const paths = new Map(arr(manifest['assets'], 'pack.json: assets').filter(isObject).map((a) => [String(a['sha256']), String(a['path'])]));
  const read = (kind: string, sha: string, expect: string | null): Example => {
    const path = paths.get(sha);
    if (path === undefined || !existsSync(join(MECH.dir, path))) throw Error(`${kind}'s example ${sha} is no asset of the pack`);
    return { kind, sha, expect, document: obj(JSON.parse(readFileSync(join(MECH.dir, path), 'utf8')) as JsonValue, `${kind}'s example ${path}`) };
  };
  return KINDS.flatMap((kind) => {
    const declared = obj(obj(manifest['kinds'], 'pack.json: kinds')[kind], `pack.json: kinds.${kind}`);
    const twins = arr(declared['twins'] ?? [], `${kind}: twins`).filter(isObject);
    return [...strings(declared['examples']).map((sha) => read(kind, sha, null)), ...twins.map((t) => read(kind, String(t['example']), String(t['expect'])))];
  });
}
function builtOnce(examples: Example[]): { bytes: string[]; raised: string[][]; outcomes: string[] } {
  const docs = examples.map((_, i) => docId(i + 1));
  const replies = mechRun(bin(FULL), folder(), docs, {}, examples.flatMap((e, i) => [show(docs[i]!, e.document), providedCall(docs[i]!)]));
  return {
    bytes: examples.map((_, i) => JSON.stringify([replies[2 * i]!['expansions'] ?? null, replies[2 * i + 1]!['provided'] ?? null])),
    raised: examples.map((_, i) => (Array.isArray(replies[2 * i]!['issues']) ? replies[2 * i]!['issues'] as JsonValue[] : []).filter(isObject).map(ruleOf).filter((code) => (RULES as readonly string[]).includes(code))),
    outcomes: examples.map((_, i) => String(replies[2 * i]!['outcome'])),
  };
}

describe(`${AC[8]} mech@1's kind kit`, () => {
  it(`${AC[8]} the kind kit passes: every example builds to the same bytes twice, every clean example passes every rule, and each rule's planted twin fails with that rule's code`, () => {
    const listed = listedKinds();
    none(KINDS.flatMap((kind) => {
      const kit = listed.get(kind)?.['kit'];
      if (!isObject(kit)) return [`deep_kinds lists no ${kind} with its kit`];
      const clean = (Array.isArray(kit['examples']) ? kit['examples'] : []).filter(isObject);
      const twins = (Array.isArray(kit['twins']) ? kit['twins'] : []).filter(isObject);
      return [
        ...(kit['verdict'] === 'PASS' ? [] : [`${kind}'s kit is ${brief(kit['verdict'])}: ${brief(kit, 1200)}`]),
        ...(clean.length ? [] : [`${kind}'s kit ran no clean example`]),
        ...clean.filter((e) => strings(e['raised']).length).map((e) => `${kind}'s clean example ${String(e['example'])} raised ${strings(e['raised']).join(', ')}`),
        ...twins.filter((t) => !strings(t['raised']).includes(String(t['expect']))).map((t) => `${kind}'s twin ${String(t['example'])} raised ${strings(t['raised']).join(', ') || 'nothing'}, not ${String(t['expect'])}`),
      ];
    }), 'each kind\'s kit result, as deep_kinds lists it');

    const examples = shippedExamples();
    const twinned = new Set(examples.map((e) => e.expect));
    expect(RULES.filter((rule) => !twinned.has(rule)), 'every rule has a planted twin among the pack\'s examples').toEqual([]);
    const [first, second] = [builtOnce(examples), builtOnce(examples)];
    none(examples.flatMap((e, i) => [
      ...(first.bytes[i] === second.bytes[i] ? [] : [`${e.kind}'s example ${e.sha} built to other bytes the second time`]),
      ...(e.expect === null && first.outcomes[i] !== 'presented' ? [`${e.kind}'s clean example ${e.sha} is ${first.outcomes[i]}, not presented`] : []),
      ...(e.expect === null && first.raised[i]!.length ? [`${e.kind}'s clean example ${e.sha} raises ${first.raised[i]!.join(', ')}`] : []),
      ...(e.expect !== null && !first.raised[i]!.includes(e.expect) ? [`${e.kind}'s twin ${e.sha} raises ${first.raised[i]!.join(', ') || 'nothing'}, not ${e.expect}`] : []),
    ]), 'each example of the pack, built twice in two processes');
  }, TIMEOUT);
});
