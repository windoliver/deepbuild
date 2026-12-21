import { join } from 'node:path';
import { expect, it } from 'vitest';
import { done, play, webExport, webReceiptOf, type Played } from '../172/helpers.ts';
import { runShow } from '../213/helpers.ts';
import { village, villageExtra, villageItems } from '../6006/fixtures.ts';
import {
  DOC, TIMEOUT, answersAt, arr, binOf, fnv64Words, footprint, handle, int, lit, logicCall, none, presented, probeHandles, requireMacArm64, rng, sceneDoc,
  scenarioOf, shadeParams, showCall, showSteps, useBuilds, useTemp, type Handles, type JsonObject, type JsonValue, type Request, type Vec3,
} from '../6006/helpers.ts';
import { asker, hasher, hasherWrites } from '../6006/programs.ts';

useBuilds(['show']);
const temp = useTemp();

const WHAT = 'the village';
const CHROME = `${WHAT} in headless Chrome`;
const LITS = 1000;
const FOOTPRINTS = 64;
const LITS_A_STEP = 64;
const FOOTPRINTS_A_STEP = 8;
const HALF_A_SECOND = 30;
const READY_MS = 300_000;

interface Ask { request: Request; about: string }
function seededAsks(handles: Handles): Ask[] {
  const next = rng(600_605);
  const houses = village();
  const lits = Array.from({ length: LITS }, (_, i): Ask => {
    const light = i % 2 === 0 ? 'sun' : 'lamp';
    const point: Vec3 = [-26 + 52 * next(), 5 * next(), -17 + 34 * next()];
    return { request: lit(handle(handles, light, WHAT), point), about: `lit under ${light} at ${JSON.stringify(point)}` };
  });
  const footprints = Array.from({ length: FOOTPRINTS }, (_, i): Ask => {
    const light = i < houses.length ? 'sun' : 'lamp';
    const house = houses[i % houses.length]!.id;
    return { request: footprint(handle(handles, light, WHAT), handle(handles, house, WHAT)), about: `footprint of ${house} under ${light}` };
  });
  return [...lits, ...footprints];
}
const inSteps = (asks: Ask[], count: number): Request[][] =>
  Array.from({ length: Math.ceil(asks.length / count) }, (_, j) => asks.slice(j * count, (j + 1) * count).map((a) => a.request));
const sumIn = (words: JsonValue[], i: number): bigint => {
  const word = (at: number): bigint => BigInt.asUintN(32, BigInt(int(words[at], `${CHROME}: asker.sums[${at}]`)));
  return word(2 * i) | (word(2 * i + 1) << 32n);
};

it('AC5 #6006.def6b027 1,000 seeded lit requests and 64 footprints on the 40-caster village have the same answer bytes in headless Chrome\'s web player as on macOS arm64', async () => {
  requireMacArm64('the macOS arm64 side of the village');
  const bin = binOf('show');
  const evidence = temp();
  const scene = (program: { bytes: Buffer }): JsonObject => sceneDoc(evidence, {
    title: 'The village of 40 casters', span: '1s', items: villageItems(), extra: villageExtra(),
    logic: { asker: { program, params: shadeParams(LITS_A_STEP, hasherWrites(LITS + FOOTPRINTS)) } },
  });
  const asks = seededAsks(probeHandles(bin, evidence, scene(asker('village_probe', [], LITS_A_STEP)), WHAT));
  const batches = [...inSteps(asks.slice(0, LITS), LITS_A_STEP), ...inSteps(asks.slice(LITS), FOOTPRINTS_A_STEP)];

  const doc = DOC(51);
  const out = join(temp(), 'village');
  const calls = [showCall(doc, scene(hasher('village', batches, LITS_A_STEP))), logicCall(doc, batches.length + 1, { regions: true }), webExport(doc, out)];
  const [shown, ran, exported] = runShow(bin, scenarioOf(evidence, [doc], calls), WHAT);
  presented(shown, WHAT);
  const steps = showSteps(ran, batches.length + 1, WHAT);
  const answers = batches.flatMap((batch, j) => {
    const read = answersAt(steps, j + 1, 'asker', LITS_A_STEP, WHAT);
    expect(read.length, `${WHAT}: step ${j + 1} reads an answer to each request of step ${j}`).toBe(batch.length);
    return read;
  });
  expect(new Set(answers.slice(0, LITS).map((a) => a.lit)), `${WHAT}: the 1,000 points are both lit and shadowed`).toEqual(new Set([true, false]));
  none(answers.slice(LITS).flatMap((a, i) => (a.refused === 'none' && a.area > 0 ? [] : [`${asks[LITS + i]!.about}: refused ${a.refused}, area ${a.area}`])), `${WHAT}: each footprint has an area`);
  webReceiptOf(exported, `${WHAT}'s web export`);

  let page: Played | undefined;
  try {
    page = await play(out);
    await page.tab.mustBeReady(CHROME, READY_MS);
    const probe = await page.tab.seekStep(HALF_A_SECOND, CHROME);
    const words = arr(probe.values['asker.sums'], `${CHROME}: probe().values["asker.sums"]`);
    none(asks.flatMap((ask, i) => {
      const chrome = sumIn(words, i);
      const mac = fnv64Words(answers[i]!.bytes);
      return chrome === mac ? [] : [`request ${i}, ${ask.about}: its answer's bytes sum to ${chrome.toString(16)} in headless Chrome, ${mac.toString(16)} on macOS arm64`];
    }), 'headless Chrome\'s answers against macOS arm64\'s, request by request');
  } finally {
    await done(page);
  }
}, TIMEOUT);
