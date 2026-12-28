import { afterEach, describe, expect, it } from 'vitest';
import {
  AC4, AC5, answerTurn, appTurn, begin, cleanup, editAndStop, runnerGoing, scheduledTurn, shown, startsAfter, stopHub, what, whose, type Ev, type Queued,
} from './hub.ts';

afterEach(cleanup, 60_000);

const order = (queued: readonly Queued[], starts: readonly Ev[]): string[] => starts.map((run) => whose(queued, run)?.p.name ?? String(run.data.check));

describe(`${AC4} through a hub's hook socket, a person's slow check starts before one queued earlier in a session nobody types in`, () => {
  it(`${AC4} a session nobody types in has a slow check queued behind a running journey, and a person's session then stops green with one: the person's starts first`, async () => {
    const play = await begin(['first', 'second', 'third']);
    try {
      const [, nobody, person] = play.players;
      const going = await runnerGoing(play);
      await scheduledTurn(play, nobody!);
      const theirs = await editAndStop(play, nobody!, 'a scheduled prompt opened');
      const mine = await editAndStop(play, person!, 'you typed');
      const queued = [theirs, mine];
      const starts = await startsAfter(play, going.run, queued);
      console.log(`${AC4}: queued ${queued.map((q) => `${what(q)} at ${q.sent.at}`).join('; ')}; started ${starts.map((x) => shown(x)).join('; ')}`);
      const first = whose(queued, starts[0]!);
      expect(first?.p.name, `the first slot that frees goes to the person's journey ${mine.p.journey}, but ${first ? what(first) : shown(starts[0]!)} started first (${shown(starts[0]!)})`).toBe(mine.p.name);
      expect(order(queued, starts), 'then the one queued in the session nobody types in').toEqual([mine.p.name, theirs.p.name]);
    } finally {
      await stopHub(play.hub);
    }
  }, 900_000);
});

describe(`${AC5} in the same hub, turns opened from the app or by a delivered answer are taken first too; a scheduled prompt's are not`, () => {
  it(`${AC5} a turn opened from the app and one opened by a delivered answer are taken before a turn a scheduled prompt opened, though that one queued first`, async () => {
    const play = await begin(['first', 'second', 'third', 'fourth']);
    try {
      const [, scheduled, app, answer] = play.players;
      await appTurn(play, app!);
      await answerTurn(play, answer!);
      await scheduledTurn(play, scheduled!);
      const going = await runnerGoing(play);
      const bySchedule = await editAndStop(play, scheduled!, 'a scheduled prompt opened');
      const fromApp = await editAndStop(play, app!, 'your note from the app opened');
      const byAnswer = await editAndStop(play, answer!, 'your delivered answer opened');
      const queued = [bySchedule, fromApp, byAnswer];
      const starts = await startsAfter(play, going.run, queued);
      console.log(`${AC5}: queued ${queued.map((q) => `${what(q)} at ${q.sent.at}`).join('; ')}; started ${starts.map((x) => shown(x)).join('; ')}`);
      const early = starts.slice(0, 2).map((run) => whose(queued, run)).find((q) => q === bySchedule);
      expect(early === undefined, `the two journeys whose turns you opened, from the app and by your answer, start before ${what(bySchedule)}, which queued first; it started ${starts.indexOf(starts.find((run) => whose(queued, run) === bySchedule)!) + 1} of 3: ${starts.map((x) => shown(x)).join('; ')}`).toBe(true);
      expect(order(queued, starts), 'yours in the order they queued, then the scheduled prompt\'s').toEqual([fromApp.p.name, byAnswer.p.name, bySchedule.p.name]);
    } finally {
      await stopHub(play.hub);
    }
  }, 1_200_000);
});
