import { describe, expect, it } from 'vitest';
import { PLANTED, TAG, TIMEOUT, UNSEEN, disagreementFailures, firstRowFailures, frameCostRead, none, plantedPassOf, unseenDoc, useBin, useFolders } from './helpers.ts';

const show = useBin('deep-show');
const folders = useFolders();

describe(`${TAG} a frame_cost read that ranks by the estimate alone is caught`, () => {
  it(`${TAG} on a scene whose estimate puts ${UNSEEN} boxes behind the camera above eight full-frame puffs that measure more, the read ranks the puffs' pass first, and a planted read that ranks by the estimate alone (${PLANTED}) fails, naming the row it put first`, () => {
    const withPuffs = frameCostRead(show(), folders(), unseenDoc(true), 'eight full-frame puffs before unseen boxes');
    const without = frameCostRead(show(), folders(), unseenDoc(false), 'the unseen boxes alone');
    const pass = plantedPassOf(withPuffs, without);
    none([...disagreementFailures(withPuffs, pass), ...firstRowFailures(withPuffs, pass)], 'the read of the puffs before unseen boxes');
    const planted = frameCostRead(show(), folders(), unseenDoc(true), 'eight full-frame puffs before unseen boxes, read ranking by the estimate', PLANTED);
    const failures = firstRowFailures(planted, pass);
    expect(failures.length, `the planted read ranking by the estimate alone fails the first-row check; its rows: ${JSON.stringify(planted.rows.slice(0, 8))}`).toBeGreaterThan(0);
    expect(planted.rows.length, 'the planted read has rows').toBeGreaterThan(0);
    const first = planted.rows[0]!;
    expect(failures.join('\n'), 'the failure names the row the planted read put first and the planted pass').toContain(`${first.kind} ${first.id}`);
    expect(failures.join('\n')).toContain(pass);
  }, TIMEOUT);
});
