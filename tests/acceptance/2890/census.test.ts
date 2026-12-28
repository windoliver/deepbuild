import { join } from 'node:path';
import { homedir } from 'node:os';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  CENSUS, FAMILIAR_FOLDER, FAMILIAR_LABEL, SCENE_FOLDER, SCENE_LABEL, REPO, STATES, blockedNamingFailures, census, classNames, clone, commitAll,
  failNamingFailures, sceneReference, sceneTree, obj, passFailures, plantListing, propertiesOf, readJson, recipeInputs, runScript, show, useTemp,
  writeJson, type JsonObject,
} from './helpers.ts';

const temp = useTemp();

const AC1 = '#2890.39b678b2';
describe(`${AC1} the engine's tool-word pack keeps a census of its class listing`, () => {
  it(`${AC1} every class name of the listing has exactly one row, the totals sum to the listing's length, mapped equals the three aliases, and --check passes with the pack's counts and scope`, () => {
    const ref = sceneReference();
    const c = ref.census;
    const listed = classNames(ref.listing);
    expect(listed.length, "the listing's classes array holds class names").toBeGreaterThan(0);
    const listedSet = new Set(listed);

    const count = new Map<string, number>();
    for (const r of c.rows) count.set(String(r['name']), (count.get(String(r['name'])) ?? 0) + 1);
    expect([...listedSet].filter((n) => count.get(n) !== 1).slice(0, 20).map((n) => `${n}: ${count.get(n) ?? 0} rows`), 'each class name has exactly one row').toEqual([]);
    expect([...count.keys()].filter((n) => !listedSet.has(n)), 'no row names a word that is no class of the listing').toEqual([]);
    expect(c.rows.filter((r) => !STATES.includes(r['state'] as never)).map((r) => show(r)), 'each row is mapped, refused or open').toEqual([]);

    const totals = obj(obj(c.census['totals'], 'census.totals')['names'], 'census.totals.names');
    for (const s of STATES) expect(totals[s], `totals.names.${s} counts the ${s} rows`).toBe(c.rows.filter((r) => r['state'] === s).length);
    expect(STATES.reduce((n, s) => n + Number(totals[s]), 0), "the name totals sum to the listing's length").toBe(listedSet.size);

    const aliases = Object.keys(obj(c.manifest['aliases'], 'the pack aliases')).sort();
    expect(aliases, "the pack's three aliases").toEqual(['MeshInstance3D', 'OmniLight3D', 'SpotLight3D']);
    expect(c.rows.filter((r) => r['state'] === 'mapped').map((r) => String(r['name'])).sort(), "the mapped rows are exactly pack.json's three aliases").toEqual(aliases);

    const first = obj(readJson(join(REPO, 'packs', 'scene_m-1.0.0', 'pack.json')), 'scene_m-1.0.0/pack.json');
    expect(first['census'], 'the pack at 1.0.0 names its census too').toBe('census.json');

    const r = runScript(CENSUS, ['--check'], REPO, homedir());
    expect(passFailures(r, 'census.mjs --check on the checkout'), 'the checkout').toEqual([]);
    const pass = r.lines.find((l) => l.startsWith('PASS census:')) ?? '';
    expect(pass.includes(SCENE_LABEL), `the PASS line names ${SCENE_LABEL}: ${pass.slice(0, 2000)}`).toBe(true);
    expect(pass.includes(String(c.census['scope'])), `the PASS line gives ${SCENE_LABEL}'s scope beside its counts: ${pass.slice(0, 2000)}`).toBe(true);
    expect(pass.includes(`${SCENE_LABEL} maps ${Number(totals['mapped'])} of ${listedSet.size}`), `the PASS line gives ${SCENE_LABEL}'s count as familiar@1's is given: ${pass.slice(0, 2000)}`).toBe(true);
  }, 600_000);
});

const AC2 = '#2890.4e4a1586';
describe(`${AC2} the census is checked against the pack and the listing`, () => {
  it(`${AC2} a planted alias with no row fails naming the word, and a planted reference with one added class fails naming the class`, () => {
    const ref = sceneReference();
    const t = sceneTree(temp(), ref);
    commitAll(t.tree);
    expect(passFailures(census(['--check'], t.tree, t.home), `census.mjs --check on a copy of ${SCENE_FOLDER}`), 'the copy').toEqual([]);

    const manifestFile = join(t.pack, 'pack.json');
    const manifest = obj(readJson(manifestFile), 'the copy pack.json');
    const word = 'PlantedEngineWord';
    const planted = clone(manifest);
    (planted['aliases'] as JsonObject)[word] = { target: 'scene_m.mesh_instance_3d@1', conversion: 'a planted alias of the #2890 acceptance tests' };
    writeJson(manifestFile, planted);
    expect(failNamingFailures(census(['--check'], t.tree, t.home), word, 'a planted alias with no row'), 'the planted alias').toEqual([]);
    writeJson(manifestFile, manifest);

    const added = 'PlantedClass2890';
    const listing = clone(ref.listing);
    (listing['classes'] as JsonObject[]).push({ name: added, is_refcounted: false, is_instantiable: true, inherits: 'Node3D', api_type: 'core' });
    plantListing(t, ref, listing);
    expect(failNamingFailures(census(['--check'], t.tree, t.home), added, 'a planted reference with one added class'), 'the planted class').toEqual([]);
  }, 600_000);
});

