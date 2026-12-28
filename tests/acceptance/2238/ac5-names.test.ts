import { describe, expect, test } from 'vitest';
import {
  AC, DROP_STEPS, DROP_TILE, RAY_DOWN, TIMEOUT, ask, bake, ballDrop, dropRead, prebuild, query, rayRead, scratch, show, showRow, type Planted,
} from './helpers.ts';

prebuild(['release']);

const PLANTED: Planted = 'seam_contacts_name_first_part';
const store = scratch();
const CALLS = [bake(ballDrop(), DROP_STEPS, { store, read: ['ball'] }), query(ballDrop(), DROP_STEPS, store, RAY_DOWN)];

describe(`${AC[5]} a contact and a ray on the tiled floor name the tile touched`, () => {
  test(`${AC[5]} a ball dropped on the 17th tile writes a contact_begin naming shape use ${DROP_TILE}, and a ray straight down at that tile's centre returns the same shape use`, () => {
    const run = ask(CALLS);
    expect(run.problem, `${run.what} answers`).toBe('');
    const drop = dropRead(run.replies[0]!, 'the ball on the 17th tile');
    const ray = rayRead(run.replies[1]!, 'the ray at the 17th tile\'s centre');
    console.log(`contact: ${drop.row ? showRow(drop.row) : 'none'}; ray: ${show(ray.uses)}`);
    const failures = [...drop.failures, ...ray.failures];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[5]} a planted wrapper that names the compound's first part for every contact fails, naming the occurrence`, () => {
    const run = ask([bake(ballDrop(), DROP_STEPS, { read: ['ball'] })], PLANTED);
    expect(run.problem, `${run.what} answers`).toBe('');
    const drop = dropRead(run.replies[0]!, `the ball on the 17th tile under ${PLANTED}`);
    console.log(drop.failures.join('\n'));
    expect(drop.row, `a contact_begin between ball and floor is written under ${PLANTED}`).not.toBeNull();
    expect(drop.failures.some((f) => f.includes(showRow(drop.row!))), `a failure names the occurrence:\n  ${drop.failures.join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
