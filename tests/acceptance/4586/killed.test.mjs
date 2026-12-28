import { after, before, test } from 'node:test';
import { LONG, assert, killedPromotionScene, loadReading, promotedBefore, rollbacks, sha7, shown, shownHome, toldOf } from './helpers.mjs';

let scene;
const cleanups = [];
after(async () => { for (const cleanup of cleanups) await cleanup(); });
before(async () => { scene = await killedPromotionScene({ after: (cleanup) => cleanups.push(cleanup) }); }, LONG);

test('#4586.acb604c8 deep hub promote killed with SIGKILL once current names the new build, before its health check answers, ends on the last good build at the next hub start with one notice naming the promoted commit; a promote that leaves current on the unjudged build fails, naming the commit', LONG, (t) => {
  const id = '#4586.acb604c8';
  const o = scene;
  promotedBefore(o, id);
  const { fx, c2 } = o;
  assert.ok(o.kill, `${id} deep hub promote of ${c2} ended before current named it or its hub started, so nothing was killed\n${toldOf(o)}`);
  assert.equal(o.promoted.signal, 'SIGKILL', `INCONCLUSIVE: ${id} deep hub promote of ${c2} ended by itself before the kill reached it, so the kill this criterion names never happened\n${toldOf(o)}`);
  assert.ok(o.restart.now, `${id} after deep hub promote was killed and the hub was stopped, no hub started again: deep hub start ${shownHome(o.box, shown(o.restart.run))}\n${toldOf(o)}`);
  assert.equal(o.current?.commit, fx.c1, `${id} deep hub promote was killed after current named ${c2}, and once the hub started again current still names ${c2}, a build no health check judged (it judges the fixture claim wrongly, so it can't have read PASS); the last good build is ${fx.c1}\n${toldOf(o)}`);
  const ran = o.hubRuns.at(-1);
  assert.equal(ran?.build, 'good', `${id} the hub that started again after the kill runs the ${ran?.build ?? 'unknown'} build, not the last good one of ${fx.c1}: ${c2}'s build was never judged PASS\n${toldOf(o)}`);
  assert.ok(o.hello && o.after, `${id} the last good build's hub doesn't answer, or its record can't be read, after the hub started again\n${toldOf(o)}`);
  const notices = rollbacks(o.after);
  assert.equal(notices.length, 1, `${id} a rollback records one notice, a build.rolled_back event naming the promoted commit ${sha7(c2)}; there are ${notices.length}: ${JSON.stringify(notices.map((e) => e.data))}\n${toldOf(o)}`);
  const named = notices[0].data?.commit;
  assert.ok(typeof named === 'string' && named.length >= 7 && c2.startsWith(named), `${id} the rollback's notice must name the promoted commit ${c2} in data.commit, not ${JSON.stringify(notices[0].data)}`);
  t.diagnostic(`killed ${o.kill.switched ? 'once current named the new build' : 'once the new build\'s hub started'}; the last good build in after the next hub start, at ${loadReading()}`);
});
