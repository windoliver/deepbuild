import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ID, lint, mergeBase, names, plantedTree, treeAt } from './helpers.mjs';

const NINE = [
  ['crates/deep-app/src/pictures.rs', 'DECODED'],
  ['crates/deep-app/src/pictures.rs', 'MANIFESTS'],
  ['crates/deep-effects-render/src/scene.rs', 'SEEDED'],
  ['crates/deep-show/src/physics.rs', 'BAKED'],
  ['crates/deep-canvas-scene3d/src/memo.rs', 'Memo::ies'],
  ['crates/deep-show/src/film_operator.rs', 'CACHE'],
  ['crates/deep-effects-render/src/docops.rs', 'MARKS'],
  ['crates/deep-effects-render/src/frame.rs', 'HELD'],
  ['crates/deep-marks-render/src/raster.rs', 'SEEN'],
];

const PLANTED_STATIC = 'crates/deep-app/src/planted_3526.rs';
const STATIC_HOLDER = 'PLANTED_PICTURES_3526';
const STATIC_TEXT = [
  'use std::collections::HashMap;',
  'use std::sync::{LazyLock, Mutex};',
  '',
  `pub static ${STATIC_HOLDER}: LazyLock<Mutex<HashMap<String, Vec<u8>>>> = LazyLock::new(|| Mutex::new(HashMap::new()));`,
  '',
  'pub fn keep_picture_3526(hash: &str, pixels: Vec<u8>) {',
  `    ${STATIC_HOLDER}.lock().unwrap_or_else(|e| e.into_inner()).insert(hash.to_owned(), pixels);`,
  '}',
  '',
].join('\n');

const PLANTED_LEAK = 'crates/deep-effects-render/src/frame/planted_3526.rs';
const LEAK_FN = 'pass_label_3526';
const LEAK_TEXT = [
  `pub fn ${LEAK_FN}(item: &str) -> &'static str {`,
  '    Box::leak(format!("planted/{item}").into_boxed_str())',
  '}',
  '',
].join('\n');

const shown = (fails) => fails.map(({ path, line, message }) => `${path}:${line}: ${message}`).join('\n');

describe(`${ID.ac1} the cache lint finds a long-lived holder by its shape`, () => {
  test(`${ID.ac1} on the merge base the lint fails, naming each of the nine holders by file and name`, { timeout: 600_000 }, (t) => {
    const base = mergeBase();
    const run = lint(treeAt(t, base));
    console.log(`PROOF ${ID.ac1} the lint over the merge base ${base}:\n${run.output}`);
    assert.equal(run.status, 1, `over the merge base ${base} the lint fails:\n${run.output}`);
    const unnamed = NINE.filter(([path, name]) => !run.fails.some((fail) => fail.path === path && names(fail.message, name))).map(([path, name]) => `${path} ${name}`);
    assert.deepEqual(unnamed, [], `over the merge base ${base} a FAIL line names each holder at its file; these are not named:\n${unnamed.join('\n')}\nfound:\n${shown(run.fails)}`);
  });

  test(`${ID.ac1} on the change the lint passes and prints how many holders it found by shape and how many by name`, { timeout: 600_000 }, () => {
    const run = lint();
    console.log(`PROOF ${ID.ac1} the lint over the change:\n${run.output}`);
    assert.deepEqual(run.fails, [], `over the change the lint finds no holder without its bounds:\n${run.output}`);
    assert.equal(run.status, 0, run.output);
    assert.equal(run.passes.length, 1, `one PASS cache line:\n${run.output}`);
    const [line] = run.passes;
    const count = (how) => new RegExp(`(\\d[\\d,]*)\\D*?\\b${how}\\b`).exec(line)?.[1];
    assert.ok(count('by shape') !== undefined, `the PASS line gives how many holders were found by shape: ${line}`);
    assert.ok(count('by name') !== undefined, `the PASS line gives how many holders were found by name: ${line}`);
    assert.ok(Number(count('by shape').replaceAll(',', '')) > 0, `the lint found holders by shape: ${line}`);
  });

  test(`${ID.ac1} a planted static map with no declaration in crates/deep-app/src fails the lint, naming it`, { timeout: 600_000 }, (t) => {
    const run = lint(plantedTree(t, { [PLANTED_STATIC]: STATIC_TEXT, 'crates/deep-app/src/lib.rs': '\npub mod planted_3526;\n' }));
    console.log(`PROOF ${ID.ac1} the planted static:\n${run.output}`);
    assert.equal(run.status, 1, `the planted static ${STATIC_HOLDER} fails the lint:\n${run.output}`);
    const named = run.fails.filter((fail) => fail.path === PLANTED_STATIC && names(fail.message, STATIC_HOLDER));
    assert.equal(named.length, 1, `one FAIL line names ${STATIC_HOLDER} at ${PLANTED_STATIC}:\n${run.output}`);
  });

  test(`${ID.ac1} a planted Box::leak in a frame's path with no declaration fails the lint, naming it`, { timeout: 600_000 }, (t) => {
    const run = lint(plantedTree(t, { [PLANTED_LEAK]: LEAK_TEXT, 'crates/deep-effects-render/src/frame.rs': '\npub mod planted_3526;\n' }));
    console.log(`PROOF ${ID.ac1} the planted leak:\n${run.output}`);
    assert.equal(run.status, 1, `the planted Box::leak in ${LEAK_FN} fails the lint:\n${run.output}`);
    const named = run.fails.filter((fail) => fail.path === PLANTED_LEAK && [1, 2].includes(fail.line) && (names(fail.message, 'Box::leak') || names(fail.message, LEAK_FN)));
    assert.equal(named.length, 1, `one FAIL line names the leak in ${LEAK_FN} at ${PLANTED_LEAK}:1 or :2:\n${run.output}`);
  });
});
