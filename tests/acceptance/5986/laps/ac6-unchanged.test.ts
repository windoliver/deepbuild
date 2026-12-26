import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'vitest';
import { blocked } from '../../191/helpers.ts';
import { AC, TIMEOUT, arr, ask, digest, none, obj, prebuildPhysics, show, stepHashes, type JsonObject } from './helpers.ts';
import { BALANCE, BIKE, bikeBody, flatWorld, thirdWheel, type BikeOf, type PlainWorld } from './bike.ts';

prebuildPhysics(['shipped']);

const ID = AC[6];
const BASE_HASHES = join(dirname(fileURLToPath(import.meta.url)), 'base-hashes.json');

interface Recorded extends PlainWorld { digest: string; every: number; sampled: string[] }
function recordedAtTheBase(): Recorded[] {
  if (!existsSync(BASE_HASHES)) blocked(`${BASE_HASHES} isn't recorded: the merge base's step hashes come from its own deep-physics (README: The base's hashes)`);
  return (JSON.parse(readFileSync(BASE_HASHES, 'utf8')) as { worlds: Recorded[] }).worlds;
}

const errorsOf = (reply: JsonObject): JsonObject[] => arr(reply['issues'] ?? [], 'the check: issues').map((i) => obj(i, 'an issue')).filter((i) => i['severity'] === 'error');
const checkOf = (o: BikeOf): JsonObject => ({ call: 'check', world: flatWorld(bikeBody({ balance: BALANCE, ...o })) });

const REFUSED: Record<string, BikeOf> = {
  'on three wheels': { wheels: { middle: thirdWheel() } },
  'on two wheels not in line': { rear: { at: [0.2, -0.3276, -0.7] } },
  'with a front wheel that doesn\'t steer': { front: { steers: false } },
};

describe(`${ID} a vehicle body without balance keeps the merge base's step hashes, and balance is refused where it can't run`, () => {
  it(`${ID} with balance admitted, every recorded world whose vehicle bodies have none, two-wheeled ones and ones with tyres among them, gives the merge base's step hashes byte for byte`, () => {
    const worlds = recordedAtTheBase();
    const [checked, ...bakes] = ask([checkOf({}), ...worlds.map((w): JsonObject => ({ call: 'bake', world: w.world, track: w.track, steps: w.steps }))]);
    const f = worlds.flatMap((w, i) => {
      const reply = bakes[i]!;
      if (reply['ok'] !== true) return [`${w.name}: the world isn't baked: ${show(reply)}`];
      const hashes = stepHashes(reply, w.steps + 1, w.name);
      if (digest(hashes) === w.digest) return [];
      const k = w.sampled.findIndex((h, j) => hashes[j * w.every] !== h);
      return [`${w.name}: its step hashes aren't the merge base's${k >= 0 ? `, first at sampled step ${k * w.every}` : ', though every sampled step matches'}`];
    });
    none([...errorsOf(checked!).map((e) => `the fixture bike with balance is refused: ${show(e)}`), ...f], 'the merge base\'s step hashes, with balance admitted');
  }, TIMEOUT);

  it(`${ID} balance on three wheels, on two not in line, or with a front wheel that doesn't steer is refused at check, naming the field, and on the fixture bike it is taken`, () => {
    const [taken, ...refused] = ask([checkOf({}), ...Object.values(REFUSED).map(checkOf)]);
    const f = Object.keys(REFUSED).flatMap((what, i) => {
      const errors = errorsOf(refused[i]!);
      const named = errors.filter((e) => String(e['path']).startsWith(`bodies/${BIKE}/vehicle`) && /\bbalance\b/.test(`${String(e['path'])} ${String(e['what'])}`) && e['code'] !== 'unknown_field');
      return named.length ? [] : [`balance ${what}: no refusal names the field balance of ${BIKE}'s vehicle: ${show(refused[i]!)}`];
    });
    none([...errorsOf(taken!).map((e) => `balance on the fixture bike is refused: ${show(e)}`), ...f], 'where balance is taken and where it is refused');
  }, TIMEOUT);
});
