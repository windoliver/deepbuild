import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AC11, HERE, PACKS, REPO, TIMEOUT, WAIT_MINUTES, builtRelease, evalAt, expansionRows, inconclusive, mathDocument, presentedClean, run, runShow, scratch, showScenario, tail, tilde, writeJson,
  writtenByHand, type Line,
} from './helpers.ts';

interface Timed { bad: string | null; hand: { runs: number[]; others: Line[] } | null; math: { runs: number[]; others: Line[] } | null; idle: (number | null)[]; loads: { start: number; end: number }[]; fingerprint: Line }

function timedBudgets(gpu: string, mathFile: string, handFile: string): Timed {
  const argv = [process.execPath, join(HERE, 'measure.ts'), gpu, scratch(), mathFile, handFile, JSON.stringify(PACKS)];
  const r = run(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', ...argv]);
  if (/^INCONCLUSIVE no grant/m.test(r.stdout)) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so neither document's frames were timed`);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && last !== undefined, `measure.ts ran under a timed grant: ${tail(r)}`).toBe(true);
  const timed = JSON.parse(last!) as Timed;
  expect(timed.bad, 'deep-gpu timed five runs of each document by frame_budget').toBeNull();
  return timed;
}

describe(`${AC11} a math@1 document's frame time equals its expansion's written by hand, under the frame-budget rule`, () => {
  it(`${AC11} on a reference Mac the math@1 document's five GPU p95 frame times are within the slowest of its expansion by hand's five, judged by judgeLimit`, async () => {
    const showBin = builtRelease('deep-show', 'deep-show');
    const gpu = builtRelease('deep-gpu-layer', 'deep-gpu');
    const doc = mathDocument();
    const replies = runShow(showBin, showScenario(scratch(), doc, [evalAt(0.5)]));
    const hand = writtenByHand(doc, expansionRows(presentedClean(replies[0], 'the math@1 document')));
    const dir = scratch();
    const timed = timedBudgets(gpu, writeJson(dir, 'math.json', doc), writeJson(dir, 'hand.json', hand));

    const limit = Math.max(...timed.hand!.runs);
    const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as { judgeLimit: (o: unknown) => Line };
    const verdict = bench.judgeLimit({ limit, runs: timed.math!.runs, fingerprint: timed.fingerprint, loads: timed.loads, idle: timed.idle, others: timed.math!.others });
    const said = tilde(`math@1 document GPU p95 per run ${timed.math!.runs.map((v) => v.toFixed(4)).join(', ')} ms against its expansion by hand's slowest ${limit.toFixed(4)} ms (runs ${timed.hand!.runs.map((v) => v.toFixed(4)).join(', ')}); idle ${JSON.stringify(timed.idle)}; loads ${JSON.stringify(timed.loads[0])}; ${String(verdict['status'])}${verdict['reason'] ? `: ${String(verdict['reason'])}` : ''}`);
    console.log(`${AC11} ${said}`);
    if (verdict['status'] === 'FAIL') expect.fail(`FAIL: the math@1 document costs more per frame than its expansion by hand: ${said}`);
    if (verdict['status'] !== 'PASS') inconclusive(said);
  }, TIMEOUT);
});
