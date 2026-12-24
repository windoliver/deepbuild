import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAIN_TWO_WHEELERS, type JsonObject, type PlainWorld } from './bike.ts';

const EVERY = 60;
const HERE = dirname(fileURLToPath(import.meta.url));
const [binary, commit] = process.argv.slice(2);
if (!binary || !commit) throw Error('usage: node record-base.ts <the base\'s deep-physics> <its commit>');

function ask(calls: JsonObject[]): JsonObject[] {
  const r = spawnSync(binary!, [], { input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2 ** 31 });
  if (r.status !== 0) throw Error(`deep-physics exits ${r.status}: ${r.stderr}`);
  return r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l) as JsonObject);
}

const isVehicle = (body: unknown): boolean => (body as JsonObject)['kind'] === 'vehicle';
const holdsVehicle = (w: PlainWorld): boolean => Object.values((w.world['bodies'] ?? {}) as JsonObject).some(isVehicle);

const kit = (ask([{ call: 'behavior_fixtures' }])[0]!['fixtures'] as unknown as PlainWorld[])
  .map((f): PlainWorld => ({ name: `kit:${f.name}`, world: f.world, track: f.track ?? [], steps: f.steps }));
const engineSuite = JSON.parse(readFileSync(join(HERE, '..', '..', '5985', 'engine', 'base-hashes.json'), 'utf8')) as { worlds: PlainWorld[] };
const lap = engineSuite.worlds.filter((w) => w.name === 'plain-lap').map(({ name, world, track, steps }): PlainWorld => ({ name, world, track, steps }));
const worlds = [...kit.filter(holdsVehicle), ...lap, ...PLAIN_TWO_WHEELERS];

const replies = ask(worlds.map((w) => ({ call: 'bake', world: w.world, track: w.track, steps: w.steps })));
const recorded = worlds.map((w, i) => {
  const reply = replies[i]!;
  if (reply['ok'] !== true) throw Error(`${w.name} isn't baked: ${JSON.stringify(reply).slice(0, 1500)}`);
  const hashes = reply['step_hashes'] as string[];
  return { ...w, digest: createHash('sha256').update(hashes.join('\n')).digest('hex'), every: EVERY, sampled: hashes.filter((_, k) => k % EVERY === 0) };
});
writeFileSync(join(HERE, 'base-hashes.json'), `${JSON.stringify({ recorded: { commit, host: `${process.platform} ${process.arch}` }, worlds: recorded })}\n`);
console.log(recorded.map((w) => `${w.name} ${w.steps} ${w.digest.slice(0, 12)}`).join('\n'));
