import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogCrates, HOSTS, hostModuleLists, hostSources, rustFiles, setNamesMissingFrom, SHIPPED_CRATES } from '../1895/helpers.mjs';

test('#1895.3536550c no host lists two or more shipped canvas modules itself', () => {
  const lists = hostModuleLists(hostSources());
  assert.deepEqual(lists, [], `deep-show, deep-gpu-layer or deep-player hold a list of shipped modules of their own:\n${lists.join('\n')}`);
});

test('#1895.3536550c one catalog crate every host depends on carries every shipped module crate and names the sets core, r1, r2, full, figure and game2d', () => {
  const catalogs = catalogCrates();
  assert.equal(catalogs.length, 1, `crates all of ${HOSTS.join(', ')} depend on that depend on every shipped module crate: ${JSON.stringify(catalogs)}`);
  const missing = setNamesMissingFrom(rustFiles(`crates/${catalogs[0]}/src`));
  assert.deepEqual(missing, [], `the catalog ${catalogs[0]} names no set called ${missing.join(', ')}`);
});

test('1895 planted case: a second list of shipped modules planted in a host is found', () => {
  const planted = {
    path: 'crates/deep-gpu-layer/src/planted.rs',
    text: 'pub fn planted() -> Vec<Module> {\n    vec![\n        deep_canvas_marks::modules::text(),\n        deep_canvas_graph::module::module(),\n    ]\n}\n',
  };
  const lists = hostModuleLists([...hostSources(), planted]);
  assert.ok(lists.some((l) => l.startsWith(`${planted.path}:2:`)), `the planted list was not found:\n${lists.join('\n')}`);
});

test('1895 planted case: a host off the catalog, or a catalog missing a module crate, leaves no catalog', () => {
  const withCatalog = new Set(['deep-canvas', 'deep-canvas-marks', 'deep-catalog-planted']);
  const offCatalog = new Set(['deep-canvas', 'deep-canvas-marks']);
  const full = () => new Set(SHIPPED_CRATES);
  assert.deepEqual(catalogCrates({ hostDeps: [withCatalog, withCatalog, withCatalog], depsOf: full }), ['deep-catalog-planted']);
  assert.deepEqual(catalogCrates({ hostDeps: [withCatalog, withCatalog, offCatalog], depsOf: full }), []);
  const short = () => new Set(SHIPPED_CRATES.filter((c) => c !== 'deep-canvas-vector'));
  assert.deepEqual(catalogCrates({ hostDeps: [withCatalog, withCatalog, withCatalog], depsOf: short }), []);
});

test('1895 planted case: a catalog that names no game2d set is refused', () => {
  const planted = [{ path: 'crates/planted/src/lib.rs', text: 'pub const SETS: &[&str] = &["core", "r1", "r2", "full", "figure"];\n' }];
  assert.deepEqual(setNamesMissingFrom(planted), ['game2d']);
});
