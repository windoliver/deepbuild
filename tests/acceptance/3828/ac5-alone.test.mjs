import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { closeEveryCore, openCore, setWorld } from './core.mjs';
import { firstOverlapWithAlone } from './judge.mjs';
import { checkOf, patchOf, playSessionsSideBySide, renderBackOf, revisionOf, sessionsWorld } from './script.mjs';

after(closeEveryCore);

test('#3828.5c236b6c #3828.67966057 a burst of render-backs, patches, revisions and checks on six sessions\' documents, sent at once: no revision or check runs while another call does, by the core\'s own record', { timeout: 15 * 60_000 }, async () => {
  const core = openCore();
  await setWorld(core, sessionsWorld(6));
  const rev2 = [], rev3 = [];
  for (let i = 0; i < 6; i++) {
    rev2.push((await core.send({ call: revisionOf(i, '2d', 240) })).reply?.rev ?? 1);
    rev3.push((await core.send({ call: revisionOf(i, '3d', 0) })).reply?.rev ?? 1);
  }
  const burst = [
    renderBackOf(0, '3d', rev3[0]),
    patchOf(1, 1001, rev2[1], 120),
    checkOf(2, 150),
    patchOf(3, 3001, rev2[3], 130),
    renderBackOf(4, '2d', rev2[4]),
    revisionOf(5, '3d', 0.5),
    renderBackOf(1, '3d', rev3[1]),
    patchOf(4, 4001, rev2[4], 140),
    revisionOf(0, '2d', 200),
    checkOf(3, 160),
    patchOf(5, 5001, rev2[5], 150),
    renderBackOf(2, '3d', rev3[2]),
  ];
  await Promise.all(burst.map((call) => core.send({ call })));
  await core.close();
  assert.equal(firstOverlapWithAlone(core.written, core.answers), null);
});

test('#3828.5c236b6c #3828.67966057 #3222\'s fixtures for 16 sessions, sent side by side: no revision or check runs while another call does, by the core\'s own record', { timeout: 18 * 60_000 }, async () => {
  const core = openCore();
  await setWorld(core, sessionsWorld(16));
  await playSessionsSideBySide(16, (line) => core.send(line));
  await core.close();
  assert.equal(firstOverlapWithAlone(core.written, core.answers), null);
});
