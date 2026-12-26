import { test } from 'vitest';
import { blocked, heldForSeconds, heldWords, launchOf, midTurn, MIN, must, named, openWorld, samplesUntil, startRun, stepAt, type Sample } from './helpers.ts';

const ISSUE = 100;
const PAST_ANY_RELEASE_S = 40;

test(named(4), async () => {
  const w = await openWorld({ [ISSUE]: ['held'] });
  const { words } = await midTurn(w, await startRun(w, ISSUE), ISSUE, 1);
  const old = w.hub.pid;
  await w.restartHub();
  if (w.hub.pid === old) blocked(`the hub kept its PID ${old} over the restart`);

  const samples: Sample[] = [];
  const { saw } = await samplesUntil(w, () => heldForSeconds(samples.at(-1)!) >= PAST_ANY_RELEASE_S, 5 * MIN, samples);
  const turn = launchOf(w, ISSUE, 1);
  if (w.on(ISSUE).length !== 1 || !turn || turn.ended !== undefined || stepAt(turn, 'stop') !== undefined) blocked(`${words} didn't live through the restart in the middle of its turn: ${JSON.stringify(w.on(ISSUE).map((l) => ({ launch: l.launch, ended: l.ended, steps: l.steps.map((s) => s.what) })))}`);
  must(saw === true, `${words} is still in the middle of its turn after the restart, and the new hub (PID ${w.hub.pid}) has no child that held PreventUserIdleSystemSleep for ${PAST_ANY_RELEASE_S} s in 5 minutes; its last read: ${heldWords(samples.at(-1)!)}`);
}, 60 * MIN);
