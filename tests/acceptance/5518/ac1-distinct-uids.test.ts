import { it } from 'vitest';
import { TIMEOUT, build, checkoutOf, openHostWithTheEngine } from '../5965/helpers.ts';
import { expectBothScenesReadTheFirstValue } from './helpers.ts';
import { projectWithTwoUids } from './projects.ts';

it('#5518.9977fc02 two resources with their own UIDs and the same subresource number build, and the two scenes that refer to the first UID read its value', async () => {
  const opened = await openHostWithTheEngine();
  expectBothScenesReadTheFirstValue(opened, await build(opened, checkoutOf(projectWithTwoUids())));
}, TIMEOUT);
