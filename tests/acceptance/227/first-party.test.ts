import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BARE_FROM_ANY_PACK, FIRST_PARTY, LAYOUTS, NETWORK, NETWORK_AT, SEED, SIX, TIMEOUT, brief, circleProblems, docId, errors, evalAt, film, graphItem, isObject,
  kitProblems, layoutsListed, mentions, networkManifest, none, obj, packAt, packRow, placed, present, presented, run, scenario, useFolders, useShow,
  type JsonObject, type JsonValue, type Pack,
} from './helpers.ts';

const show = useShow();
const folder = useFolders();
const [PINNING, BARE] = [docId(9), docId(90)];
const ring = (packs: string[]): JsonObject => film('Six on a ring', [graphItem('g', SIX, { algo: 'circular', seed: SEED, spacing: { node: 40 } })], { packs });

function copied(root: string): Pack {
  networkManifest();
  const dir = join(root, 'network-1.0.0');
  cpSync(NETWORK.dir, dir, { recursive: true });
  return { ...NETWORK, dir };
}
function oneByteChanged(root: string): Pack {
  const pack = copied(root);
  const path = join(pack.dir, 'pack.json');
  const shipped = readFileSync(path);
  const manifest = networkManifest();
  for (const found of shipped.toString('latin1').matchAll(/"description"\s*:\s*"/g)) {
    let at = found.index + found[0].length;
    while (at < shipped.length && !/[a-z]/.test(String.fromCharCode(shipped[at]!))) at++;
    const changed = Buffer.from(shipped);
    changed[at] = shipped[at] === 0x78 ? 0x79 : 0x78;
    let read: JsonValue;
    try { read = JSON.parse(changed.toString('utf8')) as JsonValue; } catch { continue; }
    if (!isObject(read) || read['description'] === manifest['description'] || JSON.stringify({ ...read, description: manifest['description'] ?? null }) !== JSON.stringify(manifest)) continue;
    writeFileSync(path, changed);
    return pack;
  }
  return expect.fail('the shipped manifest holds a description one byte of which can change');
}
function refusal(packs: JsonObject, registries: JsonObject, changed: Pack): string[] {
  const row = packRow(packs, changed);
  const out = row.state === 'refused' ? [] : [`${packAt(changed)} with one byte of its description changed is ${row.state} at its pack check, not refused`];
  if (!row.errors.some((i) => isObject(i['actual']) && i['actual']['entry'] === 'circular' && mentions(i, 'network.circular'))) out.push(`no error names the entry circular and the network.circular it must take: ${brief(row.raw ?? null)}`);
  if (layoutsListed(registries).entries.some((e) => e.name === 'circular')) out.push(`${LAYOUTS} lists circular, a bare name from a pack the build doesn't ship`);
  return out;
}

describe(`${AC[9]} a bare name is the first-party pack's, matched by its manifest's digest`, () => {
  it(`${AC[9]} the first-party layout pack's circular entry is admitted under that bare name, and algo: circular resolves to it`, () => {
    const [packs, registries, shown, resolved, frame, unpinned] = run(show(), scenario(folder(), [
      { call: 'packs' }, { call: 'registries' }, present(PINNING, ring([NETWORK_AT])), { call: 'resolve', doc: PINNING, registry: LAYOUTS, name: 'circular' },
      evalAt(PINNING, 0, ['g']), present(BARE, ring([])),
    ], { packs: [NETWORK] }));
    const row = packRow(packs!, NETWORK);
    expect([row.state, row.errors], `${NETWORK_AT} installs with no error: ${brief(row.raw ?? null)}`).toEqual(['installed', []]);
    const { entries } = layoutsListed(registries!);
    none(FIRST_PARTY.flatMap((name) => {
      const e = entries.find((x) => x.name === name);
      return [...kitProblems(e, name), ...(e && e.origin !== 'first_party' ? [`${name} is listed with origin ${e.origin}, not first_party`] : [])];
    }), 'circular, shell, spiral, force, stress, spectral and bipartite are admitted under their bare names, each passing the layout kit');
    const circular = entries.find((e) => e.name === 'circular')!;
    expect([circular.pack, circular.value['provider']], 'circular is the first-party pack\'s entry, naming its provider').toEqual([NETWORK_AT, 'circular']);
    expect(entries.map((e) => e.name), 'spectral_reversed is a provider with no entry').not.toContain('spectral_reversed');

    presented(shown!, 'a document that pins the pack and writes algo: circular');
    const entry = obj(resolved!['entry'], `resolve of circular through the document's packs: ${brief(resolved)}`);
    expect([entry['name'], entry['registry'], entry['origin'], entry['pack']], 'algo: circular resolves to the first-party pack\'s entry').toEqual(['circular', LAYOUTS, 'first_party', NETWORK_AT]);
    none(circleProblems(placed(frame!, 'g', SIX, 'the six-node graph laid out circular'), SIX, 40), 'and the graph is laid out by it');
    expect([unpinned!['outcome'], errors(unpinned!).map((i) => i['code'])], `the control: with no pack pinned, algo: circular names no entry: ${brief(unpinned)}`).toEqual(['refused', ['layout.algo_unsupported']]);
  }, TIMEOUT);

  it(`${AC[9]} the same manifest with one byte of its description changed, under the same owner name, is refused naming circular and the network.circular it must take`, () => {
    const same = copied(folder());
    const [control] = run(show(), scenario(folder(), [{ call: 'packs' }], { packs: [same] }));
    expect(packRow(control!, same).state, 'the control: the shipped manifest, copied byte for byte into another folder, installs under its bare names').toBe('installed');
    const changed = oneByteChanged(folder());
    const [packs, registries] = run(show(), scenario(folder(), [{ call: 'packs' }, { call: 'registries' }], { packs: [changed] }));
    none(refusal(packs!, registries!, changed), 'the changed manifest takes no bare name');
  }, TIMEOUT);

  it(`${AC[9]} a planted check that admits bare names from any pack fails: under it the changed manifest installs and takes circular`, () => {
    const changed = oneByteChanged(folder());
    const [packs, registries] = run(show(), scenario(folder(), [{ call: 'packs' }, { call: 'registries' }], { packs: [changed], planted: BARE_FROM_ANY_PACK }));
    const found = refusal(packs!, registries!, changed);
    expect(packRow(packs!, changed).state, `under ${BARE_FROM_ANY_PACK} the changed manifest installs`).toBe('installed');
    expect(found.some((f) => f.includes('circular')), `the check of the changed manifest fails under the plant, naming circular: ${brief(found)}`).toBe(true);
  }, TIMEOUT);
});
