import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { arrayOf, runShow } from '../213/helpers.ts';
import { done, play, webReceiptOf, type Played } from '../172/helpers.ts';
import {
  AC, DOC, LINUX_TIMEOUT, TIMEOUT, binOf, blockOf, failsNaming, fnv64Words, footprint, handle, int, lit, none, presented, probeHandles, played, regionOf,
  requireMacArm64, rng, sceneDoc, scenarioOf, shadeParams, showCall, showOnLinux, showSteps, useBuilds,
  type Handles, type JsonObject, type JsonValue, type Request, type ShowPlanted, type Vec3,
} from './helpers.ts';
import { VILLAGE_LAMP, village, villageExtra, villageItems } from './fixtures.ts';
import { asker, hasher, hasherWrites } from './programs.ts';

const ID = AC[5];
useBuilds(['show']);
const folders: string[] = [];
afterAll(() => { for (const d of folders.splice(0)) rmSync(d, { recursive: true, force: true }); });
const folder = (): string => { const d = mkdtempSync(join(tmpdir(), 'deep-6006-')); folders.push(d); return d; };

const M = 100;
const STEPS = 30;
const SEEK = 40;
interface Asked { request: Request; about: string }

function villageDoc(evidence: string, program: { bytes: Buffer }, requests: number): JsonObject {
  return sceneDoc(evidence, { title: 'The village', span: '1s', items: villageItems(), extra: villageExtra(), logic: { asker: { program, params: shadeParams(M, hasherWrites(requests)) } } });
}
function asked(h: Handles): Asked[] {
  const sun = handle(h, 'sun', 'the village'); const lamp = handle(h, 'lamp', 'the village');
  const next = rng(60060);
  const out: Asked[] = [];
  for (let i = 0; i < 1000; i++) {
    const p: Vec3 = [Math.round((-26 + 52 * next()) * 1024) / 1024, 0, Math.round((-17 + 34 * next()) * 1024) / 1024];
    const by = i < 600 ? 'sun' : 'lamp';
    out.push({ request: lit(by === 'sun' ? sun : lamp, p), about: `lit under ${by} at ${JSON.stringify(p)}` });
  }
  const houses = village();
  houses.forEach((house) => out.push({ request: footprint(sun, handle(h, house.id, 'the village')), about: `footprint of ${house.id} under sun` }));
  houses.slice(0, 24).forEach((house) => out.push({ request: footprint(lamp, handle(h, house.id, 'the village')), about: `footprint of ${house.id} under lamp at ${JSON.stringify(VILLAGE_LAMP)}` }));
  return out;
}
const batchesOf = (list: Asked[]): Request[][] => [
  ...Array.from({ length: 10 }, (_, j) => list.slice(100 * j, 100 * j + 100).map((a) => a.request)),
  ...Array.from({ length: 8 }, (_, j) => list.slice(1000 + 8 * j, 1008 + 8 * j).map((a) => a.request)),
];
const sumsOf = (words: JsonValue[], n: number, what: string): bigint[] =>
  Array.from({ length: n }, (_, i) => BigInt.asUintN(32, BigInt(int(words[2 * i], `${what}: sums[${2 * i}]`))) | (BigInt.asUintN(32, BigInt(int(words[2 * i + 1], `${what}: sums[${2 * i + 1}]`))) << 32n));
const hex = (v: bigint): string => `0x${v.toString(16).padStart(16, '0')}`;
function differences(got: bigint[], want: bigint[], list: Asked[], where: string): string[] {
  return list.flatMap((a, i) => (got[i] === want[i] ? [] : [`request ${i} (${a.about}): its answer's bytes hash to ${hex(got[i] ?? 0n)} on ${where}, ${hex(want[i]!)} on macOS arm64`]));
}

