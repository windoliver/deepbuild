import assert from 'node:assert/strict';
import test from 'node:test';
import { moduleMarkAndModifierNames, namesFoundIn, rustFiles } from '../1895/helpers.mjs';

test('#1895.5d8cbc5f crates/deep-canvas/src names no mark or modifier a module crate registers', () => {
  const found = namesFoundIn(rustFiles('crates/deep-canvas/src'), moduleMarkAndModifierNames());
  assert.deepEqual(found, [], `the canvas core names module crates' marks or modifiers:\n${found.join('\n')}`);
});

test('1895 planted case: a scene3d mark name planted in crates/deep-canvas/src is found', () => {
  const planted = { path: 'crates/deep-canvas/src/registry/planted.rs', text: 'pub const PLANTED: &str = "mark.sphere@1";\n' };
  const found = namesFoundIn([...rustFiles('crates/deep-canvas/src'), planted], moduleMarkAndModifierNames());
  assert.ok(found.includes(`${planted.path}:1: mark.sphere`), `the planted name was not found:\n${found.join('\n')}`);
});

test('1895 planted case: a modifier name planted in crates/deep-canvas/src is found', () => {
  const planted = { path: 'crates/deep-canvas/src/planted.rs', text: 'fn m() -> &\'static str {\n    "mod.subdivide@1"\n}\n' };
  assert.deepEqual(namesFoundIn([planted], moduleMarkAndModifierNames()), [`${planted.path}:2: mod.subdivide`]);
});
