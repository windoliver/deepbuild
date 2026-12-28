import { test } from 'vitest';
import {
  approveRun, checksEnded, claimWaitingForASlot, CRITERION, holdBothCheckSlots, iso, judgeBound, judgeOpenPulls, judgeWaitingPass, MIN, must, mustFail, newestState,
  openShop, PLANT, readFirstPasses, RUN_ISSUE, startedPastTheBound, startsOf, stepHubClock, waitUntil, WAITED_MIN, type Ev, type Seen, type World,
} from './helpers.ts';

interface Scene { w: World; ask: string; approval: Ev; claim: string; seen: Seen; release: () => void }

async function waitingScene(plant?: string): Promise<Scene> {
  const w = await openShop(plant);
  const release = await holdBothCheckSlots(w);
  void judgeOpenPulls(w);
  const claim = await claimWaitingForASlot(w);
  await stepHubClock(w, WAITED_MIN * MIN);
  const { ask, approval } = await approveRun(w);
  return { w, ask, approval, claim, seen: await readFirstPasses(w, ask), release };
}
let right: Promise<Scene> | undefined;
const rightScene = (): Promise<Scene> => (right ??= waitingScene());

test(CRITERION[1], async () => {
  const { w, ask, approval, claim, seen, release } = await rightScene();
  judgeWaitingPass(seen, ask, claim);
  judgeBound(approval);
  release();
  const ended = await checksEnded(w, claim);
  if (!ended) throw Error(`BLOCKED: ${claim}'s checks did not end within 5 min of both check slots coming free`);
  const started = await waitUntil(async () => startsOf(await w.events(), ask)[0], 3 * MIN);
  must(started !== undefined, `${claim}'s checks ended at ${iso(ended.ts)}, and no pass of the run started an attempt on #${RUN_ISSUE} within 3 min: its newest work.state is ${JSON.stringify(newestState(await w.events(), ask, RUN_ISSUE) ?? null)}`);
}, 30 * MIN);

test(CRITERION[2], async () => {
  const { ask, claim, seen } = await rightScene();
  judgeWaitingPass(seen, ask, claim);
  const planted = await waitingScene(PLANT);
  const early = startedPastTheBound(planted.seen.events, planted.ask, planted.claim);
  must(early !== undefined, `the planted work run (${PLANT}) started no attempt while ${planted.claim} waited past the bound, so it plants nothing`);
  await mustFail('a work run that starts an attempt past the bound', () => judgeWaitingPass(planted.seen, planted.ask, planted.claim), [planted.claim, `${Math.floor(early.waited / MIN)} min`]);
}, 30 * MIN);
