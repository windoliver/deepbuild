import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { importAsTheAuthor, tempFolder } from '../5965/engine.ts';
import { TIMEOUT, build, checkoutOf, openHostWithTheEngine } from '../5965/helpers.ts';
import { PROJECT, hashesOf, writeFiles } from '../5965/projects.ts';
import { expectBothScenesReadTheFirstValue, expectTheTwoOwnersRefused } from './helpers.ts';
import { SECOND, SECOND_WITH_ITS_OWN_UID, projectWithOneUidTwice, projectWithTwoUids } from './projects.ts';

it('#5518.39387be4 files written in reverse order beside the author\'s old cache give the same refusal, and correcting the one declaration builds with both references resolved', async () => {
  const opened = await openHostWithTheEngine();
  importAsTheAuthor(writeFiles(join(tempFolder('author'), PROJECT), projectWithTwoUids()), opened.home);
  const files = projectWithOneUidTwice();
  const checkout = checkoutOf(files, Object.keys(files).reverse());
  const before = hashesOf(checkout);
  expectTheTwoOwnersRefused(opened, await build(opened, checkout), checkout, before);

  writeFileSync(join(checkout, PROJECT, SECOND), SECOND_WITH_ITS_OWN_UID);
  expectBothScenesReadTheFirstValue(opened, await build(opened, checkout));
}, TIMEOUT);
