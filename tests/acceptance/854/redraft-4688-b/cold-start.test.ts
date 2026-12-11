import { beforeAll, expect, test } from 'vitest';
import { CRITERION, FIRST_SETTLED_MS, ONE_CORE, RUNS, buildReleaseDeepGpu, coldStart, firstFramePipelines, judge, shownRuns } from './cold-start.ts';

let blocked: string | null = null;

beforeAll(() => {
  blocked = buildReleaseDeepGpu();
}, 3_700_000);

test(`${CRITERION} a replica of the fixture document reaches its first settled frame within ${FIRST_SETTLED_MS} ms of its spawn in each of five release runs, judged only on runs that left a core idle`, (ctx) => {
  if (blocked) expect.fail(blocked);
  const report = coldStart();
  const shown = shownRuns(report);
  console.log(`${CRITERION} replica cold start: ${shown}`);
  expect(report.task, 'the cold start task reports under its own name').toBe('replica-cold-start');
  expect(report.fingerprint.build?.profile, 'the cold start is timed on a release build').toBe('release');
  expect(report.runs.length, `five runs after a warm-up one: ${shown}`).toBe(RUNS);
  for (const [k, run] of report.runs.entries()) {
    expect(Number.isFinite(run.ms) && run.ms > 0, `run ${k + 1} read a time from its spawn to its first settled frame: ${JSON.stringify(run).slice(0, 500)}`).toBe(true);
    expect(run.pipelines?.length ?? 0, `run ${k + 1} lists the pipelines it compiled: ${JSON.stringify(run).slice(0, 500)}`).toBeGreaterThan(0);
  }
  expect(firstFramePipelines(report), 'the replica compiles every pipeline before its first frame').toEqual([]);

  const verdict = judge(report);
  const target = verdict.targets.first_settled_ms;
  console.log(`${CRITERION} replica cold start judged ${verdict.status}: ${verdict.reason ?? ''}`);
  expect(target?.limit, `the cold start is held to ${FIRST_SETTLED_MS} ms: ${JSON.stringify(verdict)}`).toBe(FIRST_SETTLED_MS);
  if (verdict.status === 'BLOCKED') expect.fail(`BLOCKED: ${verdict.reason}; ${shown}`);
  if (verdict.status === 'PASS') {
    expect(report.runs.every((r) => Number.isFinite(r.idle) && (r.idle as number) >= ONE_CORE), `a PASS needs every run to have left a core idle: ${shown}`).toBe(true);
    expect(report.runs.every((r) => r.ms <= FIRST_SETTLED_MS), `a PASS needs every run within ${FIRST_SETTLED_MS} ms: ${shown}`).toBe(true);
  }
  if (verdict.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${verdict.reason}; ${shown}`);
  expect(verdict.status, `${verdict.reason ?? ''}; ${shown}`).toBe('PASS');
}, 2_000_000);

test(`${CRITERION} a planted replica that compiles its pipelines on the first frame fails its cold start on any machine, naming each pipeline it compiled then`, () => {
  if (blocked) expect.fail(blocked);
  const report = coldStart('compiles_on_first_frame');
  const compiled = firstFramePipelines(report);
  console.log(`${CRITERION} planted cold start: ${shownRuns(report)}; on the first frame: ${compiled.join(', ')}`);
  expect(compiled.length, `the planted replica reports the pipelines it compiled on its first frame: ${JSON.stringify(report.runs.map((r) => r.pipelines))}`).toBeGreaterThan(0);

  const verdict = judge(report);
  const target = verdict.targets.first_settled_ms;
  expect(target?.status, `a pipeline compiled on the first frame fails the cold start: ${JSON.stringify(verdict)}`).toBe('FAIL');
  expect(verdict.status, JSON.stringify(verdict)).toBe('FAIL');
  for (const name of compiled) expect(target?.reason ?? '', `the failure names the pipeline ${name}`).toContain(name);
}, 2_000_000);
