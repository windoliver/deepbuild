import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, KEY, blessState, failsNaming, floorDoc, floorStamps, goldenReply, goldenState, layerOf, requireGpu, run, shown, useBin, useOut, view3dCall, view3dFrames, writeJson,
  type Golden, type JsonObject, type Planted,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const AT = 600;
const FIXTURE = 'paint-263';
const OTHER = { gpu: 'Apple M1 (a second machine, #263)' };

function goldens(planted: Planted | undefined, calls: (stores: { same: string; shifted: string }, v: JsonObject) => JsonObject[]): Golden[] {
  const dir = out();
  const doc = writeJson(dir, 'golden.json', floorDoc('golden-263', floorStamps(500, AT, 2, 7), 12));
  const spec: JsonObject = { doc, fps: 60, from: AT, frames: 1 };
  const [r] = run(bin(), dir, [view3dCall({ ...spec, capture: [AT], read: [KEY] })], planted);
  const f = view3dFrames(r!, `the layer at step ${AT}`).find((x) => x.frame === AT);
  expect(f, `the view drew step ${AT}`).toBeDefined();
  const layer = layerOf(dir, f!, `the layer at step ${AT}`);
  const same = join(dir, 'same.state');
  writeFileSync(same, Buffer.from(layer.keys.buffer));
  const i = layer.keys.findIndex((k) => (k & 0xff) > 128 && (k & 0xff) < 255);
  expect(i, 'some texel holds a stamp at a coverage below 1').toBeGreaterThanOrEqual(0);
  const shiftedKeys = new Uint32Array(layer.keys.buffer.slice(0));
  shiftedKeys[i] = shiftedKeys[i]! + 1;
  const shifted = join(dir, 'shifted.state');
  writeFileSync(shifted, Buffer.from(shiftedKeys.buffer));
  expect(readFileSync(shifted).equals(readFileSync(same)), 'the shifted recording differs').toBe(false);
  const stores = { same: join(dir, 'golden-same'), shifted: join(dir, 'golden-shifted') };
  const decided = run(bin(), dir, [blessState(stores.same, FIXTURE, same), blessState(stores.shifted, FIXTURE, shifted)], planted);
  decided.forEach((d, k) => expect(d['outcome'], `your blessing ${k} is decided: ${shown(d)}`).toBe('decided'));
  return run(bin(), dir, calls(stores, view3dCall(spec)), planted).map((g, k) => goldenReply(g, `golden call ${k}`));
}

function secondMachineProblems(g: Golden, recording: string): string[] {
  const at = `on a second machine (gpu ${g.fingerprint.gpu}), the layer at step ${AT} against the ${recording} recording, class ${g.cls ?? 'unreported'}`;
  const p: string[] = [];
  if (g.verdict === 'PASS' || g.verdict === 'FAIL') p.push(`${at}, was compared and read ${g.verdict}`);
  else if (g.verdict !== 'INCONCLUSIVE') p.push(`${at}, reads ${g.verdict}, not INCONCLUSIVE`);
  if (g.reason !== 'environment_changed') p.push(`${at}, reads reason ${g.reason}, not environment_changed`);
  if (g.numbers !== null) p.push(`${at}, carries comparison numbers ${shown(g.numbers)}`);
  const text = JSON.stringify(g.raw);
  if (!g.recorded || g.recorded.gpu === g.fingerprint.gpu || !text.includes(g.recorded.gpu) || !text.includes(OTHER.gpu)) p.push(`${at}, doesn't name both GPUs, the recording's and this run's`);
  if (g.cls !== 'same_machine') p.push(`${at}: the golden read class ${g.cls ?? 'unreported'}, not same_machine`);
  return p;
}

describe(`${AC[7]} the layer's golden compares only on the machine that recorded it`, () => {
  it(`${AC[7]} on the recording machine the layer passes its recording and fails a one-step shift; on a second machine both read INCONCLUSIVE, never PASS or FAIL`, () => {
    requireGpu();
    const [same, shifted, sameThere, shiftedThere] = goldens(undefined, (s, v) => [
      goldenState(s.same, FIXTURE, v), goldenState(s.shifted, FIXTURE, v), goldenState(s.same, FIXTURE, v, OTHER), goldenState(s.shifted, FIXTURE, v, OTHER),
    ]);
    expect(same!.cls, 'the golden reads the layer\'s class, same_machine').toBe('same_machine');
    expect(same!.verdict, `on the recording machine the layer passes its recording: ${shown(same!.raw)}`).toBe('PASS');
    expect(shifted!.verdict, `on the recording machine a recording one coverage step off fails: ${shown(shifted!.raw)}`).toBe('FAIL');
    expect(secondMachineProblems(sameThere!, 'unshifted'), 'the unshifted recording on a second machine').toEqual([]);
    expect(secondMachineProblems(shiftedThere!, 'shifted'), 'the shifted recording on a second machine').toEqual([]);
  }, 3_600_000);

  it(`${AC[7]} a planted class that compares the layer across machines (--planted paint_class_exact) reads FAIL on a second machine and fails, naming the class`, () => {
    requireGpu();
    const [there] = goldens('paint_class_exact', (s, v) => [goldenState(s.shifted, FIXTURE, v, OTHER)]);
    failsNaming(secondMachineProblems(there!, 'shifted'), [/was compared and read FAIL/, /class (exact|same_machine|live_only)\b/], 'the planted paint_class_exact');
  }, 3_600_000);
});
