import { beforeAll, describe, expect, it } from 'vitest';
import { SCRIPT_PROPERTY, SCRIPT_SIZE, TILESETS, expectedScriptTable, flipsMap, scriptMap, tilesetImage } from './fixtures.ts';
import {
  AC, TIMEOUT, check, done, errorsOf, events, firstCellDiff, fragmentDoc, isObj, jsonOutput, layerTables, openWorld, outputsOf, plant, readGrid, runMap, said, sha256, show, stored, word, type Line, type World,
} from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);
const must = <T>(v: T | string, what: string): T => { expect(typeof v === 'string' ? v : '', what).toBe(''); return v as T; };
const images = () => ({ 'ground.png': tilesetImage(TILESETS[0]!), 'props.png': tilesetImage(TILESETS[1]!) });
const DOC_EVENTS = /^(doc\.|canvas\.)/;

function assetItems(doc: Line, sha: string): string[] {
  const names = Object.entries(isObj(doc['assets']) ? doc['assets'] : {}).filter(([, a]) => isObj(a) && a['sha256'] === sha).map(([id]) => id);
  return Object.entries(isObj(doc['items']) ? doc['items'] : {}).filter(([, item]) => names.some((n) => JSON.stringify(item).includes(JSON.stringify(n)))).map(([id]) => id);
}

describe(`${AC[2]} a tile map's fragment changes nothing until a patch shows it; a script property comes back as an issue naming it; an output an item names before its checks run is refused naming the item`, () => {
  it('the import adds no document event to the record, its fragment by hash passes the document check, and the same fragment naming an atlas no check has passed is refused naming its item', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const before = (await events(world)).filter((e) => DOC_EVENTS.test(String(e.kind))).length;
    const ran = must(await runMap(world, { name: 'flips.tmx', bytes: flipsMap() }, images()), 'a reply');
    expect(done(ran.outcome), `the import is done: ${ran.outcome.text.slice(0, 900)}`).toBe(true);
    const fragment = must(jsonOutput(world, ran.outcome, 'fragment'), 'its fragment');
    const after = (await events(world)).filter((e) => DOC_EVENTS.test(String(e.kind))).length;
    expect(after, 'the import shows nothing: the record gains no document or canvas event').toBe(before);
    expect(stored(world, outputsOf(ran.outcome)['fragment']!)?.length ?? 0, 'the fragment is kept by hash').toBeGreaterThan(0);
    const doc = fragmentDoc(fragment);
    const reply = must(check(world, doc), 'the check answers');
    expect(errorsOf(reply), `the fragment laid in a document passes the document check: ${show(reply['issues'], 1500)}`).toEqual([]);
    const atlas = Object.entries(isObj(doc['assets']) ? doc['assets'] : {}).find(([, a]) => isObj(a) && typeof a['sha256'] === 'string' && stored(world, String(a['sha256']))?.subarray(1, 4).toString('latin1') === 'PNG');
    expect(atlas, `the fragment names an atlas image held in the store: ${show(doc['assets'], 600)}`).toBeDefined();
    const [atlasId, atlasAsset] = atlas!;
    const naming = assetItems(doc, String((atlasAsset as Line)['sha256']));
    expect(naming.length, `an item of the fragment names the atlas ${atlasId}`).toBeGreaterThan(0);
    const unchecked = sha256(tilesetImage(TILESETS[0]!, 'fresh'));
    expect(stored(world, unchecked), 'the unchecked atlas is in no store').toBeNull();
    const early = { ...doc, assets: { ...(doc['assets'] as Line), [atlasId]: { ...(atlasAsset as Line), sha256: unchecked } } };
    const refused = must(check(world, early), 'the check answers');
    const errors = errorsOf(refused);
    expect(refused['ok'] === true || errors.length === 0, `the document whose item names an output before its checks is refused: ${show(refused, 900)}`).toBe(false);
    expect(naming.some((id) => word(JSON.stringify(errors), id)), `the refusal names the item, one of ${naming.join(', ')}: ${show(errors, 1200)}`).toBe(true);
  }, TIMEOUT);

  it('script.tmx imports with an issue naming onEnter and its text nowhere as code; planted drops_script_issue fails the kind\'s qualification naming onEnter and isn\'t listed', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const ran = must(await runMap(world, { name: 'script.tmx', bytes: scriptMap() }, { 'ground.png': tilesetImage(TILESETS[0]!) }), 'a reply');
    expect(done(ran.outcome), `the map that carries a script property imports: ${ran.outcome.text.slice(0, 900)}`).toBe(true);
    const tables = must(layerTables(world, ran.outcome), 'its tables');
    const got = must(readGrid(tables['ground']?.bytes ?? Buffer.alloc(0), SCRIPT_SIZE.w, SCRIPT_SIZE.h), 'the ground table as cells');
    expect(firstCellDiff(got, expectedScriptTable(), 'ground'), 'its one layer cell for cell').toBe('');
    const report = must(jsonOutput(world, ran.outcome, 'report'), 'its report');
    const issues = Array.isArray(report['issues']) ? (report['issues'] as unknown[]) : [];
    expect(issues.some((i) => word(JSON.stringify(i), SCRIPT_PROPERTY.name)), `an issue names the property ${SCRIPT_PROPERTY.name}: ${show(report, 900)}`).toBe(true);
    const fragment = must(jsonOutput(world, ran.outcome, 'fragment'), 'its fragment');
    expect(JSON.stringify(fragment), 'the script\'s text is nowhere in the fragment').not.toContain('tiled.trigger');
    const p = await plant(world, 'drops_script_issue');
    expect(p.problem).toBe('');
    expect(p.control?.code, `the right importer through the planted entry installs: ${said(p.control).slice(-800)}`).toBe(0);
    expect(p.controlListed, 'and deep_job lists it').toBe(true);
    expect(p.install?.code, `the planted importer that drops the script issue is refused at install: ${said(p.install).slice(-800)}`).not.toBe(0);
    expect(word(said(p.install), SCRIPT_PROPERTY.name), `the refusal names ${SCRIPT_PROPERTY.name}: ${said(p.install).slice(-1200)}`).toBe(true);
    expect(p.listed, 'and deep_job doesn\'t list it').not.toContain(p.tool);
  }, TIMEOUT);
});
