import { expect, it } from 'vitest';
import { runShow } from '../213/helpers.ts';
import { done, play, webExport, webReceiptOf, type Played } from '../172/helpers.ts';
import {
  DOC, TIMEOUT, answersAt, arr, binOf, fnv64Words, footprint, handle, int, lit, logicCall, none, presented, probeHandles, requireMacArm64, rng, scenarioOf, sceneDoc,
  shadeParams, showCall, showSteps, useBuilds, useTemp, type Handles, type JsonObject, type JsonValue, type Request, type Vec3,
} from '../6006/helpers.ts';
import { village, villageExtra, villageItems } from '../6006/fixtures.ts';
import { asker, hasher, hasherWrites } from '../6006/programs.ts';

useBuilds(['show']);
const temp = useTemp();

const LITS = 1000;
const FOOTPRINTS = 64;
const LITS_A_STEP = 100;
const FOOTPRINTS_A_STEP = 8;
const READY_DEADLINE_MS = 600_000;

interface Asked { request: Request; name: string }

const villageDoc = (evidence: string, program: { bytes: Buffer }): JsonObject =>
  sceneDoc(evidence, { title: 'The village', span: '1s', items: villageItems(), extra: villageExtra(), logic: { asker: { program, params: shadeParams(LITS_A_STEP, hasherWrites(LITS + FOOTPRINTS)) } } });

function seededRequests(handles: Handles): Asked[] {
  const next = rng(1064);
  const houses = village();
  const lits = Array.from({ length: LITS }, (_, i): Asked => {
    const light = next() < 0.5 ? 'sun' : 'lamp';
    const point: Vec3 = [54 * next() - 27, 3 * next(), 34 * next() - 17];
    return { request: lit(handle(handles, light, 'the village'), point), name: `lit ${i}, ${light} from ${JSON.stringify(point)}` };
  });
  const footprints = Array.from({ length: FOOTPRINTS }, (_, i): Asked => {
    const light = i < houses.length ? 'sun' : 'lamp';
    const house = houses[i % houses.length]!.id;
    return { request: footprint(handle(handles, light, 'the village'), handle(handles, house, 'the village')), name: `footprint ${i}, ${house} under ${light}` };
  });
  return [...lits, ...footprints];
}
const inBatches = (list: Asked[], size: number): Request[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, j) => list.slice(size * j, size * (j + 1)).map((a) => a.request));

function sumsOf(words: JsonValue[], what: string): bigint[] {
  const bytes = Buffer.alloc(4 * words.length);
  words.forEach((w, i) => bytes.writeInt32LE(int(w, `${what}[${i}]`), 4 * i));
  return Array.from({ length: words.length / 2 }, (_, i) => bytes.readBigUInt64LE(8 * i));
}

it('AC5 #6006.def6b027 each of 1,000 seeded lit requests and 64 footprint requests on the 40-caster village gives the same answer bytes in headless Chrome\'s web player as on macOS arm64', async () => {
  requireMacArm64('the village\'s macOS arm64 answers');
  const bin = binOf('show');
  const evidence = temp();
  const out = temp();
  const asked = seededRequests(probeHandles(bin, evidence, villageDoc(evidence, asker('village_idle', [], LITS_A_STEP)), 'the village'));
  const batches = [...inBatches(asked.slice(0, LITS), LITS_A_STEP), ...inBatches(asked.slice(LITS), FOOTPRINTS_A_STEP)];
  const steps = batches.length + 1;
  const doc = DOC(62);
  const document = villageDoc(evidence, hasher('village_asks', batches, LITS_A_STEP));
  const [shown, ran, exported] = runShow(bin, scenarioOf(evidence, [doc], [showCall(doc, document), logicCall(doc, steps, { regions: true }), webExport(doc, out)]), 'the village');
  presented(shown, 'the village');

  const rows = showSteps(ran, steps, 'the village on macOS arm64');
  const answers = batches.map((_, j) => answersAt(rows, j + 1, 'asker', LITS_A_STEP, 'the village on macOS arm64'));
  expect(answers.map((a) => a.length), 'macOS arm64 answers every request of every step').toEqual(batches.map((b) => b.length));
  const mac = answers.flat();
  expect(new Set(mac.slice(0, LITS).map((a) => a.lit)), 'the lit requests find both lit and shadowed points').toEqual(new Set([true, false]));
  none(mac.slice(LITS).flatMap((a, i) => (a.refused === 'none' && a.vertices >= 3 ? [] : [`${asked[LITS + i]!.name}: refused ${a.refused}, ${a.vertices} vertices`])), 'every footprint request is answered with an outline');

  webReceiptOf(exported, 'the village\'s web export');
  let page: Played | undefined;
  try {
    page = await play(out);
    await page.tab.mustBeReady('the village in headless Chrome', READY_DEADLINE_MS);
    const probe = await page.tab.seekStep(steps + 1, 'the village in headless Chrome');
    const chrome = sumsOf(arr(probe.values['asker.sums'], 'headless Chrome: probe().values["asker.sums"]'), 'headless Chrome: asker.sums');
    none(asked.flatMap(({ name }, i) => {
      const want = fnv64Words(mac[i]!.bytes);
      return chrome[i] === want ? [] : [`${name}: the answer's bytes sum to ${chrome[i]?.toString(16) ?? 'nothing'} in headless Chrome, ${want.toString(16)} on macOS arm64`];
    }), 'each request\'s answer bytes in headless Chrome against macOS arm64\'s');
  } finally {
    await done(page);
  }
}, TIMEOUT);