interface Village { evidence: string; document: JsonObject; list: Asked[]; sums: bigint[] }
const villages = new Map<string, Village>();
function onMac(planted?: ShowPlanted): Village {
  const key = planted ?? 'real';
  const known = villages.get(key);
  if (known) return known;
  requireMacArm64('the macOS arm64 run of the village');
  const bin = binOf('show');
  const evidence = folder();
  const h = probeHandles(bin, evidence, villageDoc(evidence, asker('village_probe', [], M), 1064), 'the village');
  const list = asked(h);
  expect(list.length, 'the village asks 1,000 lit requests and 64 footprints').toBe(1064);
  const batches = batchesOf(list);
  const document = villageDoc(evidence, hasher('village', batches, M), list.length);
  const run = played(bin, evidence, DOC(6), document, STEPS, 'the village', { regions: true, ...(planted ? { planted } : {}) });
  const sums = sumsOf(arrayOf(run.steps[STEPS - 1]!, 'asker.sums', 'the village'), list.length, 'the village');
  const failures: string[] = [];
  let base = 0;
  batches.forEach((batch, j) => {
    const results = blockOf(regionOf(run.steps[j + 1]!, 'asker', 'the village'), M, `the village: step ${j + 1}`).results;
    if (results.length !== batch.length) failures.push(`step ${j + 1} reads ${results.length} answers to step ${j}'s ${batch.length} requests`);
    results.forEach((r, i) => { if (fnv64Words(r) !== sums[base + i]) failures.push(`request ${base + i}: the program's sum ${hex(sums[base + i]!)} isn't its answer's bytes' ${hex(fnv64Words(r))}`); });
    base += batch.length;
  });
  none(failures, 'every request is answered, and each sum is its answer\'s bytes');
  const v = { evidence, document, list, sums };
  villages.set(key, v);
  return v;
}

describe(`${ID} the service's answers are the same bytes on every host`, () => {
  it(`${ID} 1,000 seeded lit requests and 64 footprints on the 40-caster village give Linux x86_64 the answer bytes of macOS arm64`, () => {
    const mac = onMac();
    const doc = DOC(7);
    const replies = showOnLinux(scenarioOf(mac.evidence, [doc], [showCall(doc, mac.document), { call: 'logic', doc, steps: STEPS }]), mac.evidence, 'the village on Linux x86_64');
    presented(replies[0], 'the village on Linux x86_64');
    const steps = showSteps(replies[1], STEPS, 'the village on Linux x86_64');
    none(differences(sumsOf(arrayOf(steps[STEPS - 1]!, 'asker.sums', 'Linux'), mac.list.length, 'Linux'), mac.sums, mac.list, 'Linux x86_64'), 'Linux x86_64 against macOS arm64');
  }, LINUX_TIMEOUT);

  it(`${ID} the same requests in headless Chrome's web player give the answer bytes of macOS arm64`, async () => {
    const mac = onMac();
    const doc = DOC(8);
    const out = folder();
    let page: Played | undefined;
    try {
      const [shown, exported] = runShow(binOf('show'), scenarioOf(mac.evidence, [doc], [showCall(doc, mac.document), { call: 'export', doc, out, video: { codec: 'web' } }]), 'the village\'s web export');
      presented(shown, 'the village\'s web export');
      webReceiptOf(exported, 'the village\'s web export');
      page = await play(out);
      const probe = await page.tab.seekStep(SEEK, 'the village in headless Chrome');
      const words = probe.values['asker.sums'];
      expect(Array.isArray(words), `probe().values holds asker.sums: ${Object.keys(probe.values).join(', ')}`).toBe(true);
      none(differences(sumsOf(words as JsonValue[], mac.list.length, 'Chrome'), mac.sums, mac.list, 'headless Chrome'), 'headless Chrome against macOS arm64');
    } finally {
      await done(page);
    }
  }, TIMEOUT);

  it(`${ID} a planted service that orders an outline's vertices by a hash map gives other bytes and fails, naming the request`, () => {
    const mac = onMac();
    const planted = onMac('shade_outline_hash_order');
    failsNaming(differences(planted.sums, mac.sums, mac.list, 'the planted service'), [/request 10[0-6]\d \(footprint of house\d\d under/], 'shade_outline_hash_order');
  }, TIMEOUT);
});
