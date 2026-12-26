import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { firstNames } from '../944/helpers.ts';
import { matchFailures } from '../2012/helpers.ts';
import {
  AC, DOLL, LINUX_ARM, TIMEOUT, arr, ask, bakeCall, goldenCall, hashesOf, inconclusive, knocksIn, meeting, none, num, obj, prebuild, rowsOf, seekCall, show, useTemp, verifyCall,
  type JsonObject, type On, type Planted,
} from './helpers.ts';

prebuild();
const temp = useTemp();

const KNOCK_AT = 300;
const STEPS = 420;
const SEEKS = [250, 301, 400];
const SPARK_REPLY = 'DEEP_5994_SPARK_GOLDEN_VERIFY';
const knockAt300 = (store: string): On => meeting(store, { step: KNOCK_AT, speed: 10 });

function stateAt(reply: JsonObject, index: number): string {
  const bodies = Object.entries(obj(reply['bodies'], 'bodies')).map(([id, series]) => [id, arr(series, `bodies.${id}`)[index] ?? null]);
  const bones = Object.entries(obj(obj(obj(reply['ragdolls'], 'ragdolls')[DOLL], DOLL)['bones'], 'bones')).map(([id, series]) => [id, arr(series, `bones.${id}`)[index] ?? null]);
  return JSON.stringify([bodies, bones]);
}

function seekFailures(played: JsonObject, sought: JsonObject, to: number): string[] {
  const [want, got] = [hashesOf(played, 'the run played'), hashesOf(sought, `the seek to step ${to}`)];
  const from = num(sought['from'], `the seek to step ${to}: from`);
  if (got.length !== to - from + 1) return [`the seek to step ${to} answers ${got.length} states from step ${from}, not ${to - from + 1}`];
  const k = got.findIndex((hash, j) => hash !== want[from + j] || stateAt(sought, j) !== stateAt(played, from + j));
  return k < 0 ? [] : [`the seek to step ${to}, restored from the checkpoint at step ${from}, differs from playing at step ${from + k}`];
}

function playedAndSought(planted?: Planted): string[] {
  const [store, on] = [temp(), knockAt300(temp())];
  const [played, ...sought] = ask([bakeCall(on, STEPS, [], { store }), ...SEEKS.map((to) => seekCall(on, STEPS, store, to))], planted);
  expect(knocksIn(rowsOf(played!, 'the run played')).map((k) => k.step), `the car knocks the person down once, at step ${KNOCK_AT}`).toEqual([KNOCK_AT]);
  return SEEKS.flatMap((to, i) => seekFailures(played!, sought[i]!, to));
}

describe(`${AC[3]} a run with a knock at step 300 seeks as it plays, on both machines`, () => {
  it(`${AC[3]} seeking to steps 250, 301 and 400 gives the full-state hash, the bodies and the ragdoll of playing to them`, () => {
    none(playedAndSought(), 'the seeks around the knock at step 300');
  }, TIMEOUT);

  it(`${AC[3]} a planted knock kept out of the checkpoint (checkpoint_drops_knock) loses the ragdoll on a seek and fails, naming the step`, () => {
    const planted: Planted = 'checkpoint_drops_knock';
    firstNames(playedAndSought(planted), /differs from playing at step 30\d$/, planted);
  }, TIMEOUT);

  it(`${AC[3]} the run's full-state hashes on Spark are the reference Mac's at every step, the checkpoints' among them; INCONCLUSIVE until Spark has replied`, () => {
    if (process.platform !== 'darwin') inconclusive(`the golden is recorded on the reference Mac; this is ${process.platform}`);
    const proof = join(tmpdir(), 'deep-5994-proof');
    mkdirSync(proof, { recursive: true });
    const on = knockAt300(join(proof, 'evidence'));
    const [recorded] = ask([goldenCall(on, STEPS, temp())]);
    const golden = obj(recorded?.['golden'], `the golden: ${show(recorded)}`);
    expect(obj(golden['machine'], 'the golden: machine')['os'], 'the golden is recorded on macOS').toBe('macos');
    writeFileSync(join(proof, 'knock.verify.json'), `${JSON.stringify(verifyCall(on, STEPS, golden))}\n`);
    const file = process.env[SPARK_REPLY];
    if (!file) inconclusive(`(cross-machine) Spark has not replayed the knock: ${SPARK_REPLY} names no reply from it to the golden_verify call kept in <tmp>/deep-5994-proof/knock.verify.json, beside its evidence store`);
    const reply = JSON.parse(readFileSync(file!, 'utf8')) as JsonObject;
    none(matchFailures(reply, golden, { target: LINUX_ARM, arch: 'aarch64', os: 'linux', machines: 'same' }, 'the replay on Spark'), "the knock's golden matches on Spark step for step");
  }, TIMEOUT);
});
