import { expect, it } from 'vitest';
import { AC, failing, passing, roleItsOwnLookLacks, roleOnlyItsOwnLookHas, showsAfterADryRun, useDeepShow } from './helpers.ts';

useDeepShow();

it(`${AC[1]} a dry run of a document filled in a role only its own look has answers checked with the issues of the show, which is presented`, () => {
  expect(failing(roleOnlyItsOwnLookHas())).toEqual({});
});

it(`${AC[2]} a dry run of a document filled in a role its own look lacks answers refused with the issues of the show, after a document whose look has the role`, () => {
  expect(failing(roleItsOwnLookLacks())).toEqual({});
});

it(`${AC[3]} a show of a document that names no look gives the same outcome, issues and snapshot after a dry run of a document with a look of its own`, () => {
  expect(failing(showsAfterADryRun())).toEqual({});
});

it(`${AC[4]} the planted dry_run_in_held_look fails every case of the first two criteria`, () => {
  expect(passing({ ...roleOnlyItsOwnLookHas('dry_run_in_held_look'), ...roleItsOwnLookLacks('dry_run_in_held_look') })).toEqual([]);
});

it(`${AC[4]} the planted dry_run_keeps_look fails every case of the third criterion`, () => {
  expect(passing(showsAfterADryRun('dry_run_keeps_look'))).toEqual([]);
});
