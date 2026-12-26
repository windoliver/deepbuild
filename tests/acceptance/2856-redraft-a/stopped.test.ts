import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, done, exportLab, play, secondsOf, useShow, useTemp } from '../172/helpers.ts';

const ID = '#2856.4a55999e';
const FAILS_AT = 300;
const NAMES_THE_STEP = new RegExp(`\\b${FAILS_AT}\\b`);
const SHIM_MESSAGE = 'the test shim failed the frame call';
const WATCHED_MS = 5_000;
const PLAYS_ON = 'web_plays_on_failure';

const shows = useShow([FULL]);
const temp = useTemp();

interface Watched {
  threw: boolean;
  pausedByNextFrame: boolean;
  stoppedNotices: string[];
  ended: number;
  callbacksAsked: number;
  probeStopped: string;
}

const PLAY_INTO_THE_THROW = `(async () => {
  const { Player } = await import('deep-player-glue');
  const player = document.querySelector('deep-player');
  const coreFrame = Player.prototype.frame;
  const ask = window.requestAnimationFrame.bind(window);
  const displayFrame = () => new Promise(ask);
  const seen = { threw: false, pausedByNextFrame: false, stoppedNotices: [], ended: 0, callbacksAsked: 0, probeStopped: '' };
  const over = new Promise((tell) => {
    player.addEventListener('ended', () => { seen.ended += 1; tell(); });
    Player.prototype.frame = function (seconds) {
      if (seen.threw || seconds < ${secondsOf(FAILS_AT)}) return coreFrame.call(this, seconds);
      coreFrame.call(this, ${secondsOf(FAILS_AT)});
      seen.threw = true;
      tell(displayFrame());
      throw new Error(${JSON.stringify(SHIM_MESSAGE)});
    };
  });
  window.requestAnimationFrame = (callback) => {
    if (seen.threw) seen.callbacksAsked += 1;
    return ask(callback);
  };
  player.play();
  await over;
  if (!seen.threw) return seen;
  seen.pausedByNextFrame = player.paused;
  seen.stoppedNotices = [...document.querySelectorAll('[data-deep-notice="stopped"]')].map((notice) => notice.innerText.trim());
  const until = performance.now() + ${WATCHED_MS};
  while (performance.now() < until) await displayFrame();
  seen.probeStopped = await player.probe().then((held) => JSON.stringify(held?.stopped ?? null), (error) => 'probe() gave no answer: ' + error);
  return seen;
})()`;

async function orBlocked<T>(world: string, work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw Error(`BLOCKED: ${world}: ${(error as Error).message}`);
  }
}

async function watchTheThrow(player: string, planted?: string): Promise<Watched> {
  const lab = await orBlocked(`${player}'s bundle isn't exported`, () => exportLab(shows(FULL), temp(), join(temp(), 'bundle'), player, planted));
  const played = await orBlocked(`${player}'s page isn't opened`, () => play(lab.out));
  try {
    await orBlocked(`${player} isn't ready`, () => played.tab.mustBeReady(player));
    const seen = await orBlocked(`${player} isn't watched to the end`, () => played.tab.evaluate<Watched>(PLAY_INTO_THE_THROW, 180_000));
    if (!seen.threw) throw Error(`BLOCKED: ${player} played to its end and the shim never threw at step ${FAILS_AT}`);
    console.log(`${ID} ${player}: ${JSON.stringify(seen)}`);
    return seen;
  } finally {
    await done(played);
  }
}

function judgeStopped(seen: Watched): void {
  const when = `after the core's frame call threw at step ${FAILS_AT}`;
  expect(seen.pausedByNextFrame, `${when}, paused reads true by the next display frame`).toBe(true);
  expect(seen.stoppedNotices, `${when}, the page shows one stopped notice by the next display frame`).toHaveLength(1);
  expect(seen.stoppedNotices[0], `${when}, the stopped notice names the step`).toMatch(NAMES_THE_STEP);
  expect(seen.stoppedNotices[0], `${when}, the stopped notice gives the shim's message`).toContain(SHIM_MESSAGE);
  expect(seen.ended, `${when}, ended hasn't fired`).toBe(0);
  expect(seen.callbacksAsked, `${when}, the page asks for 0 animation callbacks in the 5 s after`).toBe(0);
  expect(seen.probeStopped, `${when}, probe() answers with stopped naming the step`).toMatch(NAMES_THE_STEP);
}

describe(`${ID} a throw from the core's frame call while a piece plays stops the play`, () => {
  it(`${ID} the lab whose frame call throws at step 300 is paused by the next display frame with one stopped notice naming the step and the message, asks for no animation callback in the 5 s after, never fires ended, and says so in probe()`, async () => {
    judgeStopped(await watchTheThrow('the lab'));
  }, TIMEOUT);

  it(`${ID} a planted player that catches the failure and plays on fails the same judgement, naming step 300`, async () => {
    const seen = await watchTheThrow('the planted player', PLAYS_ON);
    expect(() => judgeStopped(seen)).toThrow(/threw at step 300, paused reads true/);
  }, TIMEOUT);
});
