import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  AC, SETTINGS, TIMEOUT, at, fixtureHash, fixtureName, lastJson, obj, perceptualOf, perceptualOracleBuilt, perceptualRow, perceptualWorld, rowOf,
  runOracleLane, show, studioDoc, studioPicture, suiteCommand, suiteRowsOnDisk, toolResult, where, writeWorld, type PerceptualWorld,
} from './helpers.ts';

const KEPT = fixtureName('kept');
const MOVE = { name: 'moved-subject', frame: 'move_subject_8px' };

function baselineCommand(w: PerceptualWorld, commit: string, via: string[]): { status: number | null; said: ReturnType<typeof lastJson> } {
  const r = suiteCommand(['baseline', KEPT, ...via, ...where(w, { commit, now: at().now })]);
  return { status: r.status, said: lastJson(r, `parity-suite.mjs baseline ${KEPT} ${via.join(' ')}`) };
}

it(`${AC[5]} a run that beats its baseline leaves the suite file as it was, an agent's attempt to move the baseline is refused, and only your decision writes the last run's numbers`, () => {
  const doc = studioDoc('kept');
  const hash = fixtureHash(doc, SETTINGS);
  const loose = { fixture_hash: hash, flip: 0.02, gmsd: 0.02, delta_e: 0.5 };
  const w = perceptualWorld();
  writeWorld(w, [perceptualRow(w, { slug: 'kept', doc, perceptual: { pooling: 'subject', subject: 'subject', baseline: loose }, twins: [MOVE] })], {
    ours: { [KEPT]: studioPicture() },
    tool: { [KEPT]: studioPicture() },
  });
  perceptualOracleBuilt();
  const bytes = readFileSync(w.suite);
  const moment = at();
  const record = runOracleLane(w, { moment });
  const tool = toolResult(record, KEPT);
  const measured = perceptualOf(tool, KEPT);
  expect(tool['verdict'], `the run beats its baseline: ${show(measured, 1200)}`).toBe('PASS');
  expect(rowOf(record, KEPT)['verdict']).toBe('PASS');
  expect(readFileSync(w.suite).equals(bytes), 'a run that beats its baseline leaves the suite file\'s bytes as they were').toBe(true);

  for (const via of [['--via', 'agent'], []]) {
    const agent = baselineCommand(w, moment.commit, via);
    expect(agent.said, `baseline ${via.join(' ') || 'with no --via'}`).toEqual({ outcome: 'refused', code: 'not_your_decision', fixture: KEPT });
    expect(agent.status).toBe(1);
    expect(readFileSync(w.suite).equals(bytes), 'a refused attempt leaves the suite file\'s bytes as they were').toBe(true);
  }

  const yours = baselineCommand(w, moment.commit, ['--via', 'you']);
  const expected = { fixture_hash: hash, flip: measured['flip'], gmsd: measured['gmsd'], delta_e: measured['delta_e'] };
  expect(yours.said, show(yours.said, 900)).toEqual({ outcome: 'decided', fixture: KEPT, baseline: expected });
  expect(yours.status).toBe(0);
  const written = obj(suiteRowsOnDisk(w).find((f) => f['name'] === KEPT), `${KEPT} in the suite file`);
  expect(obj(written['perceptual'], `${KEPT}'s perceptual block`)['baseline']).toEqual(expected);
}, TIMEOUT);
