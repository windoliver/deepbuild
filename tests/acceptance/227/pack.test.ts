import { describe, expect, it } from 'vitest';
import {
  AC, KIT, KIT_PINNED, LAYOUTS, OWN, PETERSEN, PLANTED_ENTRIES, SEED, TIMEOUT, arr, brief, corners, docId, evalAt, film, graphBytes, graphItem, isObject, kitAdmitsAll,
  kitOf, kitProblems, layoutPack, layoutsListed, mentions, none, obj, packAt, packRow, placeProblems, placed, present, presented, radial, ranInNode, refusalFailures,
  rowPlaces, rowsIn, run, rustNaming, scenario, startup, str, useFolders, useShow, type Fault, type JsonObject,
} from './helpers.ts';

const show = useShow();
const folder = useFolders();
const DOC = docId(6);
const KIT_BYTES = graphBytes(KIT, { pinned: KIT_PINNED });

async function kitBroken(fault?: Fault): Promise<string[]> {
  const program = radial(fault).bytes;
  const [once, twice] = [await ranInNode(program, KIT_BYTES), await ranInNode(program, KIT_BYTES)];
  const rows = rowsIn(once, `radial${fault ? `, ${fault}` : ''} on the kit's graph`);
  const pinned = rows.node.indexOf(3);
  return [
    ...(once.equals(twice) ? [] : ['same_bytes']),
    ...(rows.x[pinned] === KIT_PINNED['d']![0] && rows.y[pinned] === KIT_PINNED['d']![1] ? [] : ['pinned_kept']),
    ...(rows.node.length === 5 && [...rows.x, ...rows.y].every((v) => Number.isFinite(v)) ? [] : ['finite']),
  ];
}
const graphDigest = (schedule: JsonObject, what: string): string =>
  str(obj(obj(schedule['interfaces'], `${what}: interfaces`)['graph@1'], `${what}: interfaces.graph@1`)['digest'], `${what}: graph@1's digest`);

