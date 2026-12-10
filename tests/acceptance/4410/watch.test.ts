import { test } from 'vitest';
import { AC1, AC4, DOCS, TEST_MS, WatchingShow, documentFileIn, expectInitialResult, expectOneResultPerSaveOnceStopped, expectUpdatedResultWithin, figureCaptioned, saveByRenameOver, saveInPlace, useLiveHub } from './helpers.ts';

const live = useLiveHub();

test(`${AC1} ${AC4} deep show --watch --json emits one presented result for the initial file, then an updated one within 500 ms of each in-place write of the file, and keeps watching`, async () => {
  const { tmp, home } = live();
  const file = documentFileIn(tmp, 'in-place', figureCaptioned('Ready for review'));
  const watch = WatchingShow.start(home, DOCS.inPlace, file);
  const first = await expectInitialResult(watch);
  const second = await expectUpdatedResultWithin(watch, first, saveInPlace(file, figureCaptioned('Waiting on review')), 'first in-place write');
  await expectUpdatedResultWithin(watch, second, saveInPlace(file, figureCaptioned('Approved for release')), 'second in-place write');
  await expectOneResultPerSaveOnceStopped(watch, 3);
}, TEST_MS);

test(`${AC1} ${AC4} deep show --watch --json emits one presented result for the initial file, then an updated one within 500 ms of each atomic save that renames a new file over it, and keeps watching`, async () => {
  const { tmp, home } = live();
  const file = documentFileIn(tmp, 'renamed', figureCaptioned('Ready for review'));
  const watch = WatchingShow.start(home, DOCS.renamed, file);
  const first = await expectInitialResult(watch);
  const second = await expectUpdatedResultWithin(watch, first, saveByRenameOver(file, figureCaptioned('Waiting on review')), 'first rename-over-file save');
  await expectUpdatedResultWithin(watch, second, saveByRenameOver(file, figureCaptioned('Approved for release')), 'second rename-over-file save');
  await expectOneResultPerSaveOnceStopped(watch, 3);
}, TEST_MS);
