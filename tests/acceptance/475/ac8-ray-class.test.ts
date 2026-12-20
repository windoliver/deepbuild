import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, failsNaming, framesOf, none, obj, requireMetal, runGpu, str, useDir, useGpu,
  type JsonObject, type JsonValue, type Planted, type TestAdapter, type Verdicts,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: [number, number] = [160, 100];
const PACKS = [join(REPO, 'packs', 'composites-1.0.0')];
const CASTLE = join(REPO, 'packs', 'examples', 'castle.json');
const CASTLE_LOOK = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.look.json'), 'utf8')) as JsonObject;
const TABLE = ['texture_compression_bc', 'timestamps', 'depth_clip_control', 'ray_query'];
const adapter = (name: string, rayClass: string): TestAdapter =>
  ({ name, type: 'integrated_gpu', vendor: 4203, device: 0, driver: 'Metal', memory: 34_359_738_368, features: TABLE, ray_class: rayClass });
const ADAPTERS = {
  m3: adapter('Apple M3', 'hardware'),
  m5: adapter('Apple M5 Max', 'hardware'),
  unseen: adapter('Apple M11 Ultra', 'hardware'),
  m1: adapter('Apple M1', 'emulated'),
  m2: adapter('Apple M2', 'emulated'),
  unnamed: adapter('Apple Q9 Studio', 'photonic'),
} as const;
type Name = keyof typeof ADAPTERS;
const FIRST: Verdicts = { hardware: 'yes', emulated: 'no' };
const SWAPPED: Verdicts = { hardware: 'no', emulated: 'yes' };
const EXPECTED: Record<'first' | 'swapped', Record<Name, 'rays' | 'without_history'>> = {
  first: { m3: 'rays', m5: 'rays', unseen: 'rays', m1: 'without_history', m2: 'without_history', unnamed: 'without_history' },
  swapped: { m3: 'without_history', m5: 'without_history', unseen: 'without_history', m1: 'rays', m2: 'rays', unnamed: 'without_history' },
};

function lightOn(name: Name, verdicts: Verdicts, planted?: Planted): string {
  const out = dir();
  const a = ADAPTERS[name];
  const replies = runGpu(gpu(), out, [
    { call: 'adapter' },
    { call: 'view3d', doc: CASTLE, look: CASTLE_LOOK, size: SIZE, frames: 1, capture: [0], targets: ['final'], packs: PACKS, receipt: true },
  ], { adapters: [a], verdicts, ...(planted ? { planted } : {}) });
  const picked = obj(obj(replies[0]!, `${a.name}: the adapter call`)['adapter'] as JsonValue, `${a.name}: the adapter call's adapter`);
  expect(picked['name'], `the run stands on the test adapter ${a.name}`).toBe(a.name);
  expect(replies[0]!['ray_class'], `${a.name}: the adapter call reports the ray class its feature table gives`).toBe(a.ray_class);
  framesOf(replies[1]!, `the castle on ${a.name}`);
  return str(obj(replies[1]!['receipt'], `the castle on ${a.name}: receipt`)['light'], `the castle on ${a.name}: receipt.light`);
}

function classFailures(sets: ('first' | 'swapped')[], names: Name[], planted?: Planted): string[] {
  const failures: string[] = [];
  for (const set of sets) for (const name of names) {
    const got = lightOn(name, set === 'first' ? FIRST : SWAPPED, planted);
    const want = EXPECTED[set][name];
    if (got !== want) failures.push(`${ADAPTERS[name].name} (class ${ADAPTERS[name].ray_class}) under the ${set} verdicts draws the castle with ${got}, ${want} wanted`);
  }
  return failures;
}
const ALL = Object.keys(ADAPTERS) as Name[];

describe(`${AC[8]} auto follows the GPU's ray class, never its name`, () => {
  it(`${AC[8]} under auto in the showpiece class the castle draws with rays exactly on the adapters whose ray class the planted verdicts turn on, under both verdicts, and an unnamed class keeps today's light`, () => {
    requireMetal();
    none(classFailures(['first', 'swapped'], ALL), 'auto by ray class');
  }, TIMEOUT);

  it(`${AC[8]} the planted auto keyed on the names the spike measured leaves the M5 and the unseen chip on today's light under the first verdicts and the M2 under the second, and fails naming each`, () => {
    requireMetal();
    const failures = classFailures(['first', 'swapped'], ALL, 'auto_by_name');
    failsNaming(failures, ['Apple M5 Max (class hardware) under the first', 'Apple M11 Ultra (class hardware) under the first', 'Apple M2 (class emulated) under the swapped'], 'auto_by_name');
  }, TIMEOUT);

  it(`${AC[8]} the planted auto that takes an unnamed class as hardware draws rays there and fails, naming the adapter`, () => {
    requireMetal();
    failsNaming(classFailures(['first'], ['unnamed'], 'auto_unnamed_as_hardware'), ['Apple Q9 Studio'], 'auto_unnamed_as_hardware');
  }, TIMEOUT);
});
