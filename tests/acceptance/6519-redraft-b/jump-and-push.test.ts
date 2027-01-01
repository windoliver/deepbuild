import { describe, expect, it } from 'vitest';
import { FALLER_DOC, HERO, JUMP_INPUT, LEAP, PUSH_INPUT, STEP, TIMEOUT, brief, fallingHeroDocument, readEveryEntry, useDeepShow, useScratch, whyOf, type InputRead } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

const PRESS_STEP = 10;

function jumpAndPushFailures(read: InputRead): string[] {
  const out: string[] = [];
  const name = `the press {step ${read.entry.step}, seq ${read.entry.seq}}`;
  const jump = read.inputs.find((i) => i['input'] === JUMP_INPUT);
  const push = read.inputs.find((i) => i['input'] === PUSH_INPUT);
  if (!jump) out.push(`${name} lists no row for the jump input on ${HERO}: ${brief(read.inputs, 600)}`);
  else {
    if (jump['applied'] !== false) out.push(`${name} reads the jump on ${HERO} applied: ${jump['applied']} while ${HERO} is in the air`);
    const why = whyOf(jump);
    if (why.kind !== 'not_applied' || why.why !== 'not_grounded') out.push(`${name} gives the jump the reason ${brief(jump['why'], 300)}, not not_applied {why: not_grounded}`);
  }
  if (!push) out.push(`${name} lists no row for the push input on ${HERO}: ${brief(read.inputs, 600)}`);
  else if (push['applied'] !== true) out.push(`${name} reads the push on ${HERO} applied: ${push['applied']}, though it moves ${HERO} along x`);
  return out;
}

describe('#6519.9eb502f4: one entry deriving a jump in the air and a push on the same body reads the jump not_grounded and the push applied', () => {
  it('#6519.9eb502f4 a press that derives a jump and a move on a character body falling from 2.1 m reads the jump applied: false with not_applied not_grounded and the move applied: true', () => {
    const reads = readEveryEntry(bin(), scratch(), FALLER_DOC, fallingHeroDocument(), [{ t: PRESS_STEP * STEP, control: LEAP, value: true }], 'the drop');
    expect(reads.map((r) => [r.entry.step, r.entry.seq]), 'the one press is the entry {step 10, seq 0}').toEqual([[PRESS_STEP, 0]]);
    expect(jumpAndPushFailures(reads[0]!), `the read of the press in the air: ${brief(reads[0]!.raw, 1500)}`).toEqual([]);
  }, TIMEOUT);
});
