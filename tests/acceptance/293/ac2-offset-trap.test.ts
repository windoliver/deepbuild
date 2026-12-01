import { describe, it } from 'vitest';
import { AC, STEP_60, TIMEOUT, bakeCall, bakeOf, failsNaming, flicks, none, once, piece, prebuild, rowText, runLogic, show, type LogicPlanted } from './helpers.ts';
import { AFTER_STEP, LAST_FLICK_STEP, LATE_STEP, NOTE_EMITS, late } from './programs.ts';
import { SEQ } from './fixtures.ts';

prebuild(['deep-logic']);

const CLAMPS = 'occurrence_offset_clamped';
const STEPS = 120;
const LARGEST_U32 = 4_294_967_295;
const KEPT_ROW = rowText({ step: LAST_FLICK_STEP, t: LAST_FLICK_STEP * STEP_60 + STEP_60 - 1, kind: 'note', a: 1, b: 0, fields: { line: LAST_FLICK_STEP } });
const LATE_ROW = `the note row a 2 b 0 of step ${LATE_STEP}`;

function lateFailures(offset: number, planted?: LogicPlanted): string[] {
  const what = `the bake of an item that writes ${LATE_ROW} with offset ${flicks(offset)}${planted ? ` (planted ${planted})` : ''}`;
  const [reply] = runLogic([bakeCall(piece(293, { [SEQ]: { program: late(offset), emits: NOTE_EMITS } }), STEPS)], planted);
  const bake = bakeOf(reply!, what);
  const failures: string[] = [];
  const traps = bake.traps.map((t) => JSON.stringify({ item: t['item'], step: t['step'], kind: t['kind'], occurrence: t['occurrence'], row_offset: t['row_offset'] }));
  const want = JSON.stringify({ item: SEQ, step: LATE_STEP, kind: 'occurrences', occurrence: 'note', row_offset: offset });
  if (traps.length !== 1 || traps[0] !== want) failures.push(`${what}: ${LATE_ROW}, ${flicks(offset)} flicks after its step's time with a step ${flicks(STEP_60)} flicks long, didn't trap as ${want}: the traps are ${show(bake.traps, 600)}`);
  const rows = (bake.occurrences[SEQ] ?? []).map(rowText);
  for (const row of bake.occurrences[SEQ] ?? []) {
    if (row.step === LATE_STEP) failures.push(`${what}: ${LATE_ROW} is in the list, at flick ${flicks(row.t)}, ${flicks(row.t - LATE_STEP * STEP_60)} flicks after its step's time: ${rowText(row)}`);
    if (row.step === AFTER_STEP) failures.push(`${what}: the item played on past ${LATE_ROW}: the list holds its row of step ${AFTER_STEP}: ${rowText(row)}`);
  }
  if (rows[0] !== KEPT_ROW) failures.push(`${what}: the row one flick short of the step length, written at step ${LAST_FLICK_STEP}, is ${rows[0] ?? 'missing'}, not ${KEPT_ROW}`);
  if (rows.length !== 1) failures.push(`${what}: the list holds ${rows.length} rows, not the one written before the trap: ${rows.join('; ')}`);
  return failures;
}

const ownTrap = once(() => lateFailures(STEP_60));

describe(`${AC[2]} an offset at or past the step length traps`, () => {
  it(`${AC[2]} an offset equal to the step length, 11,760,000 flicks, traps with kind occurrences, naming the kind note and the offset, and the list keeps the row one flick short of it`, () => {
    none(ownTrap(), 'an offset at the step length traps, and no row of that step or after it is kept');
  }, TIMEOUT);

  it(`${AC[2]} an offset past the step length, 4,294,967,295 flicks, traps with kind occurrences, naming the kind note and the offset`, () => {
    none(lateFailures(LARGEST_U32), 'an offset past the step length traps, and no row of that step or after it is kept');
  }, TIMEOUT);

  it(`${AC[2]} a planted module that clamps the offset to the step (${CLAMPS}) plays on and fails, naming the row`, () => {
    none(ownTrap(), 'the logic module\'s own trap passes');
    for (const offset of [STEP_60, LARGEST_U32]) failsNaming(lateFailures(offset, CLAMPS), /the note row a 2 b 0 of step 60 is in the list/, `deep-logic --planted ${CLAMPS}, offset ${flicks(offset)}`);
  }, TIMEOUT);
});
