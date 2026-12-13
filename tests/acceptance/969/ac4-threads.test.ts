import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_STAGES, AC, KIND, RIDGES, TIMEOUT, erodeTool, firstStageThatDiffers, inconclusive, json, outputHashes, plateItem, readEroded, runTool, sha256 } from './helpers.ts';

const FROM = json(plateItem(RIDGES, [128, 128], 1));
const PARAMS = ALL_STAGES(20_000, { fluvial: 20, thermal: 10 });
const OTHER = 'x64-linux';
const EXPORT_ENV = 'DEEP_969_X64_LINUX_EXPORT';
const PROOF = join(tmpdir(), 'deep-969-proof');

describe(`${AC[4]} the same bytes whatever the thread count`, () => {
  it(`${AC[4]} all three stages with seed 969 give the same output hashes on 1, 4 and 8 threads`, async () => {
    const runs = await Promise.all([1, 4, 8].map(async (threads) => ({ threads, e: readEroded(await runTool(PARAMS, FROM, { threads }), `the job on ${threads} threads`) })));
    const [one] = runs;
    expect(one!.e.receipt.stages.map((s) => s.stage), 'the job runs fluvial, thermal and droplets in that order').toEqual(['fluvial', 'thermal', 'droplets']);
    expect(one!.e.receipt.stages.at(-1)?.sha256, "the last stage's hash is the hash of height.f64").toBe(sha256(one!.e.ran.outputs['height.f64']!));
    for (const r of runs.slice(1)) {
      expect(firstStageThatDiffers(one!.e.receipt, r.e.receipt), `no stage differs between 1 and ${r.threads} threads`).toBeNull();
      expect(outputHashes(r.e.ran), `the output hashes on ${r.threads} threads are those on 1 thread`).toEqual(outputHashes(one!.e.ran));
    }
  }, TIMEOUT);

  it(`${AC[4]} the Linux x86_64 machine's outputs are this machine's bytes; without them this reading is INCONCLUSIVE until #1090 is set up`, async () => {
    const q = (await erodeTool()).qualification;
    expect(q['same_bytes'], `the ${KIND} tool claims the same bytes on every triple it names: ${JSON.stringify(q)}`).toBe(true);
    const here = readEroded(await runTool(PARAMS, FROM, { threads: 1 }), 'the job here');
    mkdirSync(PROOF, { recursive: true });
    writeFileSync(join(PROOF, 'all-stages.params.json'), `${JSON.stringify(PARAMS)}\n`);
    writeFileSync(join(PROOF, 'all-stages.from.json'), FROM);
    const folder = process.env[EXPORT_ENV];
    if (!folder || !existsSync(join(folder, 'jobs.json'))) inconclusive(`#1090: no ${OTHER} run to read; ${EXPORT_ENV} names no \`deep job export\` folder made on Linux x86_64 from the job in ${PROOF}`);
    const jobs = JSON.parse(readFileSync(join(folder!, 'jobs.json'), 'utf8')) as { triple?: string; outputs?: { kind?: string; triple?: string; outputs?: Record<string, string> }[] };
    const theirs = (jobs.outputs ?? []).filter((o) => o.kind === KIND && o.triple === OTHER).map((o) => o.outputs ?? {});
    const mine = outputHashes(here.ran);
    expect(theirs.some((o) => Object.entries(mine).every(([n, h]) => o[n] === h)), `an ${OTHER} ${KIND} output holds this machine's hashes ${JSON.stringify(mine)}: ${JSON.stringify(theirs)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[4]} planted droplets_as_threads_finish changes the hash on 8 threads and fails naming the stage, droplets`, async () => {
    const one = readEroded(await runTool(PARAMS, FROM, { threads: 1 }), 'the job on 1 thread');
    const eight = readEroded(await runTool(PARAMS, FROM, { threads: 8, plant: 'droplets_as_threads_finish' }), 'the planted job on 8 threads');
    expect(sha256(eight.ran.outputs['height']!), 'the planted droplet pass changes the height hash on 8 threads').not.toBe(sha256(one.ran.outputs['height']!));
    expect(firstStageThatDiffers(one.receipt, eight.receipt), 'the first stage whose hash differs is droplets').toBe('droplets');
  }, TIMEOUT);
});
