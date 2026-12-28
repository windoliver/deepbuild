import { describe, expect, it } from 'vitest';
import {
  DOC, Script, TIMEOUT, atStep, caught, criterion, isStick, listed, logicOf, named, none, prebuild, presented, putEvidence, readingFailures, runShow, same, scenario,
  stickValue, trackOf, useTemp, yours, type Entry,
} from './helpers.ts';
import { AIM, AIM_FINE, AIM_FROM_COARSE, fineStick } from './fixtures.ts';

const CRITERION = "A pad's left stick at (0.6, −0.25) with `precision: fine` writes one stick entry (19,660, −8,192), which the logic reads as tag 1, 0, 19,660 and −8,192; a planted backend that scales a coarse value up writes (19,456, −8,192) and fails, naming the entry";
const AC = criterion(1, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const D = DOC(1);
const K = 120;
const PLANTED = 'pad_backend_scales_coarse';

interface Run { entries: Entry[]; failures: string[] }
function aim(planted?: string): Run {
  const evidence = temp();
  const { document, programs } = fineStick();
  for (const p of programs) putEvidence(evidence, p.bytes);
  const s = new Script();
  const shown = s.present(D, document);
  s.stick(AIM, atStep(K));
  const track = s.track(D, atStep(K + 6));
  const logic = s.logic(D, K + 20);
  const r = runShow(scenario(evidence, D, s.calls, planted), `the fine stick at (0.6, -0.25)${planted ? `, planted ${planted}` : ''}`, planted ? `knows the planted program ${planted} (README: Wrong programs)` : '');
  presented(r[shown]!, 'the fine stick fixture');
  const entries = trackOf(r[track]!, 'the track after step 120').entries;
  const failures: string[] = [];
  const sticks = entries.filter(isStick);
  const want = stickValue(AIM_FINE.x, AIM_FINE.y);
  if (sticks.length !== 1) failures.push(`the left stick at (0.6, -0.25) writes ${sticks.length} stick entries (${listed(sticks)}), want one (19,660, -8,192)`);
  for (const e of sticks) {
    if (!same(e.value, want) || e.control !== 'moves') failures.push(`${named(e)}, want the stick entry (19,660, -8,192) on moves`);
    if (!yours(e)) failures.push(`${named(e)} carries no gesture serial of yours (writer ${e.writer}, serial ${String(e.serial)})`);
  }
  failures.push(...readingFailures(logicOf(r[logic]!, 'the logic run'), K, [1, 0, AIM_FINE.x, AIM_FINE.y], 'the fine stick read by the logic'));
  return { entries, failures };
}

describe(`${AC} a fine stick through the input seam's test backend`, () => {
  it(`${AC} the left stick at (0.6, -0.25) with precision fine writes one stick entry (19,660, -8,192), which the logic reads as tag 1, 0, 19,660 and -8,192`, () => {
    expect([Math.round(32_767 * AIM[0]), Math.round(32_767 * AIM[1])], 'round(32,767 × each axis)').toEqual([AIM_FINE.x, AIM_FINE.y]);
    none(aim().failures, 'the fine stick at (0.6, -0.25)');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a backend that scales a coarse value up writes (19,456, -8,192) and fails, naming the entry`, () => {
    expect([Math.round(64 * AIM[0]) * 512, Math.round(64 * AIM[1]) * 512], 'round(64 × each axis), scaled up by 32,768 / 64').toEqual([AIM_FROM_COARSE.x, AIM_FROM_COARSE.y]);
    caught(aim(PLANTED).failures, /the entry \{control: moves, step 120, value \{"stick":"left","x":19456,"y":-8192\}\}, want the stick entry \(19,660, -8,192\)/, `planted ${PLANTED}`);
  }, TIMEOUT);
});
