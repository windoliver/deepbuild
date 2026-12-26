import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  APP_120_4MS, FUEL_CAP, REPO, TEST_MS, WEB_120_4MS, bakeRows, brief, budgetCall, budgetOf, ceilingFailures, isObject, logicAnswers, programOf,
  sha256, showAnswers, stepFlicks, type JsonObject, type Program, type StepRow,
} from '../546-redraft-5364/deep.ts';

const ID = '#275.9aed4c9c';
const GALLERY = join(REPO, 'crates', 'deep-show', 'gallery');
const HZ = 120;
const STEPS = 8;
const CENTRE = 48 * 96 + 48;
const SHARE_900 = Buffer.from([0x7f, 0x00, 0x41, 0x84, 0x07, 0x0b]);
const SHARE_3458 = Buffer.from([0x7f, 0x00, 0x41, 0x82, 0x1b, 0x0b]);

interface Example { params: JsonObject; controls: JsonObject; split: Program }

function servedExample(): Example {
  const [found] = showAnswers([{ call: 'deep_kinds', op: 'search', query: 'paint stamp' }]);
  const hit = Array.isArray(found!['hits']) ? found!['hits'][0] : undefined;
  expect(isObject(hit) && hit['kind'], `deep_kinds' search for "paint stamp" returns an example first: ${brief(found)}`).toBe('example');
  const text = readFileSync(join(GALLERY, 'paint-stamp.json'));
  expect(sha256(text), 'the gallery\'s paint stamp is the example deep_kinds serves, by its hash').toBe((hit as JsonObject)['hash']);
  const doc = JSON.parse(text.toString('utf8')) as JsonObject;
  const item = (doc['items'] as JsonObject)['stamp'] as JsonObject;
  const params = item['params'] as JsonObject;
  const split = programOf(readFileSync(join(GALLERY, 'paint-stamp.wasm')));
  expect(split.sha, 'the example\'s program is the gallery\'s paint-stamp.wasm').toBe(params['program']);
  const stamp = (doc['controls'] as JsonObject)['stamp'] as JsonObject;
  const controls: JsonObject = { stamp: Object.fromEntries(['kind', 'range', 'default', 'increment'].map((k) => [k, stamp[k] ?? null])) };
  return { params, controls, split };
}

function oneStep(split: Program): Program {
  const at = split.bytes.indexOf(SHARE_900);
  expect(at >= 0 && split.bytes.indexOf(SHARE_900, at + 1) < 0, 'the example\'s program holds its share of 900 cells once').toBe(true);
  return programOf(Buffer.concat([split.bytes.subarray(0, at), SHARE_3458, split.bytes.subarray(at + SHARE_900.length)]));
}

const track = [{ t: stepFlicks(HZ), seq: 0, control: 'stamp', value: CENTRE, writer: 'you', player: 1 }];
const pieceWith = (ex: Example, program: Program): JsonObject => ({
  seed: 275, class: 'showpiece', controls: ex.controls, assets: { [program.sha]: program.b64 },
  items: { stamp: { kind: 'logic@1', params: { ...ex.params, step_rate: HZ, program: program.sha } } },
});
const arrayAt = (row: StepRow | undefined, name: string): number[] => ((row?.arrays[`stamp.${name}`] as number[] | undefined) ?? []);

it(`${ID} the paint stamp done in one step at 120 Hz uses 1.2 to 3 times the showpiece class's web ceiling under its fuel budget and fails logic.budget naming the step, the host web and the ceiling; split into rings it claims the same grid with every step under both ceilings and passes`, () => {
  const ex = servedExample();
  const one = pieceWith(ex, oneStep(ex.split));
  const split = pieceWith(ex, ex.split);
  const arrays = ['stamp.grid', 'stamp.claimed', 'stamp.done'];
  const [oneBaked, splitBaked, oneJudged, splitJudged, splitOnApp] = logicAnswers([
    { call: 'bake', piece: one, track, steps: STEPS, arrays },
    { call: 'bake', piece: split, track, steps: STEPS, arrays },
    budgetCall(one, STEPS, ['app', 'web'], track),
    budgetCall(split, STEPS, ['app', 'web'], track),
    budgetCall(split, STEPS, ['app'], track),
  ]);

  const oneRows = bakeRows(oneBaked!, 'stamp', 'the one-step stamp');
  const landed = oneRows.find((r) => r.step === 1);
  expect([arrayAt(landed, 'claimed'), arrayAt(landed, 'done')], 'the one-step stamp claims all 3,457 cells at step 1').toEqual([[3457], [1]]);
  const fuel = landed!.fuel;
  expect(fuel >= 1.2 * WEB_120_4MS && fuel <= 3 * WEB_120_4MS && fuel <= FUEL_CAP, `the one-step stamp's ${fuel} fuel is 1.2 to 3 times the web ceiling ${WEB_120_4MS} and under its fuel budget`).toBe(true);
  const oneFailures = ceilingFailures(budgetOf(oneJudged!, 'logic.budget of the one-step stamp'));
  expect(oneFailures.filter((f) => f.host === 'web'), 'logic.budget fails the one-step stamp on the web, naming the step and the ceiling').toEqual([{ item: 'stamp', step: 1, host: 'web', fuel, ceiling: WEB_120_4MS }]);

  const splitRows = bakeRows(splitBaked!, 'stamp', 'the stamp in rings');
  const last = splitRows.find((r) => arrayAt(r, 'done')[0] === 1);
  expect(last && last.step > 1, `the stamp in rings finishes after step 1 (done by step: ${splitRows.map((r) => arrayAt(r, 'done')[0]).join(', ')})`).toBe(true);
  expect(arrayAt(last, 'claimed'), 'it claims the same 3,457 cells').toEqual([3457]);
  expect(arrayAt(last, 'grid'), 'the grid\'s values after its last ring equal the one-step grid').toEqual(arrayAt(landed, 'grid'));
  const over = splitRows.filter((r) => r.fuel > Math.min(APP_120_4MS, WEB_120_4MS)).map((r) => `step ${r.step}: ${r.fuel}`);
  expect(over, 'every step of the stamp in rings is under the ceiling on the app and on the web').toEqual([]);
  const judged = budgetOf(splitJudged!, 'logic.budget of the stamp in rings on [app, web]');
  expect([judged.verdict, judged.failures], 'it fails nothing on either host, and the web stays BLOCKED until the player\'s timed run').toEqual(['BLOCKED', []]);
  expect(budgetOf(splitOnApp!, 'logic.budget of the stamp in rings on [app]').verdict, 'it passes on the app').toBe('PASS');
}, TEST_MS);
