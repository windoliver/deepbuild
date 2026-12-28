import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { closeEveryCore, oneLineAtATime, openCore, setWorld } from './core.mjs';
import { callLines, countsSeen, firstReplyDifference } from './judge.mjs';
import { callsPerSession, playSessionsSideBySide, sessionsWorld } from './script.mjs';

export function repliesOfSessionsSideBySide(n) {
  after(closeEveryCore);
  test(`#3828.60193840 #3222's fixtures for ${n} session${n === 1 ? '' : 's'}, sent side by side: every reply's issues, revision hash and snapshot hash equal those of the same lines fed one at a time`, { timeout: 18 * 60_000 }, async () => {
    const core = openCore();
    await setWorld(core, sessionsWorld(n));
    await playSessionsSideBySide(n, (line) => core.send(line));
    await core.close();
    const calls = callLines(core.written).length;
    if (calls !== n * callsPerSession(n) + n) throw Error(`BLOCKED: ${calls} calls were sent, not #3222's ${n * callsPerSession(n)} and ${n} revisions reads`);

    const reference = await oneLineAtATime(core.written);
    const seen = countsSeen(core.written, reference);
    if (Object.values(seen).some((count) => count === 0)) throw Error(`BLOCKED: fed one line at a time, the canvas core's replies hold none of one of the compared values: ${JSON.stringify(seen)}`);
    assert.equal(firstReplyDifference(core.written, core.answers, reference), null);
  });
}
