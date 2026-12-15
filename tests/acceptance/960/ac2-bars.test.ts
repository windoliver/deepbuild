import { describe, it } from 'vitest';
import { HIT_SLOT, HIT_STEP, SELECTED_SLOT, SQUAD, above, squadHp, stage, writeBattle } from './fixtures.ts';
import {
  AC, TIMEOUT, barsOf, binOf, failsNaming, frameAt, framesOf, none, prebuild, requireMetal, runView, useTemp, viewCall, type Planted,
} from './helpers.ts';

prebuild(['deep-gpu']);
const temp = useTemp();
const FROM = HIT_STEP - 10;
const TO = HIT_STEP + 10;
const SELECTED = `army#${SELECTED_SLOT}.1`;

function barFailures(planted?: Planted): string[] {
  const out = temp();
  const s = stage(out, 'squad');
  const [reply] = runView(binOf('deep-gpu'), out, [viewCall({
    doc: writeBattle(out, 'squad', s, 'squad', above(200, 40), true), assets: s.assets, from: FROM, frames: TO - FROM + 1,
    evaluate: ['items/health/bars'], selection: [SELECTED],
  })], 'AC2 the squad\'s health bars', planted);
  const frames = framesOf(reply!, 'the squad');
  const failures: string[] = [];
  for (let k = FROM; k <= TO; k++) {
    const bars = barsOf(frameAt(frames, k, 'the squad'), 'health', 'the squad');
    for (let slot = 0; slot < SQUAD.n; slot++) {
      const hp = squadHp(slot, k);
      const selected = slot === SELECTED_SLOT;
      const want = hp < 0.99 || selected;
      const bar = bars[slot];
      const tag = `slot ${slot} at step ${k} (hp ${hp.toFixed(4)}${selected ? ', selected' : ''})`;
      if (!bar) { failures.push(`${tag}: no bar reading`); continue; }
      if (bar.shown !== want) { failures.push(`${tag}: its health bar is ${bar.shown ? 'shown' : 'hidden'}`); continue; }
      if (!want) continue;
      const width = bar.rect[2];
      if (width < 4) failures.push(`${tag}: its bar is ${width} px long, too short to read a fill to a pixel`);
      if (Math.abs(bar.fillPx - hp * width) > 1) failures.push(`${tag}: its bar fills ${bar.fillPx.toFixed(2)} px of ${width.toFixed(2)}, not ${(hp * width).toFixed(2)} within one pixel`);
    }
  }
  return failures;
}

describe(`${AC[2]} health bars that fill from the hp column`, () => {
  it(`${AC[2]} health bars show only on units whose hp is below 0.99 of full or that are selected, and fill to the column within one pixel`, () => {
    requireMetal();
    none(barFailures(), 'the health bars from steps 290 to 310');
  }, TIMEOUT);

  it(`${AC[2]} a planted bar that reads the hp column one step late fails on the unit hit at step 300, naming the slot and the step`, () => {
    requireMetal();
    const failures = barFailures('bar_reads_previous_step');
    failsNaming(failures, [new RegExp(`^slot ${HIT_SLOT} at step ${HIT_STEP} `)], 'bar_reads_previous_step');
  }, TIMEOUT);
});