describe(`${AC[6]} a pack adds a layout as a gen@1 provider, and the layout kit refuses its planted layouts`, () => {
  it(`${AC[6]} a test pack's layout acme.radial installs with no graph-module change, passes the layout kit at pack check and lays out the Petersen graph, and graph's interface digest is the same with the pack and without it`, async () => {
    expect(await kitBroken(), 'the fixture: radial breaks no rule of the layout kit on the kit\'s own graph').toEqual([]);
    const acme = layoutPack(folder(), 'acme', 'acme', radial());
    const wheel = film('The Petersen graph by acme.radial', [graphItem('g', PETERSEN, { algo: acme.entry, seed: SEED })], { packs: [packAt(acme)] });
    const [before, installed, packs, after, registries, shown, frame] = run(show(), scenario(folder(), [
      { call: 'schedule' }, { call: 'install_pack', id: acme.id, dir: acme.dir }, { call: 'packs' }, { call: 'schedule' }, { call: 'registries' },
      present(DOC, wheel), evalAt(DOC, 0, ['g']),
    ]));
    expect(installed, 'install_pack answers').toBeDefined();
    const row = packRow(packs!, acme);
    expect([row.state, row.errors], `${packAt(acme)} installs with no error: ${brief(row.raw ?? null)}`).toEqual(['installed', []]);
    expect(rustNaming(acme.entry), 'no Rust source under crates/ names acme.radial: the layout is the pack\'s data').toEqual([]);
    expect(graphDigest(after!, 'the schedule after the install'), 'graph@1\'s interface digest is the same with the pack and without it').toBe(graphDigest(before!, 'the schedule before the install'));

    const { row: registry, entries } = layoutsListed(registries!);
    expect(registry['owner'], `${LAYOUTS} is declared by graph`).toBe('graph');
    expect(arr(registry['fill'], `${LAYOUTS}: fill`), `${LAYOUTS} is filled by graph, first-party packs and packs`).toEqual(expect.arrayContaining(['module', 'first_party_pack', 'pack']));
    none(OWN.filter((name) => !entries.some((e) => e.name === name)).map((name) => `${LAYOUTS} doesn't list graph's own ${name}`), 'graph\'s own code fills layered, tree, treemap, grid and pinned');
    const listed = entries.find((e) => e.name === acme.entry);
    expect([listed?.origin, listed?.value['provider']], `${acme.entry} is listed as a pack's entry naming its provider`).toEqual(['pack', 'radial']);
    none(kitProblems(listed, acme.entry), 'acme.radial passes the layout kit at pack check');

    presented(shown!, 'the Petersen graph laid out by acme.radial');
    const written = rowPlaces(rowsIn(await ranInNode(radial().bytes, graphBytes(PETERSEN)), 'radial on the Petersen graph'), PETERSEN, 'radial on the Petersen graph');
    expect(new Set(Object.values(written).map((b) => `${b[0]} ${b[1]}`)).size, 'the fixture: radial gives each of the Petersen graph\'s 10 nodes a place of its own').toBe(10);
    none(placeProblems(placed(frame!, 'g', PETERSEN, 'the Petersen graph laid out by acme.radial'), corners(written), 1e-9, 'acme.radial'),
      'the document draws the Petersen graph where the pack\'s program puts it, given the graph\'s node and edge columns in stable-ID order');
  }, TIMEOUT);

  it(`${AC[6]} the kit refuses a planted layout that moves a pinned node and one that writes NaN for an isolated node, each naming the entry`, async () => {
    expect([await kitBroken('moves_pinned'), await kitBroken('nan_isolated')], 'the fixtures: each planted program breaks its one rule on the kit\'s own graph').toEqual([['pinned_kept'], ['finite']]);
    const wrong = [
      { pack: layoutPack(folder(), 'test', 'shove', radial('moves_pinned')), rule: 'pinned_kept' },
      { pack: layoutPack(folder(), 'test', 'hollow', radial('nan_isolated')), rule: 'finite' },
    ];
    const [packs, registries] = run(show(), scenario(folder(), [{ call: 'packs' }, { call: 'registries' }], { packs: wrong.map((w) => w.pack) }));
    const { row: registry, entries } = layoutsListed(registries!);
    const failures: string[] = [];
    for (const { pack, rule } of wrong) {
      const row = packRow(packs!, pack);
      if (row.state !== 'refused') failures.push(`${packAt(pack)} is ${row.state} at its pack check, not refused`);
      if (!row.errors.some((i) => mentions(i, LAYOUTS) && mentions(i, pack.entry) && mentions(i, rule))) failures.push(`${packAt(pack)}'s refusal doesn't name ${LAYOUTS}, the entry ${pack.entry} and the rule ${rule}: ${brief(row.raw ?? null)}`);
      if (entries.some((e) => e.name === pack.entry)) failures.push(`${LAYOUTS} lists ${pack.entry}, an entry the kit refuses`);
    }
    const planted = arr(registry['planted'], `${LAYOUTS}: planted`).filter(isObject);
    for (const p of PLANTED_ENTRIES) {
      const entry = planted.find((x) => x['name'] === p.name);
      if (!entry) { failures.push(`${LAYOUTS} lists no planted entry ${p.name}; it lists ${planted.map((x) => brief(x['name'])).join(', ') || 'none'}`); continue; }
      const kit = kitOf(entry['result'], `the planted ${p.name}'s kit result`);
      const failed = kit.rules.filter((r) => r.verdict === 'FAIL');
      if (kit.verdict !== 'FAIL' || failed.length !== 1 || failed[0]!.rule !== p.rule) failures.push(`the planted ${p.name} doesn't fail the rule ${p.rule} alone: ${brief(kit.raw, 500)}`);
      else if (!failed[0]!.message.includes(p.name)) failures.push(`the rule ${p.rule}'s failure on the planted ${p.name} doesn't name the entry: ${JSON.stringify(failed[0]!.message)}`);
    }
    none(failures, 'the layout kit refuses each planted layout, naming the entry');
    none(refusalFailures(startup(show(), kitAdmitsAll(LAYOUTS)), { reasons: ['kit_admits_planted'], registry: LAYOUTS, entries: ['moves_pinned', 'nan_isolated'] }),
      'a kit that admits every layout is refused at the seal, naming the registry and its planted entries');
  }, TIMEOUT);
});
