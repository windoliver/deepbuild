import { describe, it } from 'vitest';
import { Chrome, type Probe } from '../172/helpers.ts';
import { failsNaming, none } from '../945/helpers.ts';
import { AC, BREAKOUT, BREAKOUT_STEPS, BRICKS, appReplies, breakoutOnItsBot, exportBundle, logicArraysAt, playerProbes } from './helpers.ts';
import { bricksFailures } from './judges.ts';

describe(`${AC[3]} ${BREAKOUT}'s ${BRICKS} in the web player, against the app's logic call on the same track`, () => {
  it(`${AC[3]} planted twin: the judge fails a player whose ${BRICKS} plays the empty world, naming ${BRICKS} and the step`, () => {
    failsNaming(bricksFailures([{ step: 300, player: 8, app: [6] }, { step: 600, player: 8, app: [3] }]), [BREAKOUT, 'step 300', BRICKS, 'is 8'], 'a planted player whose ball never breaks a brick');
    failsNaming(bricksFailures([{ step: 300, player: 6, app: [6] }, { step: 600, player: 4, app: [3] }]), [BREAKOUT, 'step 600', BRICKS, 'is 4'], 'a planted player a brick behind the app at step 600');
    none(bricksFailures([{ step: 300, player: 6, app: [6] }, { step: 600, player: 3, app: [3] }]), 'a planted player whose bricks are the app\'s');
  });

  it(`${AC[3]} ${BREAKOUT} in the web player on its bot's recorded track: probe().values["${BRICKS}"] at steps 300 and 600 equals ${BRICKS} at those steps in the app's logic call on the same track`, async () => {
    const { piece, track } = breakoutOnItsBot();
    const what = `${BREAKOUT} on its bot's recorded track`;
    const [logic] = appReplies(piece, [{ call: 'logic', steps: BREAKOUT_STEPS[1] + 1, track }], `${what}, in the app`);
    const app = BREAKOUT_STEPS.map((k) => logicArraysAt(logic, k, `${what}, in the app`)[BRICKS]);
    const bundle = exportBundle(piece, track, what);
    const chrome = await Chrome.open();
    let probes: Probe[] = [];
    try { probes = await playerProbes(chrome, bundle, BREAKOUT_STEPS, `${what}, in the web player`); } finally { await chrome.close(); }
    none(bricksFailures(BREAKOUT_STEPS.map((step, k) => ({ step, player: probes[k]!.values[BRICKS], app: app[k] }))), `${BRICKS} at steps ${BREAKOUT_STEPS.join(' and ')}`);
  });
});
