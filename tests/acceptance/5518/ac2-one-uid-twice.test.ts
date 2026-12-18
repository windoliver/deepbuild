import { it } from 'vitest';
import { TIMEOUT, build, checkoutOf, openHostWithTheEngine } from '../5965/helpers.ts';
import { hashesOf } from '../5965/projects.ts';
import { expectTheTwoOwnersRefused } from './helpers.ts';
import { projectWithOneUidTwice } from './projects.ts';

it('#5518.121219c8 a second resource with the first one\'s UID is refused before any step, naming the UID and both owners in sorted order', async () => {
  const opened = await openHostWithTheEngine();
  const checkout = checkoutOf(projectWithOneUidTwice());
  const before = hashesOf(checkout);
  expectTheTwoOwnersRefused(opened, await build(opened, checkout), checkout, before);
}, TIMEOUT);
