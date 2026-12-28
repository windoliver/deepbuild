import { describe, expect, it } from 'vitest';
import { TIMEOUT, arr, binOf, criterion, isObject, none, num, obj, prebuild, runShow, sealRefusalOf, show, str, useTemp, word, type JsonObject } from './helpers.ts';
import { CONTROL_KINDS, NEW_KINDS } from './fixtures.ts';

const CRITERION = "The four kinds this task adds, point, actions, text and scroll, seal as control@1 entries, each passing the kit (#308), so control@1 holds 13 entries; a planted point kind with no keyboard path is refused at the seal, naming the kind";
const AC = criterion(6, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const REGISTRY = 'control@1';
const PLANTED = 'input_point_no_keyboard';
const READ_REGION_BYTES: Record<string, number> = { point: 248, actions: 16, scroll: 8 };
const VALUE_FIELDS: Record<string, string[]> = { point: ['phase', 'button', 'ray'], actions: ['action', 'repeat', 'dx', 'dy'], text: [], scroll: [] };

function listed(): JsonObject[] {
  const entries: JsonObject[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 40; page++) {
    const [reply] = runShow({ evidence: temp(), calls: [{ call: 'deep_kinds', op: 'list', registry: REGISTRY, ...(cursor ? { cursor } : {}) }] }, `deep_kinds list ${REGISTRY}, page ${page}`);
    expect(reply!['code'], `deep_kinds lists ${REGISTRY}: ${show(reply, 600)}`).toBeUndefined();
    for (const row of arr(reply!['registries'], 'deep_kinds: registries').filter(isObject)) {
      if (row['name'] === REGISTRY && Array.isArray(row['entries'])) entries.push(...row['entries'].filter(isObject));
    }
    if (typeof reply!['next'] !== 'string') return entries;
    cursor = reply!['next'];
  }
  return expect.fail(`deep_kinds list ${REGISTRY} has more than 40 pages`);
}

describe(`${AC} the control kinds sealed and listed`, () => {
  it(`${AC} the four kinds this task adds, point, actions, text and scroll, seal as control@1 entries, each passing the kit (#308), so control@1 holds 13 entries`, () => {
    const [reply] = runShow({ evidence: temp(), calls: [{ call: 'registries' }] }, 'registries');
    const row = arr(reply!['registries'], 'registries').filter(isObject).find((o) => o['kind'] === 'registry' && o['name'] === REGISTRY);
    expect(row, `deep://registries lists the registry ${REGISTRY}`).toBeDefined();
    const rules = arr(row!['kit'], `${REGISTRY}.kit`).map((x, i) => str(obj(x, `${REGISTRY}.kit[${i}]`)['rule'], 'a kit rule'));
    const entries = arr(row!['entries'], `${REGISTRY}.entries`).map((e, i) => obj(e, `${REGISTRY}.entries[${i}]`));
    const names = entries.map((e) => str(e['name'], 'an entry\'s name'));
    const failures: string[] = [];
    if (names.length !== CONTROL_KINDS.length) failures.push(`${REGISTRY} holds ${names.length} entries (${names.join(', ')}), want ${CONTROL_KINDS.length}`);
    const strangers = names.filter((n) => !CONTROL_KINDS.includes(n));
    if (strangers.length) failures.push(`${REGISTRY} holds ${strangers.join(', ')}, none of the 13 kinds`);
    for (const kind of NEW_KINDS) {
      const entry = entries.find((e) => e['name'] === kind);
      if (!entry) { failures.push(`${REGISTRY} holds no entry ${kind}`); continue; }
      const kit = isObject(entry['kit']) ? entry['kit'] : {};
      const passed = (Array.isArray(kit['rules']) ? kit['rules'] : []).filter(isObject).filter((x) => x['verdict'] === 'PASS').map((x) => String(x['rule']));
      if (kit['verdict'] !== 'PASS') failures.push(`${kind}'s kit result is ${String(kit['verdict'])}: ${show(kit, 600)}`);
      for (const rule of rules) if (!passed.includes(rule)) failures.push(`${kind} has no passing kit part ${rule}`);
    }
    expect(rules.length, `${REGISTRY} lists its kit's parts`).toBeGreaterThan(0);
    none(failures, `the entries of ${REGISTRY}`);
  }, TIMEOUT);

  it(`${AC} deep_kinds lists the new control kinds, their fields and their read-region forms`, () => {
    const entries = listed();
    const failures: string[] = [];
    for (const kind of NEW_KINDS) {
      const entry = entries.find((e) => e['name'] === kind);
      if (!entry) { failures.push(`deep_kinds lists no ${REGISTRY} entry ${kind}; it lists ${entries.map((e) => String(e['name'])).join(', ')}`); continue; }
      const held = isObject(entry['value']) ? entry['value'] : {};
      const fields = isObject(held['value']) ? held['value'] : null;
      const region = isObject(held['read_region']) ? held['read_region'] : null;
      if (!fields || Object.keys(fields).length === 0) failures.push(`${kind}: the listing holds no value fields: ${show(held, 500)}`);
      for (const f of VALUE_FIELDS[kind] ?? []) if (!word(f).test(JSON.stringify(fields ?? {}))) failures.push(`${kind}: its value fields don't hold ${f}: ${show(fields, 500)}`);
      if (!region || typeof region['bytes'] !== 'number' || typeof region['layout'] !== 'string' || region['layout'] === '') failures.push(`${kind}: the listing holds no read-region form {bytes, layout}: ${show(held['read_region'], 300)}`);
      else if (kind in READ_REGION_BYTES && num(region['bytes'], 'bytes') !== READ_REGION_BYTES[kind]) failures.push(`${kind}: its read-region form is ${String(region['bytes'])} B, want ${READ_REGION_BYTES[kind]} B`);
    }
    none(failures, 'deep_kinds\' listing of the new control kinds');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a point kind with no keyboard path is refused at the seal, naming the kind`, () => {
    const [reply] = runShow({ evidence: temp(), calls: [{ call: 'registries' }] }, 'registries');
    const point = arr(arr(reply!['registries'], 'registries').filter(isObject).find((o) => o['name'] === REGISTRY)?.['entries'], `${REGISTRY}.entries`).filter(isObject).find((e) => e['name'] === 'point');
    const passes = (isObject(point?.['kit']) && Array.isArray(point['kit']['rules']) ? point['kit']['rules'] : []).filter(isObject).some((x) => x['rule'] === 'keyboard' && x['verdict'] === 'PASS');
    expect(passes, `without the plant, ${REGISTRY}'s point kind passes the kit's keyboard part: ${show(point?.['kit'], 600)}`).toBe(true);
    const refusal = sealRefusalOf(binOf('deep-show'), ['run', '--planted', PLANTED], `deep-show run --planted ${PLANTED}`);
    expect(refusal.registry, `the refusal names the registry ${REGISTRY}: ${show(refusal.raw)}`).toBe(REGISTRY);
    expect(refusal.entries.some((e) => word('point').test(e)), `the refusal names the kind point: ${show(refusal.raw)}`).toBe(true);
    expect(refusal.rules, `the refusal names the kit part keyboard: ${show(refusal.raw)}`).toContain('keyboard');
  }, TIMEOUT);
});
