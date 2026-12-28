import { describe, it } from 'vitest';
import { evaluated } from '../172/helpers.ts';
import { FLICKS, failsNaming, none } from '../945/helpers.ts';
import { AC, DROPS, ONE_SECOND, WON, appReplies, dropPiece, logicArraysAt } from './helpers.ts';
import { framedWonFailures, type FramedWon } from './judges.ts';

describe(`${AC[2]} game.won in the app's frame at 1 s, against its logic call`, () => {
  it(`${AC[2]} planted twin: the judge fails an app whose frame plays the empty world while its logic call steps on the world, naming game.won, the drop and step 60`, () => {
    failsNaming(framedWonFailures([{ drop: '0.6 m', want: 1, frame: 0, logic: [1] }, { drop: '60 m', want: 0, frame: 0, logic: [0] }]), ['game.won', 'drop from 0.6 m', 'logic call [1] at step 60'], 'a planted app whose frame plays a world in which nothing happened');
    failsNaming(framedWonFailures([{ drop: '0.6 m', want: 1, frame: 1, logic: [0] }, { drop: '60 m', want: 0, frame: 0, logic: [0] }]), ['game.won', 'drop from 0.6 m', 'logic call [0] at step 60'], 'a planted app whose frame and logic call disagree the other way');
    none(framedWonFailures([{ drop: '0.6 m', want: 1, frame: 1, logic: [1] }, { drop: '60 m', want: 0, frame: 0, logic: [0] }]), 'a planted app whose frame and logic call both step on the world');
  });

  it(`${AC[2]} presented in the app and framed at 1 s, game.won reads 1 for the drop from 0.6 m and 0 for the drop from 60 m, each equal to game.won at step 60 of the app's logic call`, () => {
    const reads: FramedWon[] = DROPS.map((d) => {
      const what = `the drop from ${d.drop} in the app`;
      const [frame, logic] = appReplies(dropPiece(d.height), [{ call: 'eval', t: FLICKS, arrays: [WON] }, { call: 'logic', steps: ONE_SECOND + 1 }], what);
      return { drop: d.drop, want: d.won, frame: evaluated(frame, `${what}: the frame at 1 s`)[WON], logic: logicArraysAt(logic, ONE_SECOND, what)[WON] };
    });
    none(framedWonFailures(reads), `${WON} in the app's frame at 1 s of each drop`);
  });
});
