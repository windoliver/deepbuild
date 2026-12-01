import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DRAFT, ENCODE_FALLBACK, FRAME, H264_AAC, HARDWARE_TOOL, HD, ID, ORBIT, PNG_SEQ, SPEED, SUITE, TIMEOUT, brief, docId, exportCall, exportedOf, failsNaming, filmDoc,
  jobTool, none, obj, orbitFilm, pinned, present, presentedOf, proof, putEvidence, readingFailures, requireGpu, requireReferenceMac, rowsOf, runShow, scenarioOf,
  speedReport, speedReportCountingFallbackRuns, surfaceAttachFails, toneWav, useBins, useFolders, type Exported, type JsonValue, type Row, type SpeedRun,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const FILM = docId(1);
const SMALL_FRAMES = 12;
const WITHIN = 2;

function carried(e: Exported, what: string): Row[] {
  none(e.list.failures, `${what}: the receipt's list`);
  const rows = rowsOf(e.list.rows, ENCODE_FALLBACK);
  expect(rows.length, `${what}: the run's receipt carries ${ENCODE_FALLBACK}: ${brief(e.receipt['degradations'], 600)}`).toBeGreaterThan(0);
  return rows;
}
function runOf(e: Exported, what: string): SpeedRun {
  const wall = obj(e.receipt['timing'], `${what}: receipt.timing`)['wall'];
  expect(typeof wall === 'number' && Number.isFinite(wall) && wall > 0, `${what}: receipt.timing.wall is the seconds from the command to the file, got ${brief(wall)}`).toBe(true);
  expect(typeof e.receipt['start'], `${what}: receipt.start says cold or warm`).toBe('string');
  return { seconds: wall as number, start: e.receipt['start'] as string, rows: e.list.rows };
}

describe(`${ID[9]} a speed-fixture run carrying encode_fallback is a reading, never PASS against the limits`, () => {
  it(`${ID[9]} a run whose receipt carries encode_fallback reads INCONCLUSIVE as a reading, naming the row, however fast it is; a planted judge that counts it passes it within the orbit's ${SPEED.orbit.draft} s and fails, naming the row`, () => {
    requireGpu('a 3D export');
    const dir = folder();
    const what = `a ${SMALL_FRAMES}-frame film exported through ${SUITE.surface.id}, which declares surface input and is handed copies`;
    const [held, reply] = runShow(bin('deep-show'), scenarioOf(join(dir, 'evidence'), [FILM], [
      present(FILM, filmDoc(SMALL_FRAMES, { shadow: true })), exportCall(FILM, join(dir, 'film'), { ...PNG_SEQ, ...pinned(SUITE.surface.id) }, FRAME),
    ], { job_tools: [jobTool(SUITE.surface, dir)] }));
    presentedOf(held!, `${what}: the film`);
    const exported = exportedOf(reply!, what);
    const rows = carried(exported, what);
    const real = runOf(exported, what);
    const runs: SpeedRun[] = [{ seconds: WITHIN, start: 'cold', rows: [] }, { seconds: WITHIN, start: 'cold', rows: [] }, { ...real, seconds: WITHIN, start: 'cold' }];
    const own = speedReport('orbit', 'draft', runs);
    proof(what, { rows: rows as unknown as JsonValue, wall: real.seconds, own: own as unknown as JsonValue });
    expect(own.verdict, `the suite's judge reports the set as a reading, never PASS: ${own.why}`).toBe('INCONCLUSIVE');
    none(readingFailures(own, runs, 'the suite\'s judge'), ID[9]);
    const planted = speedReportCountingFallbackRuns('orbit', 'draft', runs);
    expect(planted.verdict, `the planted judge counts the run and passes ${WITHIN} s against the orbit's ${SPEED.orbit.draft} s`).toBe('PASS');
    failsNaming(readingFailures(planted, runs, 'the planted judge'), [ENCODE_FALLBACK, rows[0]!.name, 'reads PASS'], 'the planted judge that counts a run carrying encode_fallback');
  }, TIMEOUT);

  it(`${ID[9]} on the reference Mac, the orbit's draft at 1080p60 through the hardware tool with its surface attach forced to fail carries encode_fallback and is reported as a reading, never PASS; the planted judge that counts it fails, naming the row`, () => {
    requireReferenceMac('a speed fixture\'s run through the hardware tool');
    const dir = folder();
    const evidence = join(dir, 'evidence');
    const what = `the orbit's draft with ${HARDWARE_TOOL}'s surface attach forced to fail`;
    const [held, reply] = runShow(bin('deep-show'), scenarioOf(evidence, [FILM], [
      present(FILM, orbitFilm(putEvidence(evidence, toneWav(ORBIT.seconds)))), exportCall(FILM, join(dir, 'orbit.mp4'), { ...H264_AAC, ...DRAFT }, HD),
    ], { fault: surfaceAttachFails(HARDWARE_TOOL) }));
    presentedOf(held!, `${what}: the orbit`);
    const exported = exportedOf(reply!, what);
    expect([exported.frames, exported.receipt['size'], exported.encoder, exported.handoff], `${what}: the orbit's ${ORBIT.frames} frames at 1920 × 1080, by copy to the hardware tool`).toEqual([ORBIT.frames, [...HD], HARDWARE_TOOL, 'copy']);
    const rows = carried(exported, what);
    const run = runOf(exported, what);
    const own = speedReport('orbit', 'draft', [run]);
    proof(what, { rows: rows as unknown as JsonValue, wall: run.seconds, start: run.start, own: own as unknown as JsonValue });
    expect(own.verdict, `the suite's judge reports the run as a reading, never PASS: ${own.why}`).toBe('INCONCLUSIVE');
    none(readingFailures(own, [run], 'the suite\'s judge'), ID[9]);
    const planted = speedReportCountingFallbackRuns('orbit', 'draft', [run, run, run]);
    failsNaming(readingFailures(planted, [run, run, run], 'the planted judge'), [ENCODE_FALLBACK, rows[0]!.name], 'the planted judge that counts a run carrying encode_fallback');
  }, TIMEOUT);
});
