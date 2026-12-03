import { expect, test } from 'vitest';
import { AC2, DOCS, LATE_REPLY_MS, QUIET_MS, TEST_MS, WatchingShow, documentFileIn, expectInitialResult, expectUpdatedResult, figureCaptioned, saveInPlace, useLiveHub } from './helpers.ts';
import { sleep } from '../26/helpers.ts';

const live = useLiveHub();

test(`${AC2} a malformed save during deep show --watch prints an error on stderr and no result, the process stays alive, and the next valid save emits a passing result`, async () => {
  const { tmp, home } = live();
  const file = documentFileIn(tmp, 'malformed', figureCaptioned('Ready for review'));
  const watch = WatchingShow.start(home, DOCS.malformed, file);
  const first = await expectInitialResult(watch);
  const brokenAt = saveInPlace(file, '{"format": 1, "profile": "board", "items": {');
  const error = await watch.errorSince(brokenAt, LATE_REPLY_MS);
  expect(error.trim(), `the malformed save prints an error on stderr: ${watch.said()}`).not.toBe('');
  await sleep(QUIET_MS);
  expect(watch.exited, `deep show --watch is still running after the malformed save: ${watch.said()}`).toBeUndefined();
  expect(watch.replies.length, `the malformed save emits no result: ${watch.said()}`).toBe(1);
  const passing = await expectUpdatedResult(watch, first, saveInPlace(file, figureCaptioned('Waiting on review')), 'valid save after the malformed one');
  expect(passing.reply['issues'], 'the passing result has no issue').toEqual([]);
}, TEST_MS);
