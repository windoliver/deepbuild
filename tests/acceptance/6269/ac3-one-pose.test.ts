import { expect, it } from 'vitest';
import {
  AC, CHECKPOINT_EVERY, HASHED, PER_STEP, STEPS, TIMEOUT, WHOLE_MASS, ask, bakeCall, caught, hashFaults, hashedCars, none, prebuild, sameReading, sampleReading, seriesReading, standingFaults, tempFolder,
  type Obj,
} from './helpers.ts';

prebuild(['shipped']);
const car = HASHED['driven']!;
const hashesOf = (replies: Obj[]): string[] => hashedCars.flatMap((name, i) => hashFaults(name, replies[i]!['step_hashes'] as string[]));
const everyCar = (): Obj[] => hashedCars.map((name) => bakeCall(HASHED[name]!));

it(`${AC[3]} a bake, a seek to step 0 and a restore of the bake's checkpoint read the same hubs and contacts, and step 0's are where the springs hold them`, () => {
  const store = tempFolder('store');
  const seek = (frame: number): Obj => ({ call: 'seek', world: car.world, track: car.track, steps: STEPS, store, frame_rate: PER_STEP, frame });
  const [baked, start, restored] = ask([bakeCall(car, { store }), seek(0), seek(CHECKPOINT_EVERY)]);
  expect([start!['from'], restored!['from']], 'the seeks start from step 0 and from the checkpoint').toEqual([0, CHECKPOINT_EVERY]);
  const { series } = baked!['outputs'];
  none([
    ...sameReading(sampleReading(start!['outputs']), seriesReading(series, 0), 'a seek to step 0'),
    ...sameReading(sampleReading(restored!['outputs']), seriesReading(series, CHECKPOINT_EVERY), `the checkpoint of step ${CHECKPOINT_EVERY} restored`),
    ...standingFaults(sampleReading(start!['outputs']), seriesReading(series, 1)),
  ], 'one pose, however it is reached');
}, TIMEOUT);

it(`${AC[3]} step 1 and every later step of a standing, a falling, a driven and a tyred car hash as at the base commit`, () => {
  none(hashesOf(ask(everyCar())), "the base commit's step hashes");
}, TIMEOUT);

it(`${AC[3]} planted ${WHOLE_MASS}: springs that carry the whole mass each change a later step's hash`, () => {
  caught(hashesOf(ask(everyCar(), WHOLE_MASS)), WHOLE_MASS);
}, TIMEOUT);
