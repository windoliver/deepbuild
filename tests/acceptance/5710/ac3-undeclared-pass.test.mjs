import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rustTestPassed, undeclaredTests } from './helpers.mjs';

test('AC3 #5710.9da31b5d a module that hands back on the first frame an operator pass it never declared is refused with undeclared_pass naming it', () => {
  const said = undeclaredTests();
  assert.ok(rustTestPassed(said, 'a_module_handing_back_an_operator_pass_it_never_declared_is_refused_naming_it_on_the_first_frame_5710_9da31b5d'), `deep-gpu's acceptance_5710_undeclared refuses op.sneak by name\n${said.slice(-6000)}`);
});

test('AC3 #5710.9da31b5d a module that hands back an undeclared pass after frames that drew is refused with undeclared_pass naming it', () => {
  const said = undeclaredTests();
  assert.ok(rustTestPassed(said, 'a_module_handing_back_an_undeclared_pass_after_frames_that_drew_is_refused_naming_it_5710_9da31b5d'), `deep-gpu's acceptance_5710_undeclared refuses op.late by name\n${said.slice(-6000)}`);
});
