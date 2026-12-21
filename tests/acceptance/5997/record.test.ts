import { it } from 'vitest';
import {
  AC, byModuleFailures, copyOf, failsNaming, measuredSetFailures, noFailures, readRecord, readSurfaces, shippedFailures, shippedFullAt, shortOfGateFailures,
} from './helpers.ts';

it(`${AC[1]} the record holds game3d's and full's compressed sizes, game3d's is short of 25% under full's, and game3d isn't shipped; a record with game3d a quarter under fails, since the set should have shipped`, () => {
  const record = readRecord();
  const shippedFull = shippedFullAt(record.commit);
  noFailures(measuredSetFailures(record), 'the set measured is a single-player 3D game\'s');
  noFailures(shortOfGateFailures(record, shippedFull), 'game3d is short of 25% under full');
  const surfaces = readSurfaces();
  noFailures(shippedFailures(surfaces), 'game3d isn\'t shipped');

  const quarterUnder = copyOf(record);
  quarterUnder.sets.game3d.compressed = quarterUnder.gate.game3d = Math.floor(0.75 * record.sets.full.compressed);
  failsNaming(shortOfGateFailures(quarterUnder, shippedFull), 'the set should have shipped', 'a record with game3d a quarter under full');

  const shipping = JSON.parse(surfaces.sets) as { sets: Record<string, unknown> };
  shipping.sets['game3d'] = shipping.sets['full'];
  failsNaming(shippedFailures({ ...surfaces, sets: JSON.stringify(shipping) }), 'ships game3d', 'a sets.json that records game3d');
});

it(`${AC[5]} each measured set's code bytes by module sum to its code bytes within 1%, under its modules and core, and full's modules less game3d's are exactly those left out; a record that leaves out a module fails, naming it`, () => {
  const record = readRecord();
  noFailures(byModuleFailures(record), 'the record by module');

  const smallest = Object.entries(record.sets.game3d.code_by_module).filter(([module]) => module !== 'core').sort(([, a], [, b]) => a - b)[0]![0];
  const planted = copyOf(record);
  delete planted.sets.game3d.code_by_module[smallest];
  failsNaming(byModuleFailures(planted), `leaves out the module ${smallest}`, `a record that leaves out ${smallest}`);
});
