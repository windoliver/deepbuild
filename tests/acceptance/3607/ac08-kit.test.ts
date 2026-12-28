import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ruleOf } from '../902/helpers.ts';
import { REPO, TIMEOUT, arr, isObject, none, obj, prebuild, putEvidence, show, useTemp, type JsonObject, type JsonValue } from '../535/helpers.ts';
import { AC, KIND, PACK, docId, showOf, showRun } from './helpers.ts';

prebuild(['full']);
const temp = useTemp();
const strings = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map(String) : []);
const PACK_DIRS = [PACK.dir, join(REPO, 'packs', 'circuit-2.0.0')];

function manifestOf(dir: string): JsonObject {
  const path = join(dir, 'pack.json');
  expect(existsSync(path), `${path.slice(REPO.length + 1)} is in the checkout`).toBe(true);
  return obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, path);
}
function stocked(): string {
  const evidence = temp();
  for (const dir of PACK_DIRS) for (const a of arr(manifestOf(dir)['assets'] ?? [], 'assets').filter(isObject)) putEvidence(evidence, readFileSync(join(dir, String(a['path']))));
  return evidence;
}
function listed(): JsonObject | undefined {
  let cursor: string | undefined;
  for (let page = 0; page < 60; page++) {
    const [reply] = showRun(temp(), [], [{ call: 'deep_kinds', op: 'list', registry: 'kind@1', ...(cursor ? { cursor } : {}) }], 'deep_kinds list');
    for (const registry of arr(reply!['registries'], 'deep_kinds list: registries').filter(isObject)) {
      const found = (Array.isArray(registry['entries']) ? registry['entries'] : []).filter(isObject).find((e) => e['name'] === KIND);
      if (found) return found;
    }
    cursor = typeof reply!['next'] === 'string' && reply!['next'] !== '' ? reply!['next'] : undefined;
    if (!cursor) return undefined;
  }
  return undefined;
}

interface Example { sha: string; expect: string | null; document: JsonObject }
function shipped(): { rules: string[]; examples: Example[] } {
  const manifest = manifestOf(PACK.dir);
  const paths = new Map(arr(manifest['assets'], 'pack.json: assets').filter(isObject).map((a) => [String(a['sha256']), String(a['path'])]));
  const declared = obj(obj(manifest['kinds'], 'pack.json: kinds')[KIND], `pack.json: kinds.${KIND}`);
  const read = (sha: string, expected: string | null): Example => {
    const path = paths.get(sha);
    if (path === undefined || !existsSync(join(PACK.dir, path))) throw Error(`${KIND}'s example ${sha} is no asset of the pack`);
    return { sha, expect: expected, document: obj(JSON.parse(readFileSync(join(PACK.dir, path), 'utf8')) as JsonValue, `${KIND}'s example ${path}`) };
  };
  const rules = arr(declared['rules'] ?? [], `${KIND}: rules`).filter(isObject).map((r) => String(r['code']));
  const twins = arr(declared['twins'] ?? [], `${KIND}: twins`).filter(isObject);
  return { rules, examples: [...strings(declared['examples']).map((sha) => read(sha, null)), ...twins.map((t) => read(String(t['example']), String(t['expect'])))] };
}
function builtOnce(examples: Example[], rules: string[]): { bytes: string[]; raised: string[][]; outcomes: string[] } {
  const docs = examples.map((_, i) => docId(600 + i));
  const replies = showRun(stocked(), docs, examples.flatMap((e, i) => [showOf(docs[i]!, e.document), { call: 'provided', doc: docs[i]! }]), `${KIND}'s examples`);
  const unclocked = (v: JsonValue | undefined): JsonValue => (Array.isArray(v) ? v.filter(isObject).map(({ ms: _ms, ...row }) => row) : null);
  return {
    bytes: examples.map((_, i) => JSON.stringify([replies[2 * i]!['expansions'] ?? null, unclocked(replies[2 * i + 1]!['provided'])])),
    raised: examples.map((_, i) => (Array.isArray(replies[2 * i]!['issues']) ? replies[2 * i]!['issues'] as JsonValue[] : []).filter(isObject).map(ruleOf).filter((code) => rules.includes(code))),
    outcomes: examples.map((_, i) => String(replies[2 * i]!['outcome'])),
  };
}

describe(`${AC[8]} ${KIND}'s kind kit`, () => {
  it(`${AC[8]} the kind kit passes: every example builds to the same bytes twice, every clean example passes, and each rule's planted twin fails with that rule's code`, () => {
    const entry = listed();
    const kit = entry?.['kit'];
    expect(isObject(kit), `deep_kinds lists ${KIND} with its kit: ${show(entry ?? null, 1500)}`).toBe(true);
    const k = kit as JsonObject;
    const clean = (Array.isArray(k['examples']) ? k['examples'] : []).filter(isObject);
    const twins = (Array.isArray(k['twins']) ? k['twins'] : []).filter(isObject);
    none([
      ...(k['verdict'] === 'PASS' ? [] : [`${KIND}'s kit is ${show(k['verdict'] ?? null)}: ${show(k, 1500)}`]),
      ...(clean.length ? [] : [`${KIND}'s kit ran no clean example`]),
      ...clean.filter((e) => strings(e['raised']).length).map((e) => `${KIND}'s clean example ${String(e['example'])} raised ${strings(e['raised']).join(', ')}`),
      ...twins.filter((t) => !strings(t['raised']).includes(String(t['expect']))).map((t) => `${KIND}'s twin ${String(t['example'])} raised ${strings(t['raised']).join(', ') || 'nothing'}, not ${String(t['expect'])}`),
    ], `${KIND}'s kit result, as deep_kinds lists it`);

    const { rules, examples } = shipped();
    expect(rules.length, `${KIND} carries at least one kind rule`).toBeGreaterThan(0);
    const twinned = new Set(examples.map((e) => e.expect));
    expect(rules.filter((rule) => !twinned.has(rule)), 'every rule has a planted twin among the pack\'s examples').toEqual([]);
    const [first, second] = [builtOnce(examples, rules), builtOnce(examples, rules)];
    none(examples.flatMap((e, i) => [
      ...(first.bytes[i] === second.bytes[i] ? [] : [`${KIND}'s example ${e.sha} built to other bytes the second time`]),
      ...(e.expect === null && first.outcomes[i] !== 'presented' ? [`the clean example ${e.sha} is ${first.outcomes[i]}, not presented`] : []),
      ...(e.expect === null && first.raised[i]!.length ? [`the clean example ${e.sha} raises ${first.raised[i]!.join(', ')}`] : []),
      ...(e.expect !== null && !first.raised[i]!.includes(e.expect) ? [`the twin ${e.sha} raises ${first.raised[i]!.join(', ') || 'nothing'}, not ${e.expect}`] : []),
    ]), 'each example of the pack, built twice in two processes');
  }, 2 * TIMEOUT);
});
