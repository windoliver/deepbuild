import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVO } from './cad.ts';
import {
  AC, LINUX, MAC, OCCT, TIMEOUT, brief, exportJobs, exported, failedOn, hubOf, importJobs, installStub, ok, proof, receiptOf, runJob, show, statusOf, stored, type Line,
} from './helpers.ts';

const HUBS = [
  { name: 'mac-a', triple: MAC, build: 'a' }, { name: 'mac-b', triple: MAC, build: 'b' },
  { name: 'linux-a', triple: LINUX, build: 'a' }, { name: 'linux-b', triple: LINUX, build: 'b' },
];
interface Keyed { name: string; triple: string; build: string; key: string }

async function judgeKeys(plant?: string): Promise<{ failures: string[]; log: Line }> {
  const failures: string[] = [];
  const log: Line = {};
  const runs: Keyed[] = [];
  const folders: string[] = [];
  for (const h of HUBS) {
    const w = await hubOf(`${h.name}${plant ? `-${plant}` : ''}`, h.triple, plant);
    const { build } = await installStub(w, { tool: OCCT, models: [SERVO], build: h.build });
    for (const folder of folders) await importJobs(w, folder);
    const r = await runJob(w, OCCT, SERVO);
    const rec = receiptOf(r.outcome);
    log[h.name] = { build, reply: r.outcome.value, started: r.started };
    if (statusOf(r.outcome) !== 'done') { failures.push(`${h.name}: the servo isn't done: ${brief(r)}`); continue; }
    if (rec.cache !== 'miss' || r.started !== 1) {
      const other = runs.find((x) => x.key === rec.key);
      failures.push(`${h.name}: the servo is a cache hit under ${show(rec.key)}${other ? `, ${other.name}'s key, on ${other.triple} build ${other.build}; its key must keep the ${other.triple === h.triple ? 'build' : 'triple'}` : ''}: ${brief(r)}`);
    }
    if (rec.build !== build) failures.push(`${h.name}: the receipt names the build ${show(rec.build)}, not its tool folder's ${build}`);
    if (rec.triple !== h.triple) failures.push(`${h.name}: the receipt names the triple ${show(rec.triple)}, not ${h.triple}`);
    if (rec.same_bytes !== false) failures.push(`${h.name}: the receipt reads same_bytes ${show(rec.same_bytes)}; neither tool claims the same bytes`);
    runs.push({ name: h.name, triple: h.triple, build, key: String(rec.key) });
    folders.push(await exportJobs(w));
  }
  for (const [i, a] of runs.entries()) for (const b of runs.slice(i + 1)) {
    if (a.key === b.key) failures.push(`key: ${a.name} and ${b.name} share the key ${a.key}; it must keep the ${a.triple === b.triple ? 'build' : 'triple'}`);
  }
  log.keys = runs;
  return { failures, log };
}

describe(`${AC[8]} The servo through occt@8.0.1 on macOS arm64 and on Linux x86_64, each with two builds of that version, gets four distinct job keys, and none is a cache hit for another, while a planted key without the build makes the two builds on one machine one key; and a stub tool whose output fails the volume check stores nothing, so no machine can reuse it by hash`, () => {
  it(`${AC[8]} the servo through ${OCCT} builds a and b on ${MAC} and ${LINUX} gets four distinct keys, each a miss after importing every earlier hub's export`, async () => {
    const { failures, log } = await judgeKeys();
    proof('ac8-keys.json', { failures, log });
    expect(failures).toEqual([]);
  }, TIMEOUT);

  it(`${AC[8]} the planted hub job-key-no-build makes builds a and b on one triple one key and a hit, and fails, naming the build`, async () => {
    const { failures, log } = await judgeKeys('job-key-no-build');
    proof('ac8-keys-planted.json', { failures, log });
    expect(failures.some((f) => /must keep the build/.test(f)), `the judge fails the planted key naming the build: ${JSON.stringify(failures)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[8]} the planted bad-volume@1.0.0, whose report gives the case 1.5 times its volume, fails tessellate.mesh naming the case, and neither the evidence store nor deep job export holds any of its outputs`, async () => {
    const w = await hubOf('volume');
    const stub = await installStub(w, { tool: 'bad-volume@1.0.0', models: [SERVO], twist: { volumeTimes: { case: 1.5 } } });
    const r = await runJob(w, 'bad-volume@1.0.0', SERVO);
    const folder = await exportJobs(w);
    const jobs = exported(folder);
    proof('ac8-volume.json', { reply: r.outcome.value, jobs });
    ok(failedOn(r, 'tessellate.mesh', /\bcase\b/, 'the servo through bad-volume@1.0.0'), 'bad-volume@1.0.0 fails tessellate.mesh naming the case');
    const hashes = Object.values(stub.answers[SERVO.file]!.hashes);
    for (const sha of hashes) expect(stored(w, sha), `the evidence store holds no ${sha}`).toBeNull();
    expect((Array.isArray(jobs.outputs) ? (jobs.outputs as Line[]) : []).filter((o) => o.tool === 'bad-volume@1.0.0'), 'the export holds no entry of bad-volume@1.0.0').toEqual([]);
    expect(readdirSync(join(folder, 'files')).filter((f) => hashes.includes(f)), 'the export holds none of its files').toEqual([]);
  }, TIMEOUT);
});
