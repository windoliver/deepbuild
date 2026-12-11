import { readFileSync, rmSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { failsNaming, none, useDir, useGpu } from '../../423/helpers.ts';
import { khronos, type SampleName } from '../../428/helpers.ts';
import { accessorPastViewGlb, indexAtCountGlb, nanPositionGlb } from './fixtures.ts';
import { AC, TIMEOUT, isObject, probeCall, probeOne, probedOf, putFile, refusalFailures, runGpu, sha256, type JsonObject } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

const REFUSED: [string, () => Buffer, string][] = [
  ['an index equal to its primitive\'s vertex count', indexAtCountGlb, '/accessors/1'],
  ['an accessor that runs past its buffer view', accessorPastViewGlb, '/accessors/0'],
  ['a NaN position', nanPositionGlb, '/accessors/0'],
];

const MUTATIONS = 10_000;
const SEED = 435;
const PER_RUN = 500;
const PER_CALL = 100;
const SAMPLES: SampleName[] = ['AttenuationTest', 'AnisotropyStrengthTest', 'SpecularTest'];

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function mutate(source: Buffer, next: () => number): Buffer {
  if (next() < 0.5) return Buffer.from(source.subarray(0, 1 + Math.floor(next() * (source.length - 1))));
  const out = Buffer.from(source);
  const flips = 1 + Math.floor(next() * 8);
  for (let i = 0; i < flips; i++) { const at = Math.floor(next() * out.length); out[at] = out[at]! ^ (1 << Math.floor(next() * 8)); }
  return out;
}
function endingFailures(entry: JsonObject, sha: string): string[] {
  if (entry['code'] === undefined) {
    const admitted = isObject(entry['probe']) && isObject(entry['probe']['mesh']) && Array.isArray(entry['errors']) && entry['errors'].length === 0;
    return admitted ? [] : [`${sha} ends neither admitted nor refused: ${JSON.stringify(entry).slice(0, 400)}`];
  }
  const named = typeof entry['code'] === 'string' && entry['code'] !== '' && typeof entry['path'] === 'string' && (entry['path'] === '' || entry['path'].startsWith('/')) && typeof entry['what'] === 'string' && entry['what'] !== '';
  return named ? [] : [`${sha} is refused without a code, a JSON pointer and what: ${JSON.stringify(entry).slice(0, 400)}`];
}

describe(`${AC[8]} the mesh probe trusts no count in a file`, () => {
  it(`${AC[8]} the probe refuses an index equal to its vertex count, an accessor past its buffer view and a NaN position, each naming the accessor`, () => {
    const failures = REFUSED.flatMap(([what, make, path]) => refusalFailures(probeOne(gpu(), dir(), make(), what), 'out_of_range', path, [], `the .glb with ${what}`));
    none(failures, 'each malformed .glb is refused out_of_range at its accessor');
  }, TIMEOUT);

  it(`${AC[8]} 10,000 seeded truncations and bit flips of the Khronos samples each end admitted or as a named refusal, the decode worker and the app still running`, async () => {
    const sources: Buffer[] = [];
    for (const name of SAMPLES) { const f = await khronos(name, dir()); sources.push(readFileSync(f.assets[f.sha]!)); }
    const next = seeded(SEED);
    const seen = new Set(sources.map((s) => sha256(s)));
    const failures: string[] = [];
    let done = 0;
    while (done < MUTATIONS) {
      const batch: { sha: string; path: string }[] = [];
      while (batch.length < PER_RUN && done + batch.length < MUTATIONS) {
        const bytes = mutate(sources[(done + batch.length) % sources.length]!, next);
        const sha = sha256(bytes);
        if (seen.has(sha)) continue;
        seen.add(sha);
        batch.push(putFile(dir(), bytes));
      }
      const clean = putFile(dir(), sources[0]!);
      const calls = [];
      for (let i = 0; i < batch.length; i += PER_CALL) calls.push(probeCall(Object.fromEntries(batch.slice(i, i + PER_CALL).map((f) => [f.sha, f.path]))));
      calls.push(probeCall({ [clean.sha]: clean.path }));
      const run = runGpu(gpu(), dir(), calls);
      const probed = run.replies.map((r, i) => probedOf(r, i < calls.length - 1 ? batch.slice(i * PER_CALL, (i + 1) * PER_CALL).map((f) => f.sha) : [clean.sha], `mutations ${done} on, call ${i}`));
      const worker = probed[0]!.worker;
      expect(worker, `mutations ${done} on: the decode worker is a process of its own, not deep-gpu`).not.toBe(run.pid);
      probed.forEach((p, i) => { if (p.worker !== worker) failures.push(`mutations ${done} on: call ${i} was answered by decode worker ${p.worker}, not ${worker}: the worker died`); });
      probed.slice(0, -1).forEach((p) => p.entries.forEach((e) => failures.push(...endingFailures(e, String(e['sha256'])))));
      const last = probed[probed.length - 1]!.entries[0]!;
      if (last['code'] !== undefined) failures.push(`mutations ${done} on: the clean sample probed last is refused: ${JSON.stringify(last).slice(0, 300)}`);
      for (const f of batch) rmSync(f.path, { force: true });
      done += batch.length;
    }
    none(failures, `each of the ${MUTATIONS} mutations ends admitted or as a named refusal, with the worker and the app running`);
  }, TIMEOUT);

  it(`${AC[8]} a planted probe that trusts count admits the out-of-range index and fails`, () => {
    failsNaming(refusalFailures(probeOne(gpu(), dir(), indexAtCountGlb(), 'the out-of-range index', 'trusts_count'), 'out_of_range', '/accessors/1', [], 'the .glb with an index equal to its vertex count'), ['was admitted'], 'the out-of-range index under trusts_count');
  }, TIMEOUT);
});
