import { test } from 'vitest';
import { finishedOf, startCheck, startedOf } from '../1520/helpers.ts';
import { blocked, heldWords, holders, midTurn, MIN, must, mustHold, named, openWorld, samplesUntil, SECOND, startRun, waitUntil } from './helpers.ts';

const ONE = 100;
const TWO = 101;

test(named(5), async () => {
  const w = await openWorld({ [ONE]: ['held'], [TWO]: ['held'] });
  const first = await midTurn(w, await startRun(w, ONE), ONE, 1);
  const second = await midTurn(w, await startRun(w, TWO), TWO, 1);
  const runs = await mustHold(w, `${first.words} and ${second.words}, of two runs, are in the middle of their turns`);

  const check = await startCheck(w.hub, w.tmp, 'fixture-ninety', 90);
  const started = await waitUntil(async () => startedOf(await w.events(), check.run), 10 * MIN, SECOND);
  if (!started) blocked(`the check ${check.check} (${check.run}) never started`);
  const { samples, saw } = await samplesUntil(w, async () => finishedOf(await w.events(), check.run), 10 * MIN);
  if (!saw) blocked(`the check ${check.check} (${check.run}) never finished`);
  if (samples.length < 3) blocked(`only ${samples.length} pmset reads fell inside the 90 s check`);
  const other = samples.filter((s) => s.held.length !== 1);
  must(other.length === 0, `two runs and a check at once use one child: ${other.length} of ${samples.length} pmset reads show another count, such as ${other.length ? heldWords(other[0]!) : ''}`);
  const children = holders([runs, ...samples]);
  must(children.length === 1, `the check uses the child the two runs already hold: PIDs ${children.join(', ')}`);
}, 90 * MIN);
