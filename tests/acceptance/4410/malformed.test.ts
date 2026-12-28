import { expect, test } from 'vitest';
import { AC2, DOCS, LATE_REPLY_MS, TEST_MS, WatchingShow, documentFileIn, expectInitialResult, expectOneResultPerSaveOnceStopped, expectUpdatedResult, figureCaptioned, saveInPlace, useLiveHub } from './helpers.ts';

const live = useLiveHub();

test(`${AC2} a malformed save during deep show --watch prints an error on stderr and no result, the process stays alive, and the next valid save emits a passing result`, async () => {
  const { tmp, home } = live();
  const file = documentFileIn(tmp, 'malformed', figureCaptioned('Ready for review'));
  const watch = WatchingShow.start(home, DOCS.malformed, file);
  const first = await expectInitialResult(watch);
  const brokenAt = saveInPlace(file, '{"format": 1, "profile": "board", "items": {');
  const error = await watch.errorSince(brokenAt, LATE_REPLY_MS);
  expect(error.trim(), `the malformed save prints an error on stderr: ${watch.said()}`).not.toBe('');
  const passing = await expectUpdatedResult(watch, first, saveInPlace(file, figureCaptioned('Waiting on review')), 'valid save after the malformed one');
  expect(passing.reply['issues'], 'the passing result has no issue').toEqual([]);
  await expectOneResultPerSaveOnceStopped(watch, 2);
}, TEST_MS);
