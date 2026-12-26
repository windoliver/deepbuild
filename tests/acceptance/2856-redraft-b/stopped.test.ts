import { join } from 'node:path';
import { expect, it } from 'vitest';
import { FULL, blocked, done, exportLab, play, secondsOf, useShow, useTemp } from '../172/helpers.ts';

const AC1 = '#2856.4a55999e';
const PLAYS_ON = 'web_plays_on_failure';
const THROWN_AT = 300;
const NAMES_THE_STEP = /\b300\b/;
const MESSAGE = 'the shim refuses this frame';

interface Seen {
  threwAt?: number;
  askedWhilePlaying: number;
  nextFrame: { paused: unknown; notices: string[] };
  askedAfter: number;
  ended: boolean;
  probeStopped: string;
}

const PLAY_INTO_THE_SHIM = `(async () => {
  const player = document.querySelector('deep-player');
  const { Player } = await import('deep-player-glue');
  const coreFrame = Player.prototype.frame;
  const displayFrame = window.requestAnimationFrame.bind(window);
  const seen = { askedWhilePlaying: 0, askedAfter: 0, ended: false };
  player.addEventListener('ended', () => { seen.ended = true; });
  await new Promise((settled) => {
    const reach = setTimeout(settled, 120000); // deadline: a play that never reaches the shim is BLOCKED
    window.requestAnimationFrame = (callback) => {
      if (seen.nextFrame) { seen.askedAfter += 1; settled(); } else seen.askedWhilePlaying += 1;
      return displayFrame(callback);
    };
    Player.prototype.frame = function (seconds) {
      if (seconds < ${secondsOf(THROWN_AT)}) return coreFrame.call(this, seconds);
      coreFrame.call(this, ${secondsOf(THROWN_AT)});
      if (seen.threwAt === undefined) {
        clearTimeout(reach);
        seen.threwAt = JSON.parse(this.probe()).step;
        displayFrame(() => {
          const notices = [...document.querySelectorAll('[data-deep-notice="stopped"]')].filter((notice) => notice.checkVisibility());
          seen.nextFrame = { paused: player.paused, notices: notices.map((notice) => notice.textContent.trim()) };
          setTimeout(settled, 5000); // deadline: the criterion's 5 s, cut short by the first callback asked for
        });
      }
      throw Error(${JSON.stringify(MESSAGE)});
    };
    player.play();
  });
  seen.probeStopped = await player.probe().then((held) => JSON.stringify(held.stopped ?? null), (error) => 'probe() refused: ' + error);
  return seen;
})()`;

const shows = useShow([FULL]);
const temp = useTemp();

async function playedIntoTheShim(what: string, planted?: string): Promise<Seen> {
  const { out } = exportLab(shows(FULL), temp(), join(temp(), 'bundle'), what, planted);
  const page = await play(out);
  try {
    const { ready, notices } = await page.tab.ready();
    if (!ready) throw Error(`the player isn't ready; its notices: ${JSON.stringify(notices)}`);
    const seen = await page.tab.evaluate<Seen>(PLAY_INTO_THE_SHIM, 180_000, true);
    if (seen.threwAt !== THROWN_AT) throw Error(`the shim threw at step ${String(seen.threwAt)}, not ${THROWN_AT}`);
    if (seen.askedWhilePlaying === 0) throw Error('the shim saw no animation callback asked for while the piece played');
    return seen;
  } finally {
    await done(page);
  }
}

const observed = (what: string, planted?: string): Promise<Seen> =>
  playedIntoTheShim(what, planted).catch((error: Error) => blocked(`${what}: ${error.message}`));

function judge(what: string, seen: Seen): void {
  const at = `${what}, its core's frame call thrown at step ${String(seen.threwAt)}`;
  expect(seen.nextFrame.paused, `${at}: paused by the next display frame`).toBe(true);
  expect(seen.nextFrame.notices, `${at}: the stopped notices the page shows by the next display frame`).toHaveLength(1);
  expect(seen.nextFrame.notices[0], `${at}: the stopped notice names the step`).toMatch(NAMES_THE_STEP);
  expect(seen.nextFrame.notices[0], `${at}: the stopped notice gives the shim's message`).toContain(MESSAGE);
  expect(seen.askedAfter, `${at}: animation callbacks asked for in the 5 s after`).toBe(0);
  expect(seen.ended, `${at}: ended has fired`).toBe(false);
  expect(seen.probeStopped, `${at}: probe()'s stopped names the step`).toMatch(NAMES_THE_STEP);
}

it(`${AC1} a throw from the core's frame call at step ${THROWN_AT} pauses the lab's play with one stopped notice, and the page asks for no further frame`, async () => {
  const seen = await observed("the lab's web player");
  console.log(`${AC1} the lab's web player: ${JSON.stringify(seen)}`);
  judge("the lab's web player", seen);
});

it(`${AC1} a planted player that catches the failure and plays on fails that judgement, naming step ${THROWN_AT}`, async () => {
  const seen = await observed(`the player planted ${PLAYS_ON}`, PLAYS_ON);
  console.log(`${AC1} the player planted ${PLAYS_ON}: ${JSON.stringify(seen)}`);
  expect(() => judge(`the player planted ${PLAYS_ON}`, seen)).toThrow(/step 300: paused by the next display frame/);
});
