import { describe, expect, it } from 'vitest';
import {
  CENTRE, DOC, Script, TIMEOUT, atStep, caught, criterion, isLook, isObject, listed, logicOf, lookValue, named, none, prebuild, presented, putEvidence, readingFailures, runShow, same,
  scenario, summed, trackOf, useTemp, yours,
} from './helpers.ts';
import { LOOK_ACCELERATED, LOOK_MOTIONS, LOOK_RAW, lookPiece } from './fixtures.ts';

const CRITERION = "Through the input seam's test backend, which reports each motion before and after acceleration, motions of (3.5, −1.25) px and (0.5, 0) px before acceleration on one step write one look entry (64, −20) with `raw`, read as tag 2, 1, 64 and −20; with the unaccelerated source withheld the entry holds the accelerated sum and reads 0 for `raw`; a planted backend that marks accelerated motion `raw` fails, naming the entry";
const AC = criterion(3, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(3);
const LOCK_STEP = 280;
const K = 300;
const PLANTED = 'look_backend_marks_accelerated_raw';

function look(unaccelerated: boolean, planted?: string): string[] {
  const evidence = temp();
  const { document, programs } = lookPiece();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script();
  const shown = s.present(D, document);
  s.click(CENTRE, atStep(LOCK_STEP));
  s.motion({ before: [0, 0], after: [0, 0] }, atStep(K - 10), unaccelerated);
  s.motion(LOOK_MOTIONS[0]!, atStep(K + 0.25), unaccelerated);
  s.motion(LOOK_MOTIONS[1]!, atStep(K + 0.5), unaccelerated);
  const track = s.track(D, atStep(K + 6));
  const logic = s.logic(D, K + 20);
  const source = unaccelerated ? 'with the motion before acceleration' : 'with the unaccelerated source withheld';
  const r = runShow(scenario(evidence, D, s.calls, planted), `the look piece ${source}${planted ? `, planted ${planted}` : ''}`, planted ? `knows the planted program ${planted} (README: Wrong programs)` : 'takes a motion\'s `unaccelerated` (README: The surface under test)');
  presented(r[shown]!, 'the look piece');
  const want = unaccelerated ? { ...LOOK_RAW, raw: true } : { ...LOOK_ACCELERATED, raw: false };
  const looks = trackOf(r[track]!, `the track ${source}`).entries.filter(isLook);
  const failures: string[] = [];
  if (looks.length !== 1) failures.push(`${source}: the motions on step 300 write ${looks.length} look entries (${listed(looks)}), want one (${want.dx}, ${want.dy}) with raw ${want.raw}`);
  for (const e of looks) {
    if (!unaccelerated && isObject(e.value) && e.value['raw'] === true) failures.push(`${named(e)} is marked raw, but its motions came after the platform's acceleration`);
    else if (!same(e.value, lookValue(want.dx, want.dy, want.raw))) failures.push(`${source}: ${named(e)}, want the look entry (${want.dx}, ${want.dy}) with raw ${want.raw}`);
    if (e.step < K || e.step >= K + 2) failures.push(`${source}: ${named(e)} is stamped outside steps 300 and 301`);
    if (!yours(e)) failures.push(`${named(e)} carries no gesture serial of yours`);
  }
  failures.push(...readingFailures(logicOf(r[logic]!, `the logic run ${source}`), K, [2, want.raw ? 1 : 0, want.dx, want.dy], `the look ${source} read by the logic`));
  return failures;
}

describe(`${AC} look motion read before the platform's pointer acceleration`, () => {
  it(`${AC} motions of (3.5, -1.25) px and (0.5, 0) px before acceleration on one step write one look entry (64, -20) with raw, read as tag 2, 1, 64 and -20; withheld, the entry holds the accelerated sum and reads 0 for raw`, () => {
    expect([summed(LOOK_MOTIONS, 'before'), summed(LOOK_MOTIONS, 'after')], 'each motion rounded to 1/16 px, then summed, before and after acceleration').toEqual([[LOOK_RAW.dx, LOOK_RAW.dy], [LOOK_ACCELERATED.dx, LOOK_ACCELERATED.dy]]);
    none([...look(true), ...look(false)], 'the look entries before and after acceleration');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a backend that marks accelerated motion raw fails, naming the entry`, () => {
    caught(look(false, PLANTED), /the entry \{control: moves, step 30[01](\.\d+)?, value \{"dx":92,"dy":-30,"raw":true\}\} is marked raw, but its motions came after the platform's acceleration/, `planted ${PLANTED}`);
  }, TIMEOUT);
});