const AC3 = '#2890.ca2c0adf';
describe(`${AC3} a missing reference cache blocks this pack only`, () => {
  it(`${AC3} with the listing's cache removed the check reads BLOCKED for ${SCENE_LABEL}, never PASS, and ${FAMILIAR_LABEL} is still checked`, () => {
    const ref = sceneReference();
    const t = sceneTree(temp(), ref, { familiar: true });
    commitAll(t.tree);
    expect(passFailures(census(['--check'], t.tree, t.home), `census.mjs --check on a copy of ${SCENE_FOLDER} and ${FAMILIAR_FOLDER}`), 'the warm copy').toEqual([]);

    rmSync(join(t.home, '.deepbuild', 'fetched', ref.listingPath));
    const cold = census(['--check'], t.tree, t.home);
    expect(blockedNamingFailures(cold, SCENE_LABEL, `the copy with ${SCENE_LABEL}'s listing removed from the cache`), 'the removed cache').toEqual([]);
    expect(cold.lines.filter((l) => /^(BLOCKED|FAIL) census:/.test(l) && l.includes(FAMILIAR_LABEL)), `${FAMILIAR_LABEL}, whose cache is warm, is neither blocked nor failed`).toEqual([]);

    const familiarFile = join(t.familiar!, 'pack.json');
    const familiar = obj(readJson(familiarFile), 'the copy familiar pack.json');
    const word = 'PlantedFamiliarWord';
    (familiar['aliases'] as JsonObject)[word] = { target: 'familiar.box@1', conversion: 'a planted alias of the #2890 acceptance tests' };
    writeJson(familiarFile, familiar);
    const both = census(['--check'], t.tree, t.home);
    expect(blockedNamingFailures(both, SCENE_LABEL, `the cold copy with a planted ${FAMILIAR_LABEL} alias`), 'still blocked').toEqual([]);
    expect(failNamingFailures(both, word, `the cold copy with a planted ${FAMILIAR_LABEL} alias`), `${FAMILIAR_LABEL} is still checked`).toEqual([]);
  }, 600_000);
});

const AC5 = '#2890.3685e424';
describe(`${AC5} each mapped class's properties have parameter rows`, () => {
  it(`${AC5} a parameter row exists for each property of the three mapped classes, mapped where the recipe has that input and open or refused otherwise; a planted recipe that drops a mapped input fails naming the property`, () => {
    const ref = sceneReference();
    const c = ref.census;
    const aliases = obj(c.manifest['aliases'], 'the pack aliases');
    const problems: string[] = [];
    for (const [word, alias] of Object.entries(aliases)) {
      const props = propertiesOf(ref.listing, word);
      if (!props.length) problems.push(`${word} has no properties in the listing`);
      const inputs = new Set(recipeInputs(SCENE_FOLDER, c.manifest, String(obj(alias, word)['target'])));
      const rows = c.params.filter((r) => r['name'] === word);
      for (const p of props) {
        const hits = rows.filter((r) => r['param'] === p);
        if (hits.length !== 1) { problems.push(`${word}.${p} has ${hits.length} parameter rows`); continue; }
        const state = String(hits[0]!['state']);
        if (inputs.has(p) && state !== 'mapped') problems.push(`${word}.${p} is a recipe input and its row is ${state}, not mapped`);
        if (!inputs.has(p) && state !== 'open' && state !== 'refused') problems.push(`${word}.${p} is no recipe input and its row is ${state}, not open or refused`);
      }
      for (const r of rows) if (!props.includes(String(r['param']))) problems.push(`${word}.${String(r['param'])} has a row and is no property of ${word}`);
    }
    for (const r of c.params) if (!(String(r['name']) in aliases)) problems.push(`a parameter row names ${String(r['name'])}, which no alias maps`);
    expect(problems.slice(0, 40), "the parameter rows are each mapped class's properties, mapped exactly where a recipe input carries one").toEqual([]);
    const totals = obj(obj(c.census['totals'], 'census.totals')['params'], 'census.totals.params');
    for (const s of STATES) expect(totals[s], `totals.params.${s} counts the ${s} parameter rows`).toBe(c.params.filter((r) => r['state'] === s).length);
    expect(c.params.some((r) => r['name'] === 'OmniLight3D' && r['param'] === 'light_intensity_lumens' && r['state'] === 'mapped'), 'OmniLight3D.light_intensity_lumens, an input of its recipe, is mapped').toBe(true);

    const t = sceneTree(temp(), ref);
    commitAll(t.tree);
    expect(passFailures(census(['--check'], t.tree, t.home), `census.mjs --check on a copy of ${SCENE_FOLDER}`), 'the copy').toEqual([]);
    const word = 'OmniLight3D';
    const property = 'light_intensity_lumens';
    const recipeFile = join(t.pack, String(obj(c.manifest['recipes'], 'recipes')[String(obj(aliases[word], word)['target'])]));
    const recipe = JSON.parse(readFileSync(recipeFile, 'utf8')) as JsonObject;
    delete (recipe['inputs'] as JsonObject)[property];
    writeFileSync(recipeFile, `${JSON.stringify(recipe, null, 2)}\n`);
    expect(failNamingFailures(census(['--check'], t.tree, t.home), property, `${word}'s recipe with its mapped input ${property} dropped`), 'the planted recipe').toEqual([]);
  }, 600_000);
});
