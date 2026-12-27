import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, arr, ask, digest, isObject, lapWorld, none, obj, prebuild, recorded, show, stepHashes, type JsonObject } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[7];

describe(`${ID} vehicle bodies that set none of the new fields bake the merge base's step hashes`, () => {
  it(`${ID} with tyre, contact_material, handbrake and engine admitted, every recorded world whose vehicle bodies set none of them gives the merge base's step hashes byte for byte, the behavior kit's vehicle worlds among them`, () => {
    const want = recorded();
    expect(want.filter((r) => r.name.startsWith('kit:')).length, 'base-hashes.json holds the behavior kit\'s vehicle worlds').toBeGreaterThan(0);
    const [checked, ...bakes] = ask([{ call: 'check', world: lapWorld() }, ...want.map((r): JsonObject => ({ call: 'bake', world: r.world, track: r.track, steps: r.steps }))]);
    const f: string[] = [];
    want.forEach((r, i) => {
      const reply = bakes[i]!;
      if (reply['ok'] !== true) { f.push(`${r.name}: the world isn't baked: ${show(reply)}`); return; }
      const hashes = stepHashes(reply, r.steps + 1, r.name);
      if (digest(hashes) === r.digest) return;
      const k = r.sampled.findIndex((h, j) => hashes[j * r.every] !== h);
      f.push(`${r.name}: its ${r.steps + 1} step hashes aren't the merge base's${k >= 0 ? `, first at sampled step ${k * r.every}: ${hashes[k * r.every]} here, ${r.sampled[k]} at the base` : ', though every sampled step matches'}`);
    });
    const errors = arr(obj(checked, 'the check')['issues'] ?? [], 'the check: issues').filter((x) => isObject(x) && x['severity'] === 'error');
    if (errors.length) f.push(`the fixture car with tyre, contact_material, handbrake, engine, gearbox and differential is refused: ${show(errors)}`);
    none(f, 'the merge base\'s step hashes, with the new fields admitted');
  }, TIMEOUT);
});
