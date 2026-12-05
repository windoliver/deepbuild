import { describe, expect, it } from 'vitest';
import { INCH_CUBE } from './cad.ts';
import {
  AC, LINUX, MAC, OCCT, TIMEOUT, brief, exportJobs, exported, hubOf, importJobs, installStub, lastPos, outputsOf, processesSince, proof, receiptOf, runJob, show, statusOf, stored,
  type Line, type Run, type World,
} from './helpers.ts';

const SPELLED = '{"up":"from_file","heal":false,"units":"from_file","from":"step"}';

async function judgeRerun(w: World): Promise<{ failures: string[]; runs: { first: Run; again: Run; spelled: Run }; build: string }> {
  const failures: string[] = [];
  const { build } = await installStub(w, { tool: OCCT, models: [INCH_CUBE] });
  const runs = { first: await runJob(w, OCCT, INCH_CUBE), again: await runJob(w, OCCT, INCH_CUBE), spelled: await runJob(w, OCCT, INCH_CUBE, SPELLED) };
  const key = receiptOf(runs.first.outcome).key;
  if (statusOf(runs.first.outcome) !== 'done' || receiptOf(runs.first.outcome).cache !== 'miss' || runs.first.started !== 1) return { failures: [`rerun: the first run isn't a done miss that starts one process: ${brief(runs.first)}`], runs, build };
  for (const [label, r] of [['the same rerun', runs.again], ['the rerun with its keys reordered and defaults spelled out', runs.spelled]] as const) {
    const rec = receiptOf(r.outcome);
    if (statusOf(r.outcome) !== 'done' || rec.cache !== 'hit' || r.started !== 0) failures.push(`rerun: ${label} must be a cache hit that starts no process, under the key ${show(key)}; it reads cache ${show(rec.cache)} under ${show(rec.key)}: ${brief(r)}`);
    else if (show(outputsOf(r.outcome)) !== show(outputsOf(runs.first.outcome))) failures.push(`rerun: ${label} names ${show(outputsOf(r.outcome))}, not the first run's ${show(outputsOf(runs.first.outcome))}`);
  }
  return { failures, runs, build };
}

describe(`${AC[3]} A rerun with the same tool build, params and input hashes on the same target triple is a cache hit, and a machine with another triple reuses the first machine's verified output by its hash and tessellates nothing`, () => {
  it(`${AC[3]} the cube's rerun on the ${MAC} hub is a hit, and the ${LINUX} hub, with no tessellate tool, takes its verified outputs by hash from deep job export and import and starts nothing`, async () => {
    const mac = await hubOf('mac', MAC);
    const { failures, runs, build } = await judgeRerun(mac);
    expect(failures).toEqual([]);
    const outputs = outputsOf(runs.first.outcome);
    const rec = receiptOf(runs.first.outcome);
    const folder = await exportJobs(mac);
    const jobs = exported(folder);
    const entry = (Array.isArray(jobs.outputs) ? (jobs.outputs as Line[]) : []).find((o) => o.key === rec.key);
    expect(entry && { triple: entry.triple, build: entry.build, outputs: entry.outputs }, `the export holds the verified output under its key ${show(rec.key)}`).toEqual({ triple: MAC, build, outputs });
    const linux = await hubOf('linux', LINUX);
    const pos = await lastPos(linux);
    await importJobs(linux, folder);
    const started = await processesSince(linux, pos);
    proof('ac3-reuse.json', { runs: Object.fromEntries(Object.entries(runs).map(([n, r]) => [n, r.outcome.value])), jobs, started });
    expect(started, `the ${LINUX} hub tessellates nothing to reuse the output`).toBe(0);
    for (const [name, sha] of Object.entries(outputs)) expect(stored(linux, sha) !== null, `the ${LINUX} hub holds the ${name} ${sha} by its hash`).toBe(true);
  }, TIMEOUT);

  it(`${AC[3]} the planted hub job-key-params-text, which keys the params' text, misses on the rerun with reordered keys and fails, naming the rerun`, async () => {
    const w = await hubOf('planted', undefined, 'job-key-params-text');
    const { failures, runs } = await judgeRerun(w);
    proof('ac3-planted.json', { failures, runs: Object.fromEntries(Object.entries(runs).map(([n, r]) => [n, r.outcome.value])) });
    expect(failures.some((f) => f.startsWith('rerun: the rerun with its keys reordered') && /cache "miss"/.test(f)), `the judge fails the planted key: ${JSON.stringify(failures)}`).toBe(true);
  }, TIMEOUT);
});
