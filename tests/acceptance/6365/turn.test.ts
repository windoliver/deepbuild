import { test } from 'vitest';
import { blocked, launchOf, midTurn, MIN, must, mustFail, named, openWorld, PLANTS, samplesUntil, SECOND, startRun, stepAt, type Sample, type World } from './helpers.ts';

const ISSUE = 100;
const SETTLED_MS = 10 * SECOND;

interface Turn { attempt: string; began: number; ended: number; samples: Sample[] }

async function sixtySecondTurn(plant?: string): Promise<Turn> {
  const w: World = await openWorld({ [ISSUE]: ['sixty', 'held'] }, plant);
  const { words, began } = await midTurn(w, await startRun(w, ISSUE), ISSUE, 1);
  const { samples, saw } = await samplesUntil(w, () => stepAt(launchOf(w, ISSUE, 1), 'turn over'), 10 * MIN);
  if (saw === undefined) blocked(`${words} never came to the end of its 60 s call: ${JSON.stringify(launchOf(w, ISSUE, 1)?.steps.map((s) => s.what))}`);
  return { attempt: words, began, ended: saw!, samples };
}

function judgeHeldThroughTheTurn({ attempt, began, ended, samples }: Turn): void {
  if (ended < began + 60 * SECOND) blocked(`${attempt}'s turn lasted ${(ended - began) / SECOND} s, so its 60 s call never ran`);
  const inTurn = samples.filter((s) => s.at >= began + SETTLED_MS && s.at + s.took <= ended);
  if (inTurn.length < 3) blocked(`only ${inTurn.length} pmset reads fell inside the 60 s turn of ${attempt}`);
  const bare = inTurn.filter((s) => s.held.length === 0).map((s) => `${Math.round((s.at - began) / SECOND)} s in`);
  must(bare.length === 0, `${attempt} was in the middle of its 60 s turn and the hub's child held no PreventUserIdleSystemSleep at ${bare.length} of ${inTurn.length} pmset reads: ${bare.join(', ')}`);
}

test(named(1), async () => {
  judgeHeldThroughTheTurn(await sixtySecondTurn());
  const planted = await sixtySecondTurn(PLANTS.checksAlone);
  await mustFail(`the planted hub ${PLANTS.checksAlone}`, () => judgeHeldThroughTheTurn(planted), [planted.attempt]);
}, 120 * MIN);
