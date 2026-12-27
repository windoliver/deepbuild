import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, done, play, useShow, useTemp, type Played, type Probe } from '../172/helpers.ts';
import { AC, LAST_FLICK_SECONDS, SPAN_STEPS, appStepHashes, fallingBallDoc, lastStepFailures } from './helpers.ts';

const show = useShow([FULL]);
const temp = useTemp();
const SEEK_AND_DRAW = (seconds: string): string =>
  `(async () => { const p = document.querySelector('deep-player'); p.currentTime = ${seconds}; await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))); })()`;

async function probedAtEnd(what: string): Promise<{ app: string[]; ended: Probe; atDuration: Probe; lastFlick: Probe }> {
  const evidence = temp();
  const out = join(temp(), 'bundle');
  const app = appStepHashes(show(FULL), evidence, fallingBallDoc(), out, what);
  let page: Played | undefined;
  try {
    page = await play(out);
    await page.tab.mustBeReady(what);
    await page.tab.playToEnd(what);
    const ended = await page.tab.probe(`${what}, played to ended`);
    await page.tab.evaluate(SEEK_AND_DRAW('p.duration'));
    const atDuration = await page.tab.probe(`${what}, sought to duration`);
    await page.tab.evaluate(SEEK_AND_DRAW(String(LAST_FLICK_SECONDS)));
    const lastFlick = await page.tab.probe(`${what}, sought one flick before duration`);
    return { app, ended, atDuration, lastFlick };
  } finally {
    await done(page);
  }
}

describe(`${AC.lastStep} a piece whose physics takes its last step at exactly its 1 s span still takes it in the web player`, () => {
  it('played to ended and sought to duration, probe() names step 60 with the world\'s step 60 hash the app names', async () => {
    const p = await probedAtEnd('the falling ball in the web player');
    expect([...lastStepFailures('played to ended', p.ended, p.app), ...lastStepFailures('sought to duration', p.atDuration, p.app)]).toEqual([]);
  }, TIMEOUT);

  it('planted twin: a player that stops the steps one flick early fails, naming the step', async () => {
    const p = await probedAtEnd('the falling ball in the web player');
    const f = lastStepFailures('stopped one flick early', p.lastFlick, p.app);
    expect(f.some((x) => x.includes(`probe().step is ${SPAN_STEPS - 1}, not the last step ${SPAN_STEPS}`)), JSON.stringify(f)).toBe(true);
  }, TIMEOUT);
});
